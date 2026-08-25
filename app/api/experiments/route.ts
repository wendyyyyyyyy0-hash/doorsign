import { db } from "@/lib/db";
import { extractDoorEvents, pairReadings } from "@/lib/events";
import { computeEventMetrics, DEFAULT_PHYSICS_PARAMS } from "@/lib/physics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REQUIRED_TRIALS_PER_CONDITION = 5;

type TrialRow = {
  id: number;
  experiment_code: string;
  condition_code: string;
  trial_index: number;
  started_at: string;
  ended_at: string | null;
  planned_door_duration_s: number | null;
  actual_door_duration_s: number | null;
  initial_delta_t_c: number | null;
  notes: string | null;
  d_t_c_s: number | null;
  peak_amplitude_c: number | null;
  baseline_c: number | null;
  recovery_time_s: number | null;
  anomaly: boolean;
};

function csvEscape(value: string | number | null): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function trialData(sinceIso: string | null, untilIso: string | null, conditionCode: string | null) {
  const sql = db();
  const trials = (await sql`
    select id, experiment_code, condition_code, trial_index,
      started_at, ended_at, planned_door_duration_s, initial_delta_t_c, notes, created_at
    from experiments
    where ${conditionCode ? sql`condition_code = ${conditionCode}` : sql`true`}
      ${sinceIso ? sql`and started_at >= ${sinceIso}` : sql``}
      ${untilIso ? sql`and started_at <= ${untilIso}` : sql``}
    order by condition_code asc, trial_index asc, started_at asc
  `) as unknown as {
    id: number;
    experiment_code: string;
    condition_code: string;
    trial_index: number;
    started_at: string;
    ended_at: string | null;
    planned_door_duration_s: number | null;
    initial_delta_t_c: number | null;
    notes: string | null;
  }[];

  const enriched: TrialRow[] = [];
  for (const t of trials) {
    const trialEnd = t.ended_at ?? new Date().toISOString();
    const rows = (await sql`
      select device_id, role, boot_id, seq,
        coalesce(captured_at, received_at) as ts,
        extract(epoch from coalesce(captured_at, received_at)) * 1000 as ts_ms,
        temperature_c::float8 as temperature_c, door_state
      from sensor_readings
      where coalesce(captured_at, received_at) >= ${new Date(new Date(t.started_at).getTime() - DEFAULT_PHYSICS_PARAMS.baselineWindowS * 1000).toISOString()}
        and coalesce(captured_at, received_at) <= ${trialEnd}
      order by ts asc
    `) as unknown as {
      device_id: string;
      role: "INDOOR" | "OUTDOOR";
      boot_id: string;
      seq: number;
      ts: string;
      ts_ms: number;
      temperature_c: number;
      door_state: "OPEN" | "CLOSED" | null;
    }[];

    const indoor = rows.filter((r) => r.role === "INDOOR");
    const outdoor = rows.filter((r) => r.role === "OUTDOOR");

    // Initial Delta T: mean over the pre-trial baseline window when data exists.
    let initialDeltaT: number | null = t.initial_delta_t_c;
    if (initialDeltaT === null) {
      const preStart = new Date(new Date(t.started_at).getTime() - DEFAULT_PHYSICS_PARAMS.baselineWindowS * 1000).getTime();
      const pre = pairReadings(
        indoor.filter((r) => r.ts_ms >= preStart && r.ts_ms < new Date(t.started_at).getTime()).map((r) => ({ ...r, ts: r.ts })),
        outdoor.filter((r) => r.ts_ms >= preStart && r.ts_ms < new Date(t.started_at).getTime()).map((r) => ({ ...r, ts: r.ts })),
        10,
      );
      if (pre.pairs.length > 0) {
        initialDeltaT =
          Math.round((pre.pairs.reduce((s, p) => s + (Number(p.indoor.temperature_c) - Number(p.outdoor.temperature_c)), 0) / pre.pairs.length) * 1000) / 1000;
        await sql`update experiments set initial_delta_t_c = ${initialDeltaT} where id = ${t.id}`;
      }
    }

    const events = extractDoorEvents(
      indoor.map((r) => ({
        device_id: r.device_id,
        boot_id: r.boot_id,
        seq: r.seq,
        ts: r.ts,
        door_state: (r.door_state ?? "CLOSED") as "OPEN" | "CLOSED",
      })),
    );
    const eventInTrial = events.find((e) => new Date(e.opened_at).getTime() >= new Date(t.started_at).getTime() - 1000);
    const timed = indoor.map((r) => ({ ts: r.ts_ms, temperature_c: r.temperature_c }));
    const metrics = eventInTrial
      ? computeEventMetrics(eventInTrial, timed, new Date(trialEnd).getTime(), DEFAULT_PHYSICS_PARAMS)
      : null;

    enriched.push({
      id: t.id,
      experiment_code: t.experiment_code,
      condition_code: t.condition_code,
      trial_index: t.trial_index,
      started_at: t.started_at,
      ended_at: t.ended_at,
      planned_door_duration_s: t.planned_door_duration_s,
      actual_door_duration_s: metrics?.duration_s ?? null,
      initial_delta_t_c: initialDeltaT,
      notes: t.notes,
      d_t_c_s: metrics?.d_t_c_s ?? null,
      peak_amplitude_c: metrics?.peak_amplitude_c ?? null,
      baseline_c: metrics?.baseline_c ?? null,
      recovery_time_s: metrics?.recovery_time_s ?? null,
      anomaly: /\banomaly\b/i.test(t.notes ?? "") || /\banomal/i.test(t.notes ?? ""),
    });
  }
  return enriched;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const conditionCode = url.searchParams.get("condition_code");
  const sinceIso = url.searchParams.get("since");
  const untilIso = url.searchParams.get("until");
  const format = url.searchParams.get("format");
  const dataset = url.searchParams.get("dataset") ?? "trials";

  const trials = await trialData(sinceIso, untilIso, conditionCode);

  if (format === "csv" && dataset === "samples") {
    const sql = db();
    const rows = (await sql`
      select e.experiment_code, e.condition_code, e.trial_index,
        s.device_id, s.role, coalesce(s.captured_at, s.received_at) as ts,
        s.temperature_c::float8 as temperature_c, s.humidity_pct::float8 as humidity_pct,
        s.pressure_hpa::float8 as pressure_hpa, s.door_state
      from experiments e
      join sensor_readings s
        on coalesce(s.captured_at, s.received_at) >= e.started_at
       and coalesce(s.captured_at, s.received_at) <= coalesce(e.ended_at, now())
      where ${conditionCode ? sql`e.condition_code = ${conditionCode}` : sql`true`}
      order by e.trial_index asc, ts asc
    `) as unknown as Record<string, string | number | null>[];
    const header = "experiment_code,condition_code,trial_index,device_id,role,timestamp,temperature_c,humidity_pct,pressure_hpa,door_state";
    const body = rows.map((r) =>
      [r.experiment_code, r.condition_code, r.trial_index, r.device_id, r.role, r.ts, r.temperature_c, r.humidity_pct, r.pressure_hpa, r.door_state ?? ""].map(csvEscape).join(","),
    );
    return new Response([header, ...body].join("\n") + "\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="doorsign_${conditionCode ?? "all"}_samples.csv"`,
      },
    });
  }

  if (format === "csv") {
    const header = "experiment_code,condition_code,trial_index,started_at,ended_at,planned_door_duration_s,actual_door_duration_s,initial_delta_t_c,baseline_c,peak_amplitude_c,d_t_c_s,recovery_time_s,anomaly,notes";
    const body = trials.map((t) =>
      [
        t.experiment_code, t.condition_code, t.trial_index, t.started_at, t.ended_at,
        t.planned_door_duration_s, t.actual_door_duration_s, t.initial_delta_t_c,
        t.baseline_c, t.peak_amplitude_c, t.d_t_c_s, t.recovery_time_s, t.anomaly ? "true" : "false", t.notes ?? "",
      ].map(csvEscape).join(","),
    );
    return new Response([header, ...body].join("\n") + "\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="doorsign_${conditionCode ?? "all"}_trials.csv"`,
      },
    });
  }

  const byCondition = new Map<string, TrialRow[]>();
  for (const t of trials) {
    const list = byCondition.get(t.condition_code) ?? [];
    list.push(t);
    byCondition.set(t.condition_code, list);
  }

  return Response.json({
    ok: true,
    required_trials_per_condition: REQUIRED_TRIALS_PER_CONDITION,
    conditions: [...byCondition.entries()].map(([code, list]) => ({
      condition_code: code,
      trial_count: list.length,
      complete: list.length >= REQUIRED_TRIALS_PER_CONDITION,
      trials: list,
    })),
  });
}

export async function POST(request: Request) {
  const sql = db();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const b = body as {
    condition_code?: string;
    planned_door_duration_s?: number;
    notes?: string;
  };
  const condition = (b.condition_code ?? "").trim();
  if (!condition || condition.length > 64 || !/^[A-Za-z0-9._-]+$/.test(condition)) {
    return Response.json({ ok: false, error: "condition_code must match [A-Za-z0-9._-] (1-64)" }, { status: 400 });
  }
  if (b.planned_door_duration_s !== undefined && (!Number.isFinite(b.planned_door_duration_s) || b.planned_door_duration_s <= 0 || b.planned_door_duration_s > 3600)) {
    return Response.json({ ok: false, error: "planned_door_duration_s must be 0-3600 s" }, { status: 400 });
  }

  const existing = await sql`select coalesce(max(trial_index), 0) + 1 as next from experiments where condition_code = ${condition}`;
  const trialIndex = existing[0].next;
  const code = `${condition}-t${String(trialIndex).padStart(2, "0")}`;

  const inserted = await sql`
    insert into experiments (experiment_code, condition_code, trial_index, started_at, planned_door_duration_s, notes)
    values (${code}, ${condition}, ${trialIndex}, now(), ${b.planned_door_duration_s ?? null}, ${b.notes ?? null})
    returning id, experiment_code, condition_code, trial_index, started_at, planned_door_duration_s, notes
  `;
  return Response.json({ ok: true, trial: inserted[0] }, { status: 201 });
}

export async function PATCH(request: Request) {
  const sql = db();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const b = body as { id?: number | string; ended_at?: string; notes?: string };
  const idNum = Number(b.id);
  if (!b.id || !Number.isInteger(idNum)) {
    return Response.json({ ok: false, error: "id is required" }, { status: 400 });
  }

  const updated = await sql`
    update experiments set
      ended_at = coalesce(${b.ended_at ?? null}::timestamptz, now()),
      notes = coalesce(${b.notes ?? null}, notes)
    where id = ${idNum} and ended_at is null
    returning id, experiment_code, ended_at, notes
  `;
  if (updated.length === 0) {
    return Response.json({ ok: false, error: "trial not found or already ended" }, { status: 404 });
  }
  return Response.json({ ok: true, trial: updated[0] });
}
