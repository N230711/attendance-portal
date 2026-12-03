import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const classIdParam = Number(searchParams.get("classId"));
  const subjectIdParam = Number(searchParams.get("subjectId"));
  const fromDate = searchParams.get("fromDate") || "";
  const toDate = searchParams.get("toDate") || "";

  if (!classIdParam || !subjectIdParam) {
    return NextResponse.json({ error: "classId and subjectId are required." }, { status: 400 });
  }

  if (user.role === "cr" && user.assigned_class_id !== classIdParam) {
    return NextResponse.json({ error: "CR can only access their assigned class." }, { status: 403 });
  }

  const db = await getDb();
  const subject = await db.get<{
    id: number;
    code: string;
    name: string;
    class_id: number;
    teacher_id: number | null;
    teacher_name: string | null;
  }>(
    `SELECT sub.id, sub.code, sub.name, sub.class_id, sub.teacher_id, COALESCE(u.name, sub.faculty_name) as teacher_name
     FROM subjects sub
     LEFT JOIN users u ON u.id = sub.teacher_id
     WHERE sub.id = ? AND sub.class_id = ?`,
    subjectIdParam,
    classIdParam
  );

  if (!subject) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  if (user.role === "teacher" && subject.teacher_id !== user.id) {
    return NextResponse.json({ error: "Faculty can only view register for their assigned subjects." }, { status: 403 });
  }

  const cls = await db.get<{ id: number; name: string }>("SELECT id, name FROM classes WHERE id = ?", classIdParam);
  const settings = await getSettings();

  const conds = ["class_id = ?", "subject_id = ?"];
  const params: Array<string | number> = [classIdParam, subjectIdParam];
  if (fromDate) {
    conds.push("date >= ?");
    params.push(fromDate);
  }
  if (toDate) {
    conds.push("date <= ?");
    params.push(toDate);
  }

  const sessions = await db.all<{
    id: number;
    date: string;
    period_number: number;
    end_period: number | null;
    hours_count: number;
    status: string;
  }>(
    `SELECT id, date, period_number, end_period, COALESCE(hours_count, 1) as hours_count, status
     FROM attendance_sessions
     WHERE ${conds.join(" AND ")}
     ORDER BY date ASC, period_number ASC`,
    ...params
  );

  const students = await db.all<{
    id: number;
    roll_number: string;
    class_roll_number: number | null;
    name: string;
  }>(
    "SELECT id, roll_number, class_roll_number, name FROM students WHERE class_id = ? ORDER BY COALESCE(class_roll_number, 999999) ASC, roll_number ASC",
    classIdParam
  );

  let records: Array<{ session_id: number; student_id: number; status: "present" | "absent" }> = [];
  if (sessions.length > 0) {
    const placeholders = sessions.map(() => "?").join(",");
    records = await db.all<{ session_id: number; student_id: number; status: "present" | "absent" }>(
      `SELECT session_id, student_id, status FROM attendance_records WHERE session_id IN (${placeholders})`,
      ...sessions.map((s) => s.id)
    );
  }

  const totalConductedHours = sessions.reduce((acc, s) => acc + Number(s.hours_count || 1), 0);

  return NextResponse.json({
    threshold: settings.attendance_threshold,
    institutionName: settings.institution_name,
    classInfo: cls,
    subject,
    totalConductedHours,
    sessions,
    students,
    records,
  });
}
