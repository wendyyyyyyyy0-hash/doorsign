import { db } from "@/lib/db";
import { extractDoorEvents } from "@/lib/events";
import { computeEventMetrics, DEFAULT_PHYSICS_PARAMS } from "@/lib/physics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sinceIso: string | null = url.searchParams.get("since");
  const untilIso: string | null = url.searchParams.get("until");
  let minutes: number | null = null;
  if (!sinceIso && !untilIso) {
    const requested = Number(url.searchParams.get("minutes") ?? "1440");
    minutes = Number.isFinite(requested) ? Math.min(10080, Math.max(1, Math.floor(requested))) : 1440;
  }

  const sql = db();
  const indoor = (await sql`
    select device_id, boot_id, seq,
      extract(epoch from coalesce(captured_at, received_at)) * 1000 as ts_ms,
      coalesce(captured_at, received_at) as ts,
      temperature_c::float8 as temperature_c,
      door_state
    from sensor_readings
    where role = 'INDOOR'
      and coalesce(captured_at, received_at) >= ${sinceIso ? sinceIso : sql`now() - (${minutes} * interval '1 minute')`}
      ${untilIso ? sql`and coalesce(captured_at, received_at) <= ${untilIso}` : sql``}
    order by ts asc
  `) as unknown as {
    device_id: string;
    boot_id: string;
    seq: number;
    ts_ms: number;
    ts: string;
    temperature_c: number;
    door_state: "OPEN" | "CLOSED" | null;
  }[];

  const events = extractDoorEvents(
    indoor.map((r) => ({
      device_id: r.device_id,
      boot_id: r.boot_id,
      seq: r.seq,
      ts: r.ts,
      door_state: (r.door_state ?? "CLOSED") as "OPEN" | "CLOSED",
    })),
  );

  const windowEndMs = indoor.length > 0 ? Math.max(...indoor.map((r) => r.ts_ms)) : Date.now();
  const timed = indoor.map((r) => ({ ts: r.ts_ms, temperature_c: r.temperature_c }));

  const metrics = events.map((e) =>
    computeEventMetrics(e, timed, windowEndMs, DEFAULT_PHYSICS_PARAMS),
  );

  return Response.json({
    ok: true,
    minutes,
    since: sinceIso,
    until: untilIso,
    params: DEFAULT_PHYSICS_PARAMS,
    event_count: events.length,
    metrics,
  });
}
