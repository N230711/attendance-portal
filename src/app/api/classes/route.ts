import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const where = user.role === "cr" && user.assigned_class_id ? "WHERE c.id = ?" : "";
  const params = user.role === "cr" && user.assigned_class_id ? [user.assigned_class_id] : [];

  const classes = await db.all(
    `SELECT
      c.*,
      (SELECT COUNT(*) FROM students st WHERE st.class_id = c.id) as student_count,
      (SELECT COUNT(*) FROM subjects sub WHERE sub.class_id = c.id) as subject_count
    FROM classes c
    ${where}
    ORDER BY c.name ASC`,
    ...params
  );

  return NextResponse.json({ classes });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can create classes." }, { status: 403 });
  }

  const { name, department, semester, section } = (await req.json()) as {
    name?: string;
    department?: string;
    semester?: string;
    section?: string;
  };

  if (!name?.trim() || !department?.trim() || !semester?.trim() || !section?.trim()) {
    return NextResponse.json({ error: "All fields are required." }, { status: 400 });
  }

  try {
    const db = await getDb();
    const res = await db.run(
      "INSERT INTO classes (name, department, semester, section) VALUES (?, ?, ?, ?)",
      name.trim(),
      department.trim(),
      semester.trim(),
      section.trim()
    );
    return NextResponse.json({ id: res.lastInsertRowid }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Class already exists." }, { status: 409 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can delete classes." }, { status: 403 });
  }
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const db = await getDb();
  await db.run("DELETE FROM classes WHERE id = ?", id);
  return NextResponse.json({ ok: true });
}
