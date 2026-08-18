import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const sql = db();
  const rows = await sql`
    select distinct on (role)
      id, device_id, role, captured_at, received_at,
      temperature_c::float8 as temperature_c,
      humidity_pct::float8 as humidity_pct,
      pressure_hpa::float8 as pressure_hpa,
      door_state, rssi_dbm, firmware_version
    from sensor_readings
    order by role, coalesce(captured_at, received_at) desc
  `;

  const indoor = rows.find((r) => r.role === "INDOOR") ?? null;
  const outdoor = rows.find((r) => r.role === "OUTDOOR") ?? null;
  const deltaT = indoor && outdoor ? Number(indoor.temperature_c) - Number(outdoor.temperature_c) : null;

  return Response.json({ ok: true, indoor, outdoor, delta_t_c: deltaT });
}
