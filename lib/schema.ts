import { z } from "zod";

export const ingestSchema = z.object({
  schema_version: z.literal(1),
  device_id: z.string().min(1).max(64).regex(/^[A-Za-z0-9._-]+$/),
  role: z.enum(["INDOOR", "OUTDOOR"]),
  boot_id: z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/),
  seq: z.number().int().nonnegative(),
  captured_at: z.iso.datetime().nullable(),
  temperature_c: z.number().finite().min(-50).max(100),
  humidity_pct: z.number().finite().min(0).max(100),
  pressure_hpa: z.number().finite().min(300).max(1200),
  door_state: z.enum(["OPEN", "CLOSED"]).nullable(),
  rssi_dbm: z.number().int().min(-127).max(0).nullable().optional(),
  firmware_version: z.string().min(1).max(32),
}).superRefine((value, ctx) => {
  if (value.role === "INDOOR" && value.door_state === null) {
    ctx.addIssue({ code: "custom", path: ["door_state"], message: "Indoor Node A must report door_state" });
  }
  if (value.role === "OUTDOOR" && value.door_state !== null) {
    ctx.addIssue({ code: "custom", path: ["door_state"], message: "Outdoor Node B must not report door_state" });
  }
});

export type IngestPayload = z.infer<typeof ingestSchema>;
