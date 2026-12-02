import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const hasTursoUrl = Boolean(process.env.TURSO_DATABASE_URL?.trim());
  const hasTursoToken = Boolean(process.env.TURSO_AUTH_TOKEN?.trim());
  const isVercel = Boolean(process.env.VERCEL);

  try {
    const db = await getDb();
    const row = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM users");
    return NextResponse.json({
      ok: true,
      isVercel,
      hasTursoUrl,
      hasTursoToken,
      userCount: Number(row?.cnt ?? 0),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown database error";
    return NextResponse.json(
      {
        ok: false,
        isVercel,
        hasTursoUrl,
        hasTursoToken,
        error: message,
      },
      { status: 500 }
    );
  }
}
