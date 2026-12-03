import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const classIdParam = new URL(req.url).searchParams.get("classId");
  const db = await getDb();

  const conditions: string[] = [];
  const params: number[] = [];

  if (user.role === "cr" && user.assigned_class_id) {
    conditions.push("st.class_id = ?");
    params.push(user.assigned_class_id);
  } else if (classIdParam) {
    conditions.push("st.class_id = ?");
    params.push(Number(classIdParam));
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const students = await db.all(
    `SELECT st.id, st.roll_number, st.class_roll_number, st.name, st.email, st.class_id, c.name as class_name
     FROM students st
     JOIN classes c ON c.id = st.class_id
     ${where}
     ORDER BY c.name ASC, COALESCE(st.class_roll_number, 999999) ASC, st.roll_number ASC`,
    ...params
  );

  return NextResponse.json({ students });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role === "cr") {
    return NextResponse.json({ error: "Only Admin or Faculty can add students." }, { status: 403 });
  }

  const { roll_number, class_roll_number, name, email, class_id } = (await req.json()) as {
    roll_number?: string;
    class_roll_number?: number | null;
    name?: string;
    email?: string;
    class_id?: number;
  };

  if (!roll_number?.trim() || !name?.trim() || !class_id) {
    return NextResponse.json({ error: "ID number, name, and class are required." }, { status: 400 });
  }

  try {
    const db = await getDb();
    let assignedRoll = class_roll_number ? Number(class_roll_number) : null;
    if (!assignedRoll) {
      const maxRow = await db.get<{ max_roll: number | null }>(
        "SELECT MAX(class_roll_number) as max_roll FROM students WHERE class_id = ?",
        Number(class_id)
      );
      assignedRoll = Number(maxRow?.max_roll ?? 0) + 1;
    }

    const res = await db.run(
      "INSERT INTO students (roll_number, class_roll_number, name, email, class_id) VALUES (?, ?, ?, ?, ?)",
      roll_number.trim().toUpperCase(),
      assignedRoll,
      name.trim(),
      email?.trim() || null,
      Number(class_id)
    );
    return NextResponse.json({ id: res.lastInsertRowid }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "ID number already exists in this class." }, { status: 409 });
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role === "cr") {
    return NextResponse.json({ error: "Only Admin or Faculty can assign roll numbers." }, { status: 403 });
  }

  const body = (await req.json()) as {
    action?: "auto_assign";
    class_id?: number;
    studentId?: number;
    class_roll_number?: number | null;
  };

  const db = await getDb();

  if (body.action === "auto_assign" && body.class_id) {
    const students = await db.all<{ id: number }>(
      "SELECT id FROM students WHERE class_id = ? ORDER BY roll_number ASC",
      Number(body.class_id)
    );
    if (students.length > 0) {
      await db.batch(
        students.map((st, idx) => ({
          sql: "UPDATE students SET class_roll_number = ? WHERE id = ?",
          args: [idx + 1, st.id],
        }))
      );
    }
    return NextResponse.json({ ok: true, count: students.length });
  }

  if (body.studentId) {
    await db.run(
      "UPDATE students SET class_roll_number = ? WHERE id = ?",
      body.class_roll_number ? Number(body.class_roll_number) : null,
      Number(body.studentId)
    );
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid update payload." }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can remove students." }, { status: 403 });
  }
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const db = await getDb();
  await db.run("DELETE FROM students WHERE id = ?", id);
  return NextResponse.json({ ok: true });
}
