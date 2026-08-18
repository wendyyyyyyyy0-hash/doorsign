import postgres from "postgres";
import { ingestSchema } from "../lib/schema.ts";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });

const basePayload = {
  schema_version: 1,
  device_id: "indoor-a",
  role: "INDOOR",
  boot_id: "s02check",
  seq: 1,
  captured_at: "2026-08-18T06:00:00Z",
  temperature_c: 24.3,
  humidity_pct: 45.2,
  pressure_hpa: 1009.1,
  door_state: "CLOSED",
  rssi_dbm: -55,
  firmware_version: "s02-validate",
};

const nodeBPayload = {
  ...basePayload,
  device_id: "outdoor-b",
  role: "OUTDOOR",
  door_state: null,
};

function withOverrides(overrides) {
  return { ...basePayload, ...overrides };
}

const schemaCases = [
  ["valid Node A payload accepted", basePayload, true],
  ["valid Node B payload accepted", nodeBPayload, true],
  ["INDOOR without door_state rejected", withOverrides({ door_state: null }), false],
  ["OUTDOOR with door_state rejected", withOverrides({ role: "OUTDOOR", door_state: "OPEN" }), false],
  ["invalid role rejected", withOverrides({ role: "BASEMENT" }), false],
  ["wrong schema_version rejected", withOverrides({ schema_version: 2 }), false],
  ["negative seq rejected", withOverrides({ seq: -1 }), false],
  ["out-of-range temperature rejected", withOverrides({ temperature_c: 120 }), false],
  ["out-of-range humidity rejected", withOverrides({ humidity_pct: 140 }), false],
  ["out-of-range pressure rejected", withOverrides({ pressure_hpa: 90 }), false],
  ["bad device_id charset rejected", withOverrides({ device_id: "indoor a!" }), false],
  ["captured_at null accepted (NTP not synced)", withOverrides({ captured_at: null }), true],
];

let failures = 0;

function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

for (const [name, payload, expectValid] of schemaCases) {
  const result = ingestSchema.safeParse(payload);
  check(name, result.success === expectValid, result.success ? "" : result.error.issues[0].message);
}

async function insert(payload) {
  const parsed = ingestSchema.parse(payload);
  await sql`
    insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      (${parsed.device_id}, ${parsed.role}, ${parsed.boot_id}, ${parsed.seq}, ${parsed.captured_at},
       ${parsed.temperature_c}, ${parsed.humidity_pct}, ${parsed.pressure_hpa}, ${parsed.door_state},
       ${parsed.rssi_dbm ?? null}, ${parsed.firmware_version})
  `;
}

async function insertRaw(overrides) {
  const row = { ...basePayload, ...overrides };
  await sql`
    insert into sensor_readings
      (device_id, role, boot_id, seq, captured_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
    values
      (${row.device_id}, ${row.role}, ${row.boot_id}, ${row.seq}, ${row.captured_at},
       ${row.temperature_c}, ${row.humidity_pct}, ${row.pressure_hpa}, ${row.door_state},
       ${row.rssi_dbm}, ${row.firmware_version})
  `;
}

async function expectDbError(name, overrides, expectedCode) {
  try {
    await insertRaw(overrides);
    check(name, false, "insert unexpectedly succeeded");
  } catch (error) {
    check(name, error.code === expectedCode, `pg code ${error.code}`);
  }
}

try {
  await sql`delete from sensor_readings where boot_id = 's02check'`;
  await insert(basePayload);
  check("valid Node A row inserted", true);
  await insert(nodeBPayload);
  check("valid Node B row inserted", true);

  await expectDbError("duplicate (device_id, boot_id, seq) rejected", { seq: 1 }, "23505");
  await insert(withOverrides({ seq: 1, boot_id: "s02check-2" }));
  check("retry identity new boot_id with same seq accepted", true);
  await expectDbError("INDOOR null door_state rejected by DB", { seq: 2, door_state: null }, "23514");
  await expectDbError("OUTDOOR with door_state rejected by DB", { seq: 3, role: "OUTDOOR", door_state: "OPEN", device_id: "outdoor-b" }, "23514");

  const rows = await sql`select device_id, role, seq, captured_at, received_at, door_state from sensor_readings where boot_id like 's02check%' order by seq`;
  check("stored rows carry captured_at and received_at", rows.every((r) => r.captured_at !== null && r.received_at !== null));
  check("retry identity rows are distinct measurements", rows.length === 3, `row count ${rows.length}`);
} finally {
  await sql`delete from sensor_readings where boot_id like 's02check%'`;
  await sql.end();
}

if (failures > 0) {
  console.log(`CONTRACT VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Contract validation passed (schema + database invariants).");
