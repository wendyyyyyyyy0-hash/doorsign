import { db } from "@/lib/db";
import { ingestSchema } from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const configured = process.env.DEVICE_INGEST_KEY;
  if (!configured || configured === "replace-me") return false;
  return request.headers.get("x-device-key") === configured;
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const parsed = ingestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ ok: false, error: "validation_failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const p = parsed.data;
  const sql = db();
  const rows = await sql`
    insert into sensor_readings (
      device_id, role, boot_id, seq, captured_at,
      temperature_c, humidity_pct, pressure_hpa, door_state,
      rssi_dbm, firmware_version
    ) values (
      ${p.device_id}, ${p.role}, ${p.boot_id}, ${p.seq}, ${p.captured_at},
      ${p.temperature_c}, ${p.humidity_pct}, ${p.pressure_hpa}, ${p.door_state},
      ${p.rssi_dbm ?? null}, ${p.firmware_version}
    )
    on conflict (device_id, boot_id, seq) do update set
      received_at = sensor_readings.received_at
    returning id, received_at
  `;

  return Response.json({ ok: true, reading_id: rows[0].id, received_at: rows[0].received_at });
}
