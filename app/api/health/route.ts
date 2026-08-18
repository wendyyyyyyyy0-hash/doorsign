import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sql = db();
    const rows = await sql`select now() as now`;
    return Response.json({ ok: true, database: "ok", now: rows[0]?.now ?? null });
  } catch (error) {
    return Response.json(
      { ok: false, database: "error", error: error instanceof Error ? error.message : "unknown error" },
      { status: 503 },
    );
  }
}
