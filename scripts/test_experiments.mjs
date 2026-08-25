import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3100";
const CONDITION = "s14mock";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

async function api(path, init) {
  const res = await fetch(`${BASE_URL}${path}`, { cache: "no-store", ...init });
  return res;
}

let seq = 1;
async function insertSyntheticTrial(trialStartMs, indoorBase) {
  const openAt = trialStartMs + 30_000;
  const closeAt = openAt + 30_000;
  const endAt = trialStartMs + 500_000;
  const rows = [];
  for (let t = trialStartMs - 180_000; t <= endAt; t += 5_000) {
    let tin = indoorBase;
    let door = "CLOSED";
    if (t >= openAt && t < closeAt) {
      door = "OPEN";
      tin = indoorBase - (1.0 * (t - openAt)) / 30_000;
    } else if (t >= closeAt) {
      tin = indoorBase - 1.0 + 1.0 * (1 - Math.exp(-(t - closeAt) / 60_000));
    }
    const iso = new Date(t).toISOString();
    rows.push({ device: "indoor-a", role: "INDOOR", t: iso, temp: tin, door });
    rows.push({ device: "outdoor-b", role: "OUTDOOR", t: iso, temp: 20.0, door: null });
  }
  for (const r of rows) {
    await sql`insert into sensor_readings
        (device_id, role, boot_id, seq, captured_at, received_at, temperature_c, humidity_pct, pressure_hpa, door_state, rssi_dbm, firmware_version)
      values
        (${r.device}, ${r.role}, 's14-test', ${seq++}, ${r.t}, ${r.t}, ${r.temp}, 50, 1007, ${r.door}, -50, 's14-test')`;
  }
  return { openAt, closeAt, endAt };
}

try {
  // Create 5 mock trials, one at a time, with synthetic data inside each window
  const trialIds = [];
  let cursor = Date.now() - 5 * 600_000;
  for (let i = 1; i <= 5; i++) {
    const notes = i === 3 ? "anomaly: door reopened during recovery" : `mock trial ${i}`;
    const createRes = await api("/api/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ condition_code: CONDITION, planned_door_duration_s: 30, notes }),
    });
    if (!createRes.ok) throw new Error(`create trial ${i} failed: ${await createRes.text()}`);
    const created = (await createRes.json()).trial;
    trialIds.push(created.id);

    // Synthetic data is anchored to a window ending in the recent past
    const anchor = cursor;
    await sql`update experiments set started_at = ${new Date(anchor).toISOString()}::timestamptz where id = ${created.id}`;
    const { endAt } = await insertSyntheticTrial(anchor, 24.0 + i * 0.05);
    const endRes = await api("/api/experiments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: created.id, ended_at: new Date(endAt).toISOString() }),
    });
    if (!endRes.ok) throw new Error(`end trial ${i} failed: ${await endRes.text()}`);
    cursor = endAt + 120_000;
    check(`trial ${i} created as ${created.experiment_code}`, created.condition_code === CONDITION && created.trial_index === i, created.experiment_code);
  }

  // Verify condition summary + derived metrics
  const listRes = await api(`/api/experiments?condition_code=${CONDITION}`);
  const list = await listRes.json();
  check("condition lists 5 trials and is complete", list.conditions.length === 1 && list.conditions[0].trial_count === 5 && list.conditions[0].complete === true, JSON.stringify(list.conditions.map((c) => c.trial_count)));
  const trials = list.conditions[0].trials;
  check("every trial carries metadata (planned, notes, start/end)", trials.every((t) => Number(t.planned_door_duration_s) === 30 && t.notes && t.started_at && t.ended_at));
  check("actual door duration derived from door events (30 s)", trials.every((t) => t.actual_door_duration_s !== null && Math.abs(t.actual_door_duration_s - 30) <= 10.1), trials.map((t) => t.actual_door_duration_s).join(","));
  check("initial Delta T computed (~4 C, per-trial indoor base)", trials.every((t, i) => t.initial_delta_t_c !== null && Math.abs(t.initial_delta_t_c - (4.0 + (i + 1) * 0.05)) < 0.05), trials.map((t) => t.initial_delta_t_c).join(","));
  check("D_T computed for every trial", trials.every((t) => t.d_t_c_s !== null && t.d_t_c_s > 0), trials.map((t) => t.d_t_c_s).join(","));
  check("baseline ~ indoor base", trials.every((t) => t.baseline_c !== null && Math.abs(t.baseline_c - 24.0) < 0.4), trials.map((t) => t.baseline_c).join(","));
  check("recovery time detected (~135-145 s)", trials.every((t) => t.recovery_time_s !== null && t.recovery_time_s > 100 && t.recovery_time_s < 200), trials.map((t) => t.recovery_time_s).join(","));
  const anomaly = trials.find((t) => t.trial_index === 3);
  check("anomaly trial preserved and flagged, not deleted", anomaly && anomaly.anomaly === true && /anomaly/i.test(anomaly.notes));

  // Export checks: metadata accompanies raw and derived data
  const trialsCsvRes = await api(`/api/experiments?condition_code=${CONDITION}&format=csv&dataset=trials`);
  const trialsCsv = await trialsCsvRes.text();
  const trialsLines = trialsCsv.trim().split("\n");
  check("trials CSV: header + 5 rows", trialsLines.length === 6 && trialsLines[0].startsWith("experiment_code,condition_code,trial_index,"), String(trialsLines.length));
  check("trials CSV: anomaly flag present on trial 3 row", trialsLines.some((l) => l.includes("-t03") && l.includes("true")), trialsLines[3]?.slice(-60));
  check("trials CSV: derived metrics in every row", trialsLines.slice(1).every((l) => l.split(",").length === 14));

  const samplesCsvRes = await api(`/api/experiments?condition_code=${CONDITION}&format=csv&dataset=samples`);
  const samplesCsv = await samplesCsvRes.text();
  const samplesLines = samplesCsv.trim().split("\n");
  const dbCount = await sql`
    select count(*)::int as n
    from experiments e
    join sensor_readings s
      on coalesce(s.captured_at, s.received_at) >= e.started_at
     and coalesce(s.captured_at, s.received_at) <= e.ended_at
    where e.condition_code = ${CONDITION}`;
  check("samples CSV row count matches SQL join", samplesLines.length - 1 === dbCount[0].n, `${samplesLines.length - 1} vs ${dbCount[0].n}`);
  check("samples CSV: every raw row carries trial metadata", samplesLines.slice(1).every((l) => l.includes(`${CONDITION}-t`)), samplesLines[1]?.slice(0, 60));
  check("samples CSV: content type + attachment", (samplesCsvRes.headers.get("content-type") ?? "").includes("text/csv") && (samplesCsvRes.headers.get("content-disposition") ?? "").includes("attachment"));

  // Validation rejects bad input
  const badRes = await api("/api/experiments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ condition_code: "bad code!" }),
  });
  check("invalid condition_code rejected", badRes.status === 400);
} finally {
  await sql`delete from sensor_readings where firmware_version = 's14-test'`;
  await sql`delete from experiments where condition_code = ${CONDITION}`;
  await sql.end();
}

if (failures > 0) {
  console.log(`EXPERIMENTS VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Experiment workflow validation passed (mock 5-trial condition with full metadata export).");
