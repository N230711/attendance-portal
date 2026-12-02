import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

interface ImportRow {
  roll_number: string;
  name: string;
  email?: string;
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role === "cr") {
    return NextResponse.json({ error: "Only Admin or Faculty can import students." }, { status: 403 });
  }

  const { class_id, rows } = (await req.json()) as {
    class_id?: number;
    rows?: ImportRow[];
  };

  if (!class_id || !Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "Class ID and at least one student row are required." }, { status: 400 });
  }

  const db = await getDb();
  const sql = `INSERT INTO students (roll_number, name, email, class_id)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(roll_number, class_id) DO UPDATE SET
       name = excluded.name,
       email = COALESCE(excluded.email, students.email)`;

  const statements: Array<{ sql: string; args: Array<string | number | null> }> = [];
  let skipped = 0;

  for (const row of rows) {
    const roll = row.roll_number?.trim().toUpperCase();
    const name = row.name?.trim();
    if (!roll || !name) {
      skipped++;
      continue;
    }
    statements.push({
      sql,
      args: [roll, name, row.email?.trim() || null, Number(class_id)],
    });
  }

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return NextResponse.json({ imported: statements.length, skipped });
}
