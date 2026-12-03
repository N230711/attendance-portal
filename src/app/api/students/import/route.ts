import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

interface ImportRow {
  roll_number: string;
  name: string;
  email?: string;
  class_roll_number?: number | null;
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
  const sql = `INSERT INTO students (roll_number, class_roll_number, name, email, class_id)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(roll_number, class_id) DO UPDATE SET
       name = excluded.name,
       class_roll_number = COALESCE(excluded.class_roll_number, students.class_roll_number),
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
      args: [
        roll,
        row.class_roll_number ? Number(row.class_roll_number) : null,
        name,
        row.email?.trim() || null,
        Number(class_id),
      ],
    });
  }

  if (statements.length > 0) {
    await db.batch(statements);
    // Auto-assign sequential roll numbers (1..N) if any students in class don't have one
    const missing = await db.get<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM students WHERE class_id = ? AND class_roll_number IS NULL",
      Number(class_id)
    );
    if ((missing?.cnt ?? 0) > 0) {
      const clsStudents = await db.all<{ id: number }>(
        "SELECT id FROM students WHERE class_id = ? ORDER BY roll_number ASC",
        Number(class_id)
      );
      await db.batch(
        clsStudents.map((st, idx) => ({
          sql: "UPDATE students SET class_roll_number = ? WHERE id = ?",
          args: [idx + 1, st.id],
        }))
      );
    }
  }

  return NextResponse.json({ imported: statements.length, skipped });
}
