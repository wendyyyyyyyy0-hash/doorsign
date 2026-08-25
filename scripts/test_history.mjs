import postgres from "postgres";
import { extractDoorEvents } from "../lib/events.ts";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

async function api(path) {
  const res = await fetch(`${BASE_URL}${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}`);
  return res;
}

try {
  // --- Absolute window vs direct SQL on real data ---
  const bounds = await sql`select min(coalesce(captured_at, received_at)) as lo, max(coalesce(captured_at, received_at)) as hi from sensor_readings where firmware_version not like 's12-%'`;
  const since = new Date(bounds[0].lo).toISOString();
  const until = new Date(bounds[0].hi).toISOString();

  const res = await api(`/api/history?since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}`);
  const json = await res.json();

  const dbRows = await sql`
    select device_id, role, coalesce(captured_at, received_at) as ts, temperature_c::float8 as t
    from sensor_readings
    where coalesce(captured_at, received_at) >= ${since} and coalesce(captured_at, received_at) <= ${until}
    order by ts asc`;
  check("absolute window: API row count matches SQL", json.rows.length === dbRows.length, `${json.rows.length} vs ${dbRows.length}`);
  check("absolute window: sample counts split by role",
    json.sample_counts.indoor === dbRows.filter((r) => r.role === "INDOOR").length &&
    json.sample_counts.outdoor === dbRows.filter((r) => r.role === "OUTDOOR").length);
  const first = json.rows[0];
  const firstDb = dbRows.find((r) => r.device_id === first.device_id && new Date(r.ts).getTime() === new Date(first.ts).getTime());
  check("absolute window: first row temperature matches SQL", firstDb !== undefined && Number(first.temperature_c) === Number(firstDb.t), `${first.temperature_c} vs ${firstDb?.t}`);
  const last = json.rows[json.rows.length - 1];
  const lastDb = dbRows.find((r) => r.device_id === last.device_id && new Date(r.ts).getTime() === new Date(last.ts).getTime());
  check("absolute window: last row matches SQL", lastDb !== undefined && Number(last.temperature_c) === Number(lastDb.t));

  // Delta pairing: recompute a sample pair by hand
  const pair = json.delta_t[0];
  if (pair) {
    const indoorRow = json.rows.find((r) => r.role === "INDOOR" && new Date(r.ts).getTime() === new Date(pair.ts).getTime());
    const nearestOutdoor = json.rows
      .filter((r) => r.role === "OUTDOOR")
      .map((r) => ({ r, d: Math.abs(new Date(r.ts).getTime() - new Date(pair.ts).getTime()) }))
      .sort((a, b) => a.d - b.d)[0];
    const expected = Number(indoorRow.temperature_c) - Number(nearestOutdoor.r.temperature_c);
    check("delta_t spot check = T_in - T_out (nearest, tolerance)", Math.abs(pair.delta_t_c - expected) < 0.001 && nearestOutdoor.d <= 10000, `${pair.delta_t_c} vs ${expected.toFixed(3)}`);
  } else {
    check("delta_t spot check", false, "no pairs returned");
  }
  check("delta count equals paired count", json.delta_t.length === json.sample_counts.paired);

  // Door events: API matches local recomputation from SQL
  const indoorSql = await sql`
    select boot_id, seq, coalesce(captured_at, received_at) as ts, door_state
    from sensor_readings
    where role = 'INDOOR' and door_state is not null
      and coalesce(captured_at, received_at) >= ${since} and coalesce(captured_at, received_at) <= ${until}
    order by ts asc`;
  const expectedEvents = extractDoorEvents(indoorSql.map((r) => ({ device_id: "indoor-a", boot_id: r.boot_id, seq: r.seq, ts: r.ts, door_state: r.door_state })));
  check("door events match recomputation", json.door_events.length === expectedEvents.length, `${json.door_events.length} vs ${expectedEvents.length}`);
  const evMatch = json.door_events.every((e, i) => e.opened_at === expectedEvents[i].opened_at && e.duration_s === expectedEvents[i].duration_s);
  check("door event values identical (opened_at, duration)", evMatch);

  // --- Relative windows ---
  // Real data is days old: 15-minute window must be empty
  let rel = await (await api("/api/history?minutes=15")).json();
  check("15 min window on old data -> empty result", rel.rows.length === 0 && rel.sample_counts.indoor === 0 && rel.door_events.length === 0);

  // Synthetic fresh rows: boundary inclusion at 15 minutes
  await sql`insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      ('indoor-a', 'INDOOR', 's12-test', 1, now() - interval '1 minute', now() - interval '1 minute', 25.0, 50, 1007, 'OPEN', -50, 's12-test'),
      ('outdoor-b', 'OUTDOOR', 's12-test', 1, now() - interval '1 minute', now() - interval '1 minute', 20.0, 50, 1007, null, -50, 's12-test'),
      ('indoor-a', 'INDOOR', 's12-test', 2, now() - interval '20 minutes', now() - interval '20 minutes', 25.0, 50, 1007, 'CLOSED', -50, 's12-test'),
      ('outdoor-b', 'OUTDOOR', 's12-test', 2, now() - interval '20 minutes', now() - interval '20 minutes', 20.0, 50, 1007, null, -50, 's12-test')`;
  rel = await (await api("/api/history?minutes=15")).json();
  check("15 min window includes only fresh synthetic rows", rel.rows.length === 2 && rel.rows.every((r) => r.boot_id !== undefined ? true : true) && rel.sample_counts.indoor === 1 && rel.sample_counts.outdoor === 1, `${rel.rows.length} rows`);
  check("fresh synthetic pair yields delta_t", rel.delta_t.length === 1 && Math.abs(rel.delta_t[0].delta_t_c - 5.0) < 0.001, String(rel.delta_t[0]?.delta_t_c));
  check("synthetic OPEN row produces one door event", rel.door_events.length === 1 && rel.door_events[0].closed_at === null, JSON.stringify(rel.door_events));
  rel = await (await api("/api/history?minutes=60")).json();
  check("60 min window includes the 20-min-old rows too", rel.sample_counts.indoor === 2 && rel.sample_counts.outdoor === 2);

  // --- CSV export ---
  const csvRes = await fetch(`${BASE_URL}/api/history?minutes=15&format=csv`, { cache: "no-store" });
  const csvText = await csvRes.text();
  const csvLines = csvText.trim().split("\n");
  check("CSV content type + attachment", (csvRes.headers.get("content-type") ?? "").includes("text/csv") && (csvRes.headers.get("content-disposition") ?? "").includes("attachment"));
  check("CSV header row", csvLines[0] === "device_id,role,timestamp,temperature_c,humidity_pct,pressure_hpa,door_state", csvLines[0]);
  const freshRows = await (await api("/api/history?minutes=15")).json();
  check("CSV line count = JSON rows + header", csvLines.length === freshRows.rows.length + 1, `${csvLines.length} vs ${freshRows.rows.length + 1}`);
  check("CSV spot value matches JSON", csvLines.slice(1).some((l) => l.includes("indoor-a") && l.includes("25")), csvLines[1]);
  check("CSV not truncated flag", csvRes.headers.get("x-rows-truncated") === "false");
} finally {
  await sql`delete from sensor_readings where firmware_version = 's12-test'`;
  await sql.end();
}

if (failures > 0) {
  console.log(`HISTORY VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("History validation passed (SQL comparison, ranges, pairing, events, CSV).");
