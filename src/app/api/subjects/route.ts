import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const classIdParam = new URL(req.url).searchParams.get("classId");
  const db = getDb();

  const conditions: string[] = [];
  const params: Array<number> = [];

  if (user.role === "cr" && user.assigned_class_id) {
    conditions.push("sub.class_id = ?");
    params.push(user.assigned_class_id);
  } else if (classIdParam) {
    conditions.push("sub.class_id = ?");
    params.push(Number(classIdParam));
  }

  if (user.role === "teacher") {
    conditions.push("sub.teacher_id = ?");
    params.push(user.id);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const subjects = db
    .prepare(
      `SELECT
        sub.id, sub.code, sub.name, sub.class_id, sub.teacher_id, sub.faculty_name,
        c.name as class_name,
        COALESCE(u.name, sub.faculty_name) as teacher_name
      FROM subjects sub
      JOIN classes c ON c.id = sub.class_id
      LEFT JOIN users u ON u.id = sub.teacher_id
      ${where}
      ORDER BY c.name ASC, sub.id ASC`
    )
    .all(...params);

  return NextResponse.json({ subjects });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can manage subjects." }, { status: 403 });
  }

  const { code, name, class_id, teacher_id, faculty_name } = (await req.json()) as {
    code?: string;
    name?: string;
    class_id?: number;
    teacher_id?: number | null;
    faculty_name?: string | null;
  };

  if (!code?.trim() || !name?.trim() || !class_id) {
    return NextResponse.json({ error: "Code, name, and class are required." }, { status: 400 });
  }

  try {
    const db = getDb();
    const res = db
      .prepare("INSERT INTO subjects (code, name, class_id, teacher_id, faculty_name) VALUES (?, ?, ?, ?, ?)")
      .run(
        code.trim().toUpperCase(),
        name.trim(),
        Number(class_id),
        teacher_id ? Number(teacher_id) : null,
        faculty_name?.trim() || null
      );
    return NextResponse.json({ id: res.lastInsertRowid }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Subject code already exists for this class." }, { status: 409 });
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can update subjects." }, { status: 403 });
  }

  const { id, teacher_id, faculty_name } = (await req.json()) as {
    id?: number;
    teacher_id?: number | null;
    faculty_name?: string | null;
  };
  if (!id) return NextResponse.json({ error: "Missing subject id." }, { status: 400 });

  const db = getDb();
  if (faculty_name !== undefined) {
    db.prepare("UPDATE subjects SET teacher_id = ?, faculty_name = ? WHERE id = ?").run(
      teacher_id ? Number(teacher_id) : null,
      faculty_name?.trim() || null,
      id
    );
  } else {
    db.prepare("UPDATE subjects SET teacher_id = ? WHERE id = ?").run(teacher_id ? Number(teacher_id) : null, id);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can delete subjects." }, { status: 403 });
  }
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const db = getDb();
  db.prepare("DELETE FROM subjects WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
