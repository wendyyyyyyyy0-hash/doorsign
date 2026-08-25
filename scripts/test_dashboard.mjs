import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

async function latest() {
  const res = await fetch(`${BASE_URL}/api/latest`, { cache: "no-store" });
  if (!res.ok) throw new Error(`/api/latest HTTP ${res.status}`);
  return res.json();
}

async function pageOk() {
  const res = await fetch(`${BASE_URL}/`, { cache: "no-store" });
  const html = await res.text();
  return res.status === 200 && html.includes("Thermal Disturbance Dashboard");
}

function statusOf(json, deviceId) {
  return json.devices.find((d) => d.device_id === deviceId)?.status;
}

try {
  // State 1: current real data - both nodes recorded previously, both OFFLINE now
  let json = await latest();
  check("state 1 (both offline): page renders", await pageOk());
  check("state 1: indoor-a OFFLINE", statusOf(json, "indoor-a") === "OFFLINE", statusOf(json, "indoor-a"));
  check("state 1: outdoor-b OFFLINE", statusOf(json, "outdoor-b") === "OFFLINE", statusOf(json, "outdoor-b"));

  // State 2: one node live (fresh synthetic indoor rows only)
  await sql`insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      ('indoor-a', 'INDOOR', 's11-test', 1, now() - interval '5 seconds', now() - interval '5 seconds', 24.5, 50, 1007, 'CLOSED', -50, 's11-test')`;
  json = await latest();
  check("state 2 (one node live): page renders", await pageOk());
  check("state 2: indoor-a ONLINE", statusOf(json, "indoor-a") === "ONLINE", statusOf(json, "indoor-a"));
  check("state 2: outdoor-b still OFFLINE (truthful)", statusOf(json, "outdoor-b") === "OFFLINE", statusOf(json, "outdoor-b"));

  // State 3: stale node (indoor row 2 minutes old)
  await sql`delete from sensor_readings where firmware_version = 's11-test'`;
  await sql`insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      ('indoor-a', 'INDOOR', 's11-test', 2, now() - interval '120 seconds', now() - interval '120 seconds', 24.5, 50, 1007, 'OPEN', -50, 's11-test')`;
  json = await latest();
  check("state 3 (stale node): page renders", await pageOk());
  check("state 3: indoor-a STALE", statusOf(json, "indoor-a") === "STALE", statusOf(json, "indoor-a"));
  check("state 3: outdoor-b OFFLINE", statusOf(json, "outdoor-b") === "OFFLINE", statusOf(json, "outdoor-b"));

  // Clock warning surface check on stale-but-NTP-null data
  await sql`delete from sensor_readings where firmware_version = 's11-test'`;
  await sql`insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      ('indoor-a', 'INDOOR', 's11-test', 3, null, now() - interval '5 seconds', 24.5, 50, 1007, 'CLOSED', -50, 's11-test')`;
  json = await latest();
  const indoor = json.devices.find((d) => d.device_id === "indoor-a");
  check("state 3b: fresh no-NTP row -> ONLINE + clock warning", indoor?.status === "ONLINE" && /NTP/.test(indoor?.clock_warning ?? ""), indoor?.clock_warning);
} finally {
  await sql`delete from sensor_readings where firmware_version = 's11-test'`;
  await sql.end();
}

// State 4: no data at all (empty scratch database, separate server instance on :3101)
const { execSync, spawn } = await import("node:child_process");
try {
  execSync(`docker compose exec -T postgres psql -U doorsign -d postgres -c "drop database if exists doorsign_empty"`, { stdio: "pipe" });
  execSync(`docker compose exec -T postgres psql -U doorsign -d postgres -c "create database doorsign_empty"`, { stdio: "pipe" });
  execSync(`DATABASE_URL=postgres://doorsign:doorsign@localhost:5432/doorsign_empty node scripts/migrate.mjs`, { stdio: "pipe" });

  const emptyServer = spawn("npm", ["run", "start", "--", "--port", "3101"], {
    env: { ...process.env, DATABASE_URL: "postgres://doorsign:doorsign@localhost:5432/doorsign_empty" },
    stdio: "ignore",
    detached: true,
  });
  await new Promise((r) => setTimeout(r, 4000));
  try {
    const res = await fetch("http://localhost:3101/api/latest", { cache: "no-store" });
    const empty = await res.json();
    check("state 4 (no data): /api/latest HTTP 200", res.status === 200);
    check("state 4: both devices UNSEEN", empty.devices.every((d) => d.status === "UNSEEN"), empty.devices.map((d) => d.status).join(","));
    check("state 4: no readings, no delta", empty.indoor === null && empty.outdoor === null && empty.delta_t_c === null);
    const evRes = await fetch("http://localhost:3101/api/events?minutes=1440", { cache: "no-store" });
    const evJson = await evRes.json();
    check("state 4: events endpoint returns zero events", evRes.status === 200 && evJson.count === 0, String(evJson.count));
    const pageRes = await fetch("http://localhost:3101/", { cache: "no-store" });
    const html = await pageRes.text();
    check("state 4: page renders without crash", pageRes.status === 200 && html.includes("Thermal Disturbance Dashboard"));
  } finally {
    process.kill(-emptyServer.pid, "SIGTERM");
  }
} finally {
  execSync(`docker compose exec -T postgres psql -U doorsign -d postgres -c "drop database if exists doorsign_empty"`, { stdio: "pipe" });
}

if (failures > 0) {
  console.log(`DASHBOARD VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Dashboard truthfulness validation passed (both-offline, one-node-live, stale, no-data states).");
