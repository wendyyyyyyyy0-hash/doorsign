import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("minutes") ?? "60");
  const minutes = Number.isFinite(requested) ? Math.min(1440, Math.max(1, Math.floor(requested))) : 60;
  const sql = db();
  const rows = await sql`
    select
      device_id, role,
      coalesce(captured_at, received_at) as ts,
      temperature_c::float8 as temperature_c,
      humidity_pct::float8 as humidity_pct,
      pressure_hpa::float8 as pressure_hpa,
      door_state
    from sensor_readings
    where coalesce(captured_at, received_at) >= now() - (${minutes} * interval '1 minute')
    order by ts asc
    limit 10000
  `;
  return Response.json({ ok: true, minutes, rows });
}
