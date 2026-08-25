import postgres from "postgres";
import { classifyHealth, clockQuality } from "../lib/health.ts";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

function approx(a, b, tol = 0.5) {
  return Math.abs(a - b) <= tol;
}

// Unit tests: health classification thresholds
check("null seen -> UNSEEN", classifyHealth(null) === "UNSEEN");
check("30 s -> ONLINE", classifyHealth(30) === "ONLINE");
check("60 s boundary -> ONLINE", classifyHealth(60) === "ONLINE");
check("61 s -> STALE", classifyHealth(61) === "STALE");
check("15 min boundary -> STALE", classifyHealth(900) === "STALE");
check("901 s -> OFFLINE", classifyHealth(901) === "OFFLINE");
check("custom thresholds honored", classifyHealth(5, 2, 10) === "STALE" && classifyHealth(11, 2, 10) === "OFFLINE");

// Unit tests: clock quality
const noNtp = clockQuality(null, "2026-08-20T10:00:00Z");
check("missing captured_at -> ntp_synced false + warning", noNtp.ntp_synced === false && /NTP/.test(noNtp.clock_warning ?? ""));
const good = clockQuality("2026-08-20T10:00:00Z", "2026-08-20T10:00:02Z");
check("2 s skew -> synced, no warning", good.ntp_synced === true && good.clock_warning === null && approx(good.clock_skew_s ?? 0, 2));
const bad = clockQuality("2026-08-20T10:00:00Z", "2026-08-20T10:01:00Z");
check("60 s skew -> warning", /skew/.test(bad.clock_warning ?? "") && approx(bad.clock_skew_s ?? 0, 60));

async function latest() {
  const res = await fetch(`${BASE_URL}/api/latest`, { cache: "no-store" });
  if (!res.ok) throw new Error(`/api/latest HTTP ${res.status}`);
  return res.json();
}

try {
  // Live state: registry reports both real nodes
  let json = await latest();
  const ids = json.devices.map((d) => d.device_id).sort();
  check("registry lists indoor-a and outdoor-b", ids.join(",") === "indoor-a,outdoor-b", ids.join(","));
  for (const d of json.devices) {
    check(`${d.device_id} has role-specific status`, ["ONLINE", "STALE", "OFFLINE"].includes(d.status), d.status);
  }

  // Controlled simulation via temporary expected devices
  await sql`insert into devices (device_id, role, label, expected) values
      ('s09-offline', 'OUTDOOR', 'sim offline', true),
      ('s09-stale', 'OUTDOOR', 'sim stale', true),
      ('s09-nontp', 'INDOOR', 'sim no ntp', true),
      ('s09-skew', 'OUTDOOR', 'sim skew', true)
    on conflict (device_id) do nothing`;

  await sql`insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      ('s09-offline', 'OUTDOOR', 's09-test', 0, now() - interval '1 hour', now() - interval '1 hour', 20, 50, 1005, null, -50, 's09-test'),
      ('s09-stale', 'OUTDOOR', 's09-test', 0, now() - interval '120 seconds', now() - interval '120 seconds', 20, 50, 1005, null, -50, 's09-test'),
      ('s09-nontp', 'INDOOR', 's09-test', 0, null, now() - interval '5 seconds', 20, 50, 1005, 'CLOSED', -50, 's09-test'),
      ('s09-skew', 'OUTDOOR', 's09-test', 0, now() - interval '65 seconds', now() - interval '5 seconds', 20, 50, 1005, null, -50, 's09-test')`;

  json = await latest();
  const byId = Object.fromEntries(json.devices.map((d) => [d.device_id, d]));
  check("sim 1h-old node -> OFFLINE", byId["s09-offline"]?.status === "OFFLINE", byId["s09-offline"]?.status);
  check("sim 120s-old node -> STALE", byId["s09-stale"]?.status === "STALE", byId["s09-stale"]?.status);
  check("sim fresh no-NTP node -> ONLINE", byId["s09-nontp"]?.status === "ONLINE", byId["s09-nontp"]?.status);
  check("sim no-NTP node shows clock warning", /NTP/.test(byId["s09-nontp"]?.clock_warning ?? ""), byId["s09-nontp"]?.clock_warning);
  check("sim 60s-skew node shows skew warning", /skew/.test(byId["s09-skew"]?.clock_warning ?? ""), byId["s09-skew"]?.clock_warning);
  check("real nodes unaffected by simulations", json.devices.filter((d) => !d.device_id.startsWith("s09-")).length === 2);

  // Clock diagnostics are based on timestamps, not process memory: server has no node state.
} finally {
  await sql`delete from sensor_readings where firmware_version = 's09-test'`;
  await sql`delete from devices where device_id like 's09-%'`;
  await sql.end();
}

const json = await latest();
check("cleanup restores registry to two devices", json.devices.length === 2, `count ${json.devices.length}`);

if (failures > 0) {
  console.log(`HEALTH VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Health validation passed (classification, clock quality, live registry simulation).");
