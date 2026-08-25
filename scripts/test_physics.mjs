import postgres from "postgres";
import { existsSync } from "node:fs";
import { writeFileSync } from "node:fs";
import { computeEventMetrics, DEFAULT_PHYSICS_PARAMS } from "../lib/physics.ts";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

const T0 = Date.parse("2026-08-20T10:00:00Z");
const S = (s) => new Date(T0 + s * 1000).toISOString();
const P = (s, t) => ({ ts: T0 + s * 1000, temperature_c: t });

// ---------------------------------------------------------------- unit tests
// Event: opens at t=120s, closes at t=180s (60 s open).
// Baseline window [0, 120): samples at 0..110s all at 20.0 -> baseline 20.0.
// During open: T_in ramps 20 -> 24 linearly over 120..180 (amplitude -> 4).
// After close: constant 24 (no recovery) so recovery never reached.
const ev = { opened_at: S(120), closed_at: S(180), duration_s: 60 };
const samples = [];
for (let s = 0; s < 120; s += 10) samples.push(P(s, 20.0));
for (let s = 120; s <= 180; s += 10) samples.push(P(s, 20.0 + (4.0 * (s - 120)) / 60));
for (let s = 190; s <= 1000; s += 10) samples.push(P(s, 24.0));

let m = computeEventMetrics(ev, samples, T0 + 1100 * 1000);
check("unit: baseline = 20.000", m.baseline_c === 20.0, String(m.baseline_c));
check("unit: baseline samples counted", m.baseline_samples === 12, String(m.baseline_samples));
check("unit: peak amplitude = 4.000", m.peak_amplitude_c === 4.0, String(m.peak_amplitude_c));
// Hand calculation: |T-baseline| ramps 0->4 linearly over 120..180 (trapezoid = 0.5*4*60 = 120).
// Post-close samples hold 4.0 from 180 to the last sample at 1000 (fixture ends there;
// integration runs over samples inside the interval): 4*(1000-180) = 3280. D_T = 120+3280 = 3400.
check("unit: D_T = 3400 °C·s (hand-calculated)", m.d_t_c_s === 3400, String(m.d_t_c_s));
check("unit: recovery NOT reached (constant post-close T)", m.recovery_reached === false && m.recovery_time_s === null);
check("unit: recovery note reported", m.notes.some((n) => n.includes("recovery criterion not reached")), m.notes.join("; "));

// Recovery case: after close at 180, T decays back to baseline at 240.
const samples2 = [...samples];
for (let s = 190; s <= 300; s += 10) samples2[s / 10] = P(s, 20.0 + 4.0 * Math.exp(-(s - 180) / 30));
m = computeEventMetrics(ev, samples2, T0 + 400 * 1000);
// amplitude at 240 (s=240): 4*exp(-2)=0.541 <= 0.1*4=0.4? No. At 280: 4*exp(-10/3)=0.138>0.4? 0.138 <= 0.4 -> yes at 280? exp(-100/30)=exp(-3.33)=0.0357*4=0.143 <= 0.4 yes.
// Find first sample <= 0.4: 4*exp(-(s-180)/30) <= 0.4 -> exp(-(s-180)/30) <= 0.1 -> (s-180)/30 >= ln(10)=2.3026 -> s >= 249.1 -> first sample at 250? samples every 10 from 190: 250 -> 4*exp(-70/30)=4*0.0970=0.388 <= 0.4 yes.
// But wait: samples2 replaced indices s/10 for s=190..300 -> sample at 250 exists. recovery = 250-180 = 70 s.
check("unit: recovery reached at 70 s", m.recovery_time_s === 70 && m.recovery_reached === true, `${m.recovery_time_s}`);

// No baseline samples -> nulls, no zeros
m = computeEventMetrics(ev, [P(130, 21), P(140, 22)], T0 + 200 * 1000);
check("unit: missing baseline -> null metrics + note", m.baseline_c === null && m.d_t_c_s === null && m.notes.some((n) => n.includes("baseline window")));

// Ongoing event: no closed_at
m = computeEventMetrics({ opened_at: S(120), closed_at: null, duration_s: null }, samples, T0 + 300 * 1000);
check("unit: ongoing event -> recovery undefined note", m.notes.some((n) => n.includes("event still open")) && m.recovery_time_s === null);
check("unit: ongoing event still computes D_T to window end", m.d_t_c_s !== null, String(m.d_t_c_s));

// Fewer than two analysis samples
m = computeEventMetrics(ev, [...samples.slice(0, 12), P(130, 21)], T0 + 200 * 1000);
check("unit: <2 analysis samples -> D_T null + note", m.d_t_c_s === null && m.notes.some((n) => n.includes("fewer than two")));

// --------------------------------------------------- API + Python cross-check
const res = await fetch(`${BASE_URL}/api/metrics?minutes=20000`, { cache: "no-store" });
check("api: HTTP 200", res.status === 200);
const api = await res.json();
check("api: params echoed", api.params.baselineWindowS === DEFAULT_PHYSICS_PARAMS.baselineWindowS);
check("api: events found in real data", api.event_count > 0 && api.metrics.length === api.event_count, String(api.event_count));

const withD = api.metrics.filter((mm) => mm.d_t_c_s !== null);
check("api: real metrics computable", withD.length > 0, `${withD.length}/${api.metrics.length}`);

if (withD.length > 0) {
  const target = withD[0];
  // Re-export the exact analysis interval samples for the Python reference.
  const rows = await sql`
    select extract(epoch from coalesce(captured_at, received_at)) * 1000 as ts_ms,
      coalesce(captured_at, received_at) as ts,
      temperature_c::float8 as temperature_c
    from sensor_readings
    where role = 'INDOOR'
      and coalesce(captured_at, received_at) >= ${new Date(target.analysis_start).toISOString()}
      and coalesce(captured_at, received_at) <= ${new Date(target.analysis_end).toISOString()}
    order by ts asc`;
  const csvLines = ["time_s,T_in_C"];
  const t0ms = rows[0].ts_ms;
  for (const r of rows) csvLines.push(`${((r.ts_ms - t0ms) / 1000).toFixed(3)},${r.temperature_c}`);
  writeFileSync("/tmp/s13_event_export.csv", csvLines.join("\n") + "\n");

  const { execSync } = await import("node:child_process");
  const pyVenv = `${process.cwd()}/.venv/bin/python`;
  const pyBin = existsSync(pyVenv) ? pyVenv : "python3";
  const out = execSync(`${pyBin} analysis/thermal_disturbance.py /tmp/s13_event_export.csv --baseline ${target.baseline_c}`, { encoding: "utf-8" });
  const pyD = Number(out.match(/D_T = ([\d.]+)/)?.[1] ?? NaN);
  check("python: offline reference D_T matches web D_T", Math.abs(pyD - target.d_t_c_s) <= Math.max(0.5, target.d_t_c_s * 1e-6), `web=${target.d_t_c_s} python=${pyD}`);
}

await sql.end();

if (failures > 0) {
  console.log(`PHYSICS VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Physics metrics validation passed (hand-calculated units + web/Python agreement).");
