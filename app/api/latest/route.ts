import { db } from "@/lib/db";
import { classifyHealth, clockQuality, type NodeHealth } from "@/lib/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LatestRow = {
  device_id: string;
  role: "INDOOR" | "OUTDOOR";
  captured_at: string | null;
  received_at: string;
  temperature_c: number;
  humidity_pct: number;
  pressure_hpa: number;
  door_state: "OPEN" | "CLOSED" | null;
  rssi_dbm: number | null;
  firmware_version: string;
};

export async function GET() {
  const sql = db();
  const now = Date.now();

  const latestByDevice = (await sql`
    select device_id, role, captured_at, received_at,
      temperature_c::float8 as temperature_c,
      humidity_pct::float8 as humidity_pct,
      pressure_hpa::float8 as pressure_hpa,
      door_state, rssi_dbm, firmware_version
    from (
      select distinct on (device_id) *
      from sensor_readings
      order by device_id, coalesce(captured_at, received_at) desc
    ) latest
  `) as unknown as LatestRow[];

  const devices = await sql`
    select device_id, role, label from devices where expected order by role
  `;

  const health: NodeHealth[] = devices.map((d) => {
    const row: LatestRow | undefined = latestByDevice.find((r) => r.device_id === d.device_id);
    if (!row) {
      return {
        device_id: d.device_id,
        role: d.role,
        label: d.label,
        status: "UNSEEN",
        last_seen: null,
        seconds_since_seen: null,
        rssi_dbm: null,
        ntp_synced: null,
        clock_skew_s: null,
        clock_warning: null,
      };
    }
    const lastSeen = new Date(row.received_at);
    const secondsSinceSeen = Math.round(((now - lastSeen.getTime()) / 1000) * 10) / 10;
    const clock = clockQuality(row.captured_at, row.received_at);
    return {
      device_id: d.device_id,
      role: d.role,
      label: d.label,
      status: classifyHealth(secondsSinceSeen),
      last_seen: row.received_at,
      seconds_since_seen: secondsSinceSeen > 0 ? secondsSinceSeen : 0,
      rssi_dbm: row.rssi_dbm,
      ...clock,
    };
  });

  const indoor = (latestByDevice.find((r) => r.role === "INDOOR") as LatestRow) ?? null;
  const outdoor = (latestByDevice.find((r) => r.role === "OUTDOOR") as LatestRow) ?? null;
  const deltaT = indoor && outdoor ? Number(indoor.temperature_c) - Number(outdoor.temperature_c) : null;

  return Response.json({ ok: true, now: new Date(now).toISOString(), devices: health, indoor, outdoor, delta_t_c: deltaT });
}
