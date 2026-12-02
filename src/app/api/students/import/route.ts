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

  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO students (roll_number, name, email, class_id)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(roll_number, class_id) DO UPDATE SET
       name = excluded.name,
       email = COALESCE(excluded.email, students.email)`
  );

  let imported = 0;
  const skipped: string[] = [];

  db.exec("BEGIN TRANSACTION;");
  try {
    for (const row of rows) {
      const roll = row.roll_number?.trim().toUpperCase();
      const name = row.name?.trim();
      if (!roll || !name) {
        skipped.push(JSON.stringify(row));
        continue;
      }
      stmt.run(roll, name, row.email?.trim() || null, Number(class_id));
      imported++;
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    console.error("CSV import error:", err);
    return NextResponse.json({ error: "Failed to import students." }, { status: 500 });
  }

  return NextResponse.json({ imported, skipped: skipped.length });
}
