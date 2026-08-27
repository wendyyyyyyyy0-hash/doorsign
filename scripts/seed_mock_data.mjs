/**
 * Seed SYNTHETIC demonstration data into the database.
 *
 * Simulates three room profiles (cool / warm / hot-vs-cold-night), each with
 * five labeled door-open events and first-order recovery, plus a matched
 * outdoor node. All rows are tagged:
 *   - sensor_readings.firmware_version = 'mocksim'
 *   - experiments.condition_code like 'sim-%', notes = 'mocksim synthetic'
 *
 * Purge everything this script created:
 *   node scripts/seed_mock_data.mjs --purge
 *
 * IMPORTANT: mocksim rows are demonstration data only. They must be purged
 * before real trials are analyzed or exported.
 *
 * Usage:
 *   node scripts/seed_mock_data.mjs [--hours 24] [--purge]
 * Reads DATABASE_URL from env or .env.local (pooled; inserts use the direct
 * endpoint derived by removing '-pooler').
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";

const args = process.argv.slice(2);
const PURGE = args.includes("--purge");
const hoursIdx = args.indexOf("--hours");
const HOURS = hoursIdx >= 0 ? Number(args[hoursIdx + 1]) : 24;

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    if (line.startsWith("DATABASE_URL=")) return line.slice("DATABASE_URL=".length).trim();
  }
  throw new Error("DATABASE_URL not found in env or .env.local");
}

const pooled = databaseUrl();
const direct = pooled.replace("-pooler.", ".");
const sql = postgres(direct, { max: 1, prepare: false, ssl: "require" });

const MOCK_TAG = "mocksim";

const SCENARIOS = [
  { code: "sim-cool-room", label: "Cool room (ΔT≈6.5°C)", tInEq: 22.0, tOutMean: 15.5, tOutAmp: 0.5, rhOut: 62, rhIn: 50, k: 0.020, tauOpenS: 100 },
  { code: "sim-warm-room", label: "Warm room (ΔT≈2.5°C)", tInEq: 25.5, tOutMean: 23.0, tOutAmp: 0.7, rhOut: 55, rhIn: 46, k: 0.012, tauOpenS: 140 },
  { code: "sim-hot-room", label: "Hot room vs cold night (ΔT≈15°C)", tInEq: 27.5, tOutMean: 12.0, tOutAmp: 1.0, rhOut: 38, rhIn: 44, k: 0.030, tauOpenS: 80 },
];
const OPEN_DURATIONS_S = [20, 40, 60, 90, 120];
const EVENT_FRACTIONS = [0.15, 0.3, 0.45, 0.6, 0.75];
const STEP_S = 5;

function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648 - 0.5;
  };
}

async function purge() {
  const r1 = await sql`delete from sensor_readings where firmware_version = ${MOCK_TAG}`;
  const r2 = await sql`delete from experiments where condition_code like 'sim-%' and notes = 'mocksim synthetic'`;
  console.log(`purged ${r1.count} mock readings, ${r2.count} mock experiments`);
  await sql.end();
}

async function seed() {
  const nowMs = Date.now();
  const startMs = nowMs - HOURS * 3600_000;
  const phaseMs = (HOURS * 3600_000) / SCENARIOS.length;
  const rand = rng(20260827);
  const endPadMs = 10_000;

  const readings = [];
  const experimentRows = [];

  SCENARIOS.forEach((sc, scIdx) => {
    const phaseStart = startMs + scIdx * phaseMs;
    const phaseEnd = phaseStart + phaseMs - (scIdx === SCENARIOS.length - 1 ? endPadMs : 0);

    const events = OPEN_DURATIONS_S.map((dur, i) => ({
      openMs: phaseStart + EVENT_FRACTIONS[i] * (phaseEnd - phaseStart),
      durS: dur,
      index: i + 1,
    }));

    events.forEach((ev) => {
      experimentRows.push({
        experiment_code: `${sc.code}-t${String(ev.index).padStart(2, "0")}`,
        condition_code: sc.code,
        trial_index: ev.index,
        started_at: new Date(ev.openMs - 90_000).toISOString(),
        ended_at: new Date(ev.openMs + ev.durS * 1000 + 950_000).toISOString(),
        planned: ev.durS,
      });
    });

    let tIn = sc.tInEq;
    let rhIn = sc.rhIn;
    let seqA = 0;
    let seqB = 0;
    const bootA = `${MOCK_TAG}-${sc.code}-a`;
    const bootB = `${MOCK_TAG}-${sc.code}-b`;
    let rssiA = -52 + rand() * 6;
    let rssiB = -58 + rand() * 6;
    let p = 1009.0 + 1.5 * Math.sin(scIdx * 2.1);

    for (let t = phaseStart; t < phaseEnd; t += STEP_S * 1000) {
      const elapsedS = (t - phaseStart) / 1000;
      const tOut = sc.tOutMean + sc.tOutAmp * Math.sin((2 * Math.PI * elapsedS) / (6 * 3600) + scIdx * 1.3) + rand() * 0.06;
      const rhOut = sc.rhOut + rand() * 1.2;
      p += rand() * 0.01;

      const activeEvent = events.find((ev) => t >= ev.openMs && t < ev.openMs + ev.durS * 1000);
      const dt = STEP_S;
      if (activeEvent) {
        tIn += (tOut - tIn) * (1 - Math.exp(-dt / sc.tauOpenS));
        rhIn += (rhOut - rhIn) * (1 - Math.exp(-dt / sc.tauOpenS));
      } else {
        tIn = sc.tInEq + (tIn - sc.tInEq) * Math.exp(-sc.k * dt);
        rhIn = sc.rhIn + (rhIn - sc.rhIn) * Math.exp(-sc.k * 2 * dt);
      }
      rssiA += rand() * 0.5;
      rssiB += rand() * 0.5;

      const iso = new Date(t).toISOString();
      const door = activeEvent ? "OPEN" : "CLOSED";
      readings.push({
        device_id: "indoor-a", role: "INDOOR", boot_id: bootA, seq: seqA++,
        captured_at: iso, received_at: iso,
        temperature_c: tIn + rand() * 0.04, humidity_pct: rhIn + rand() * 0.4,
        pressure_hpa: p + rand() * 0.05, door_state: door,
        rssi_dbm: Math.round(Math.max(-80, Math.min(-30, rssiA))),
      });
      readings.push({
        device_id: "outdoor-b", role: "OUTDOOR", boot_id: bootB, seq: seqB++,
        captured_at: iso, received_at: iso,
        temperature_c: tOut, humidity_pct: rhOut,
        pressure_hpa: p + rand() * 0.05, door_state: null,
        rssi_dbm: Math.round(Math.max(-85, Math.min(-30, rssiB))),
      });
    }
  });

  console.log(`generated ${readings.length} readings and ${experimentRows.length} experiment trials`);

  const CHUNK = 1000;
  for (let i = 0; i < readings.length; i += CHUNK) {
    const chunk = readings.slice(i, i + CHUNK).map((r) => ({
      device_id: r.device_id, role: r.role, boot_id: r.boot_id, seq: r.seq,
      captured_at: r.captured_at, received_at: r.received_at,
      temperature_c: Math.round(r.temperature_c * 1000) / 1000,
      humidity_pct: Math.round(r.humidity_pct * 1000) / 1000,
      pressure_hpa: Math.round(r.pressure_hpa * 1000) / 1000,
      door_state: r.door_state, rssi_dbm: r.rssi_dbm, firmware_version: MOCK_TAG,
    }));
    await sql`insert into sensor_readings ${sql(chunk, "device_id", "role", "boot_id", "seq", "captured_at", "received_at", "temperature_c", "humidity_pct", "pressure_hpa", "door_state", "rssi_dbm", "firmware_version")}`;
  }
  console.log("readings inserted");

  for (const e of experimentRows) {
    await sql`insert into experiments
        (experiment_code, condition_code, trial_index, started_at, ended_at, planned_door_duration_s, notes)
      values
        (${e.experiment_code}, ${e.condition_code}, ${e.trial_index}, ${e.started_at}::timestamptz, ${e.ended_at}::timestamptz, ${e.planned}, 'mocksim synthetic')
      on conflict (experiment_code) do nothing`;
  }
  console.log(`experiments inserted (${SCENARIOS.map((s) => s.label).join(" | ")})`);
  await sql.end();
}

async function topup() {
  const latest = await sql`
    select device_id, role, temperature_c::float8 as t, humidity_pct::float8 as rh, pressure_hpa::float8 as p, door_state, boot_id,
      (select max(seq) + 1 from sensor_readings r2 where r2.device_id = s.device_id and r2.boot_id = s.boot_id) as next_seq
    from (
      select distinct on (device_id) * from sensor_readings where firmware_version = ${MOCK_TAG} order by device_id, received_at desc
    ) s`;
  if (latest.length === 0) {
    console.log("no mocksim rows to top up - run seed first");
    await sql.end();
    return;
  }
  const iso = new Date().toISOString();
  const rand = rng(Date.now() % 2147483648);
  for (const r of latest) {
    await sql`insert into sensor_readings
        (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
      values
        (${r.device_id}, ${r.role}, ${r.boot_id}, ${r.next_seq}, ${iso}, ${iso},
         ${Math.round((r.t + rand() * 0.05) * 1000) / 1000}, ${Math.round((r.rh + rand() * 0.3) * 1000) / 1000},
         ${Math.round((r.p + rand() * 0.05) * 1000) / 1000}, ${r.role === "INDOOR" ? r.door_state : null}, -52, ${MOCK_TAG})`;
  }
  console.log(`topped up ${latest.length} rows at ${iso} (nodes read ONLINE for the next 60 s)`);
  await sql.end();
}

if (PURGE) {
  await purge();
} else if (args.includes("--topup")) {
  await topup();
} else {
  const existing = await sql`select count(*)::int as n from sensor_readings where firmware_version = ${MOCK_TAG}`;
  if (existing[0].n > 0) {
    console.log(`${existing[0].n} mocksim rows already present - run with --purge first if you want to regenerate`);
    await sql.end();
    process.exit(1);
  }
  await seed();
}
