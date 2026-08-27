import { db } from "@/lib/db";
import { extractDoorEvents, pairReadings } from "@/lib/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROW_LIMIT = 25000;
const MAX_RETURN_ROWS = 4000;

type HistoryRow = {
  device_id: string;
  role: "INDOOR" | "OUTDOOR";
  boot_id: string;
  seq: number;
  ts: string;
  temperature_c: number;
  humidity_pct: number;
  pressure_hpa: number;
  door_state: "OPEN" | "CLOSED" | null;
};

/** Deterministic uniform decimation keeping first+last row.
 * Amplitude distortion is disclosed to the client via `decimated: true`. */
function decimate<T extends { ts: string | Date }>(rows: T[], max: number): { kept: T[]; decimated: boolean } {
  if (rows.length <= max) return { kept: rows, decimated: false };
  const kept: T[] = [];
  const step = (rows.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) {
    kept.push(rows[Math.round(i * step)]);
  }
  kept[kept.length - 1] = rows[rows.length - 1];
  return { kept, decimated: true };
}

function csvEscape(value: string | number | null): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const format = url.searchParams.get("format");

  const sinceIso: string | null = url.searchParams.get("since");
  const untilIso: string | null = url.searchParams.get("until");
  let minutes: number | null = null;

  if (!sinceIso && !untilIso) {
    const requested = Number(url.searchParams.get("minutes") ?? "60");
    minutes = Number.isFinite(requested) ? Math.min(1440, Math.max(1, Math.floor(requested))) : 60;
  }

  const sql = db();
  const rows = (await sql`
    select
      device_id, role, boot_id, seq,
      coalesce(captured_at, received_at) as ts,
      temperature_c::float8 as temperature_c,
      humidity_pct::float8 as humidity_pct,
      pressure_hpa::float8 as pressure_hpa,
      door_state
    from sensor_readings
    where coalesce(captured_at, received_at) >= ${sinceIso ? sinceIso : sql`now() - (${minutes} * interval '1 minute')`}
      ${untilIso ? sql`and coalesce(captured_at, received_at) <= ${untilIso}` : sql``}
    order by ts asc
    limit ${ROW_LIMIT + 1}
  `) as unknown as HistoryRow[];

  const truncated = rows.length > ROW_LIMIT;
  const limited = rows.slice(0, ROW_LIMIT);

  // Chart payload decimation: pairing/door events are computed on the FULL
  // fetched set first, then display rows are uniformly thinned so the JSON
  // payload stays small. CSV export always returns full-resolution rows.
  const indoorFull = limited.filter((r) => r.role === "INDOOR");
  const outdoorFull = limited.filter((r) => r.role === "OUTDOOR");
  const pairing = pairReadings(
    indoorFull.map((r) => ({ ...r, ts: r.ts })),
    outdoorFull.map((r) => ({ ...r, ts: r.ts })),
    10,
  );
  const delta = pairing.pairs.map((p) => ({
    ts: p.indoor.ts,
    delta_t_c: Math.round((Number(p.indoor.temperature_c) - Number(p.outdoor.temperature_c)) * 1000) / 1000,
    skew_s: p.skew_s,
  }));

  const doorReadings = indoorFull.map((r) => ({
    device_id: r.device_id,
    boot_id: r.boot_id,
    seq: r.seq,
    ts: r.ts,
    door_state: (r.door_state ?? "CLOSED") as "OPEN" | "CLOSED",
  }));
  const events = extractDoorEvents(doorReadings).map((e) => ({
    opened_at: e.opened_at,
    closed_at: e.closed_at,
    duration_s: e.duration_s,
    start_unknown: e.start_unknown,
    end_truncated: e.end_truncated,
  }));

  const indoorDec = decimate(indoorFull, MAX_RETURN_ROWS / 2);
  const outdoorDec = decimate(outdoorFull, MAX_RETURN_ROWS / 2);
  const deltaDec = decimate(delta, MAX_RETURN_ROWS / 2);
  const decimated = indoorDec.decimated || outdoorDec.decimated || deltaDec.decimated;

  if (format === "csv") {
    const header = "device_id,role,timestamp,temperature_c,humidity_pct,pressure_hpa,door_state";
    const lines = limited.map((r) =>
      [r.device_id, r.role, r.ts, r.temperature_c, r.humidity_pct, r.pressure_hpa, r.door_state ?? ""].map(csvEscape).join(","),
    );
    const body = [header, ...lines].join("\n") + "\n";
    return new Response(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="doorsign_history.csv"`,
        "X-Rows-Returned": String(limited.length),
        "X-Rows-Truncated": truncated ? "true" : "false",
      },
    });
  }

  return Response.json({
    ok: true,
    minutes,
    since: sinceIso,
    until: untilIso,
    sample_counts: {
      indoor: indoorFull.length,
      outdoor: outdoorFull.length,
      paired: pairing.pairs.length,
      indoor_unpaired: pairing.indoor_unmatched.length,
      outdoor_unpaired: pairing.outdoor_unmatched.length,
    },
    truncated,
    decimated,
    row_limit: ROW_LIMIT,
    display_row_limit: MAX_RETURN_ROWS,
    rows: [...indoorDec.kept, ...outdoorDec.kept].sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime()),
    delta_t: deltaDec.kept,
    door_events: events,
  });
}
