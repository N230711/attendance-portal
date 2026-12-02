import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const classIdParam = new URL(req.url).searchParams.get("classId");
  const db = getDb();

  const conditions: string[] = [];
  const params: number[] = [];

  if (user.role === "cr" && user.assigned_class_id) {
    conditions.push("ts.class_id = ?");
    params.push(user.assigned_class_id);
  } else if (classIdParam) {
    conditions.push("ts.class_id = ?");
    params.push(Number(classIdParam));
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const slots = db
    .prepare(
      `SELECT
        ts.*,
        c.name as class_name,
        sub.code as subject_code,
        sub.name as subject_name,
        sub.faculty_name as faculty_name,
        sub.teacher_id as subject_teacher_id,
        COALESCE(ts.teacher_id, sub.teacher_id) as effective_teacher_id,
        COALESCE(u.name, sub.faculty_name) as teacher_name
      FROM timetable_slots ts
      JOIN classes c ON c.id = ts.class_id
      JOIN subjects sub ON sub.id = ts.subject_id
      LEFT JOIN users u ON u.id = COALESCE(ts.teacher_id, sub.teacher_id)
      ${where}
      ORDER BY ts.day_of_week ASC, ts.period_number ASC`
    )
    .all(...params);

  return NextResponse.json({ slots });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && user.role !== "teacher")) {
    return NextResponse.json({ error: "Only Admins or Faculty can modify the timetable." }, { status: 403 });
  }

  const { class_id, subject_id, teacher_id, day_of_week, period_number, end_period, start_time, end_time, room } =
    (await req.json()) as {
      class_id?: number;
      subject_id?: number;
      teacher_id?: number | null;
      day_of_week?: number;
      period_number?: number;
      end_period?: number | null;
      start_time?: string;
      end_time?: string;
      room?: string;
    };

  if (!class_id || !subject_id || !day_of_week || !period_number || !start_time || !end_time) {
    return NextResponse.json({ error: "All timetable slot fields are required." }, { status: 400 });
  }

  const db = getDb();

  // If Faculty: ensure they only schedule their own assigned subject and don't overwrite another teacher's slot
  if (user.role === "teacher") {
    const ownsSubject = db
      .prepare("SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?")
      .get(Number(subject_id), user.id);
    if (!ownsSubject) {
      return NextResponse.json(
        { error: "Faculty can only schedule or edit slots for their own assigned subjects." },
        { status: 403 }
      );
    }

    const existingSlot = db
      .prepare(
        `SELECT ts.id, sub.teacher_id as sub_teacher_id, ts.teacher_id as slot_teacher_id
         FROM timetable_slots ts
         JOIN subjects sub ON sub.id = ts.subject_id
         WHERE ts.class_id = ? AND ts.day_of_week = ? AND ts.period_number = ?`
      )
      .get(Number(class_id), Number(day_of_week), Number(period_number)) as
      | { id: number; sub_teacher_id: number | null; slot_teacher_id: number | null }
      | undefined;

    if (
      existingSlot &&
      existingSlot.sub_teacher_id !== user.id &&
      existingSlot.slot_teacher_id !== user.id
    ) {
      return NextResponse.json(
        { error: "This period is already assigned to another subject." },
        { status: 403 }
      );
    }
  }

  const effectiveTeacherId = user.role === "teacher" ? user.id : teacher_id ? Number(teacher_id) : null;

  const res = db
    .prepare(
      `INSERT INTO timetable_slots (class_id, subject_id, teacher_id, day_of_week, period_number, end_period, start_time, end_time, room)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(class_id, day_of_week, period_number) DO UPDATE SET
         subject_id = excluded.subject_id,
         teacher_id = excluded.teacher_id,
         end_period = excluded.end_period,
         start_time = excluded.start_time,
         end_time = excluded.end_time,
         room = excluded.room`
    )
    .run(
      Number(class_id),
      Number(subject_id),
      effectiveTeacherId,
      Number(day_of_week),
      Number(period_number),
      end_period ? Number(end_period) : Number(period_number),
      start_time,
      end_time,
      room?.trim() || null
    );

  return NextResponse.json({ id: res.lastInsertRowid }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "admin" && user.role !== "teacher")) {
    return NextResponse.json({ error: "Only Admins or Faculty can delete timetable slots." }, { status: 403 });
  }
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const db = getDb();
  if (user.role === "teacher") {
    const slot = db
      .prepare(
        `SELECT ts.teacher_id as slot_teacher_id, sub.teacher_id as sub_teacher_id
         FROM timetable_slots ts
         JOIN subjects sub ON sub.id = ts.subject_id
         WHERE ts.id = ?`
      )
      .get(id) as { slot_teacher_id: number | null; sub_teacher_id: number | null } | undefined;
    if (!slot || (slot.slot_teacher_id !== user.id && slot.sub_teacher_id !== user.id)) {
      return NextResponse.json(
        { error: "Faculty can only remove slots belonging to their own subjects." },
        { status: 403 }
      );
    }
  }

  db.prepare("DELETE FROM timetable_slots WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
