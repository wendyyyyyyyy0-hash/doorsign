import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { ingestSchema } from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8192;

function authorized(request: Request) {
  const configured = process.env.DEVICE_INGEST_KEY;
  if (!configured || configured === "replace-me") return false;
  const provided = request.headers.get("x-device-key");
  if (!provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(configured).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json({ ok: false, error: "payload_too_large" }, { status: 413 });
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
  try {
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
      on conflict (device_id, boot_id, seq) do nothing
      returning id, received_at
    `;

    if (rows.length === 0) {
      const existing = await sql`
        select id, received_at from sensor_readings
        where device_id = ${p.device_id} and boot_id = ${p.boot_id} and seq = ${p.seq}
      `;
      return Response.json({ ok: true, duplicate: true, reading_id: existing[0].id, received_at: existing[0].received_at });
    }

    return Response.json({ ok: true, duplicate: false, reading_id: rows[0].id, received_at: rows[0].received_at });
  } catch {
    return Response.json({ ok: false, error: "storage_failed" }, { status: 500 });
  }
}
