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
    `SELECT st.id, st.roll_number, st.name, st.email, st.class_id, c.name as class_name
     FROM students st
     JOIN classes c ON c.id = st.class_id
     ${where}
     ORDER BY c.name ASC, st.roll_number ASC`,
    ...params
  );

  return NextResponse.json({ students });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role === "cr") {
    return NextResponse.json({ error: "Only Admin or Faculty can add students." }, { status: 403 });
  }

  const { roll_number, name, email, class_id } = (await req.json()) as {
    roll_number?: string;
    name?: string;
    email?: string;
    class_id?: number;
  };

  if (!roll_number?.trim() || !name?.trim() || !class_id) {
    return NextResponse.json({ error: "Roll number, name, and class are required." }, { status: 400 });
  }

  try {
    const db = await getDb();
    const res = await db.run(
      "INSERT INTO students (roll_number, name, email, class_id) VALUES (?, ?, ?, ?)",
      roll_number.trim().toUpperCase(),
      name.trim(),
      email?.trim() || null,
      Number(class_id)
    );
    return NextResponse.json({ id: res.lastInsertRowid }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Roll number already exists in this class." }, { status: 409 });
  }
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
