import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import type { AttendanceStatus, SessionStatus } from "@/lib/types";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode");
  const db = await getDb();

  if (mode === "sessions") {
    const conds: string[] = [];
    const params: number[] = [];
    if (user.role === "cr" && user.assigned_class_id) {
      conds.push("s.class_id = ?");
      params.push(user.assigned_class_id);
    }
    if (user.role === "teacher") {
      conds.push("sub.teacher_id = ?");
      params.push(user.id);
    }
    const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";

    const sessions = await db.all(
      `SELECT
        s.*,
        c.name as class_name,
        sub.code as subject_code,
        sub.name as subject_name,
        u.name as marked_by_name,
        u.role as marked_by_role,
        COUNT(ar.id) as total_students,
        COALESCE(SUM(CASE WHEN ar.status = 'present' THEN 1 ELSE 0 END), 0) as present_count,
        COALESCE(SUM(CASE WHEN ar.status = 'absent' THEN 1 ELSE 0 END), 0) as absent_count,
        GROUP_CONCAT(CASE WHEN ar.status = 'absent' THEN COALESCE(CAST(st.class_roll_number AS TEXT), st.roll_number) END) as absent_roll_numbers
      FROM attendance_sessions s
      JOIN classes c ON c.id = s.class_id
      JOIN subjects sub ON sub.id = s.subject_id
      LEFT JOIN users u ON u.id = s.marked_by_id
      LEFT JOIN attendance_records ar ON ar.session_id = s.id
      LEFT JOIN students st ON st.id = ar.student_id
      ${where}
      GROUP BY s.id
      ORDER BY s.date DESC, s.period_number ASC
      LIMIT 50`,
      ...params
    );

    return NextResponse.json({ sessions });
  }

  const classId = Number(searchParams.get("classId"));
  const subjectId = Number(searchParams.get("subjectId"));
  const date = searchParams.get("date");
  const periodNumber = Number(searchParams.get("period") || 1);

  if (!classId || !subjectId || !date) {
    return NextResponse.json({ error: "classId, subjectId, and date are required." }, { status: 400 });
  }

  if (user.role === "cr" && user.assigned_class_id !== classId) {
    return NextResponse.json({ error: "CR can only access their assigned class." }, { status: 403 });
  }

  if (user.role === "teacher") {
    const owns = await db.get("SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?", subjectId, user.id);
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only access their assigned subjects." }, { status: 403 });
    }
  }

  const settings = await getSettings();

  const session = await db.get<{
    id: number;
    status: SessionStatus;
    hours_count: number;
    end_period: number | null;
    marked_by_name: string | null;
    marked_by_role: string | null;
    notes: string | null;
    updated_at: string;
  }>(
    `SELECT s.*, u.name as marked_by_name, u.role as marked_by_role
     FROM attendance_sessions s
     LEFT JOIN users u ON u.id = s.marked_by_id
     WHERE s.date = ? AND s.class_id = ? AND s.subject_id = ? AND s.period_number = ?`,
    date,
    classId,
    subjectId,
    periodNumber
  );

  const students = await db.all<{
    id: number;
    roll_number: string;
    class_roll_number: number | null;
    name: string;
    email: string | null;
  }>(
    "SELECT id, roll_number, class_roll_number, name, email FROM students WHERE class_id = ? ORDER BY COALESCE(class_roll_number, 999999) ASC, roll_number ASC",
    classId
  );

  const recordMap = new Map<number, AttendanceStatus>();
  if (session) {
    const records = await db.all<{ student_id: number; status: AttendanceStatus }>(
      "SELECT student_id, status FROM attendance_records WHERE session_id = ?",
      session.id
    );
    for (const r of records) {
      recordMap.set(Number(r.student_id), r.status);
    }
  }

  const isLockedForCurrentUser =
    user.role === "cr" &&
    settings.cr_lock_after_submit &&
    session !== undefined &&
    (session.status === "submitted" || session.status === "approved");

  return NextResponse.json({
    session: session ?? null,
    isLockedForCurrentUser,
    crLockEnabled: settings.cr_lock_after_submit,
    roster: students.map((st) => ({
      student_id: Number(st.id),
      roll_number: st.roll_number,
      class_roll_number: st.class_roll_number ?? null,
      name: st.name,
      email: st.email,
      status: recordMap.get(Number(st.id)) ?? "present",
    })),
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as {
    classId?: number;
    subjectId?: number;
    date?: string;
    periodNumber?: number;
    hoursCount?: number;
    timetableSlotId?: number | null;
    notes?: string;
    submitStatus?: SessionStatus;
    records?: Array<{ student_id: number; status: AttendanceStatus }>;
  };

  const {
    classId,
    subjectId,
    date,
    periodNumber = 1,
    hoursCount = 1,
    timetableSlotId = null,
    notes = "",
    submitStatus,
    records,
  } = body;

  if (!classId || !subjectId || !date || !Array.isArray(records)) {
    return NextResponse.json({ error: "Missing required attendance payload." }, { status: 400 });
  }

  if (user.role === "cr" && user.assigned_class_id !== Number(classId)) {
    return NextResponse.json({ error: "CR can only mark attendance for their assigned class." }, { status: 403 });
  }

  for (const r of records) {
    if (r.status !== "present" && r.status !== "absent") {
      return NextResponse.json({ error: "Invalid attendance status. Only present or absent is allowed." }, { status: 400 });
    }
  }

  const safeHours = Math.max(1, Math.min(6, Number(hoursCount) || 1));
  const safePeriod = Number(periodNumber) || 1;
  const endPeriod = safePeriod + safeHours - 1;

  const db = await getDb();
  const settings = await getSettings();

  if (user.role === "teacher") {
    const owns = await db.get("SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?", Number(subjectId), user.id);
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only mark attendance for their assigned subjects." }, { status: 403 });
    }
  }

  const existing = await db.get<{ id: number; status: SessionStatus }>(
    "SELECT id, status FROM attendance_sessions WHERE date = ? AND class_id = ? AND subject_id = ? AND period_number = ?",
    date,
    Number(classId),
    Number(subjectId),
    safePeriod
  );

  if (
    user.role === "cr" &&
    settings.cr_lock_after_submit &&
    existing &&
    (existing.status === "submitted" || existing.status === "approved")
  ) {
    return NextResponse.json(
      { error: "This session was already submitted and locked. Only Faculty or Admin can edit or unlock it." },
      { status: 403 }
    );
  }

  let nextStatus: SessionStatus = "approved";
  if (user.role === "cr") {
    nextStatus = submitStatus === "draft" ? "draft" : "submitted";
  } else {
    nextStatus = submitStatus || "approved";
  }

  try {
    let sessionId: number;
    if (existing) {
      await db.run(
        `UPDATE attendance_sessions
         SET marked_by_id = ?, status = ?, notes = ?, hours_count = ?, end_period = ?, timetable_slot_id = COALESCE(?, timetable_slot_id), updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        user.id,
        nextStatus,
        notes,
        safeHours,
        endPeriod,
        timetableSlotId,
        existing.id
      );
      sessionId = existing.id;
    } else {
      const res = await db.run(
        `INSERT INTO attendance_sessions (date, class_id, subject_id, timetable_slot_id, period_number, end_period, hours_count, marked_by_id, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        date,
        Number(classId),
        Number(subjectId),
        timetableSlotId,
        safePeriod,
        endPeriod,
        safeHours,
        user.id,
        nextStatus,
        notes
      );
      sessionId = res.lastInsertRowid;
    }

    const statements: Array<{ sql: string; args: Array<string | number | null> }> = records.map((r) => ({
      sql: `INSERT INTO attendance_records (session_id, student_id, status)
            VALUES (?, ?, ?)
            ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status`,
      args: [sessionId, Number(r.student_id), r.status],
    }));

    if (user.role === "cr" && nextStatus === "submitted") {
      const cls = await db.get<{ name: string }>("SELECT name FROM classes WHERE id = ?", Number(classId));
      const sub = await db.get<{ code: string; name: string }>(
        "SELECT code, name FROM subjects WHERE id = ?",
        Number(subjectId)
      );
      const periodLabel = safeHours > 1 ? `P${safePeriod}–P${endPeriod} (${safeHours} hrs)` : `P${safePeriod}`;
      statements.push({
        sql: "INSERT INTO notifications (title, message, type, target_role, class_id) VALUES (?, ?, ?, ?, ?)",
        args: [
          "CR Submitted Attendance",
          `${user.name} submitted ${sub?.code ?? ""} ${sub?.name ?? ""} (${cls?.name ?? ""}) for ${date} ${periodLabel}.`,
          "info",
          "teacher",
          Number(classId),
        ],
      });
    }

    if (statements.length > 0) {
      await db.batch(statements);
    }

    const absentees = await db.all<{ student_id: number; roll_number: string; class_roll_number: number | null; name: string }>(
      `SELECT st.id as student_id, st.roll_number, st.class_roll_number, st.name
       FROM attendance_records ar
       JOIN students st ON st.id = ar.student_id
       WHERE ar.session_id = ? AND ar.status = 'absent'
       ORDER BY COALESCE(st.class_roll_number, 999999) ASC, st.roll_number ASC`,
      sessionId
    );

    return NextResponse.json({
      ok: true,
      sessionId,
      status: nextStatus,
      hoursCount: safeHours,
      endPeriod,
      absentees,
    });
  } catch (err) {
    console.error("Attendance save error:", err);
    return NextResponse.json({ error: "Failed to save attendance." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role === "cr") {
    return NextResponse.json({ error: "Only Faculty or Admin can change session lock status." }, { status: 403 });
  }

  const { sessionId, status } = (await req.json()) as { sessionId?: number; status?: SessionStatus };
  if (!sessionId || !status || !["draft", "submitted", "approved"].includes(status)) {
    return NextResponse.json({ error: "Valid sessionId and status are required." }, { status: 400 });
  }

  const db = await getDb();
  if (user.role === "teacher") {
    const owns = await db.get(
      `SELECT 1 FROM attendance_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       WHERE s.id = ? AND sub.teacher_id = ?`,
      Number(sessionId),
      user.id
    );
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only manage sessions for their assigned subjects." }, { status: 403 });
    }
  }
  await db.run(
    "UPDATE attendance_sessions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    status,
    Number(sessionId)
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role === "cr") {
    return NextResponse.json({ error: "Only Admin or Faculty can delete sessions." }, { status: 403 });
  }

  const sessionId = Number(new URL(req.url).searchParams.get("sessionId"));
  if (!sessionId) {
    return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
  }

  const db = await getDb();
  if (user.role === "teacher") {
    const owns = await db.get(
      `SELECT 1 FROM attendance_sessions s
       JOIN subjects sub ON sub.id = s.subject_id
       WHERE s.id = ? AND sub.teacher_id = ?`,
      sessionId,
      user.id
    );
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only delete sessions for their assigned subjects." }, { status: 403 });
    }
  }

  await db.run("DELETE FROM attendance_sessions WHERE id = ?", sessionId);
  return NextResponse.json({ ok: true });
}
