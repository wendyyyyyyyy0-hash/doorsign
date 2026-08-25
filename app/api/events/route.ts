import { db } from "@/lib/db";
import { extractDoorEvents, type DoorReading } from "@/lib/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("minutes") ?? "1440");
  const minutes = Number.isFinite(requested) ? Math.min(10080, Math.max(1, Math.floor(requested))) : 1440;

  const sql = db();
  const rows = (await sql`
    select device_id, boot_id, seq,
      coalesce(captured_at, received_at) as ts,
      door_state
    from sensor_readings
    where role = 'INDOOR'
      and door_state is not null
      and coalesce(captured_at, received_at) >= now() - (${minutes} * interval '1 minute')
    order by ts asc, seq asc
    limit 50000
  `) as unknown as (DoorReading & { ts: string })[];

  const events = extractDoorEvents(rows);
  const closed = events.filter((e) => e.closed_at !== null);
  const totalOpenS = closed.reduce((sum, e) => sum + (e.duration_s ?? 0), 0);

  return Response.json({
    ok: true,
    minutes,
    count: events.length,
    total_open_s: Math.round(totalOpenS * 100) / 100,
    events,
  });
}
