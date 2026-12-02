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
  const db = getDb();

  // List recent sessions (for review / audit)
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

    const sessions = db
      .prepare(
        `SELECT
          s.*,
          c.name as class_name,
          sub.code as subject_code,
          sub.name as subject_name,
          u.name as marked_by_name,
          u.role as marked_by_role,
          COUNT(ar.id) as total_students,
          COALESCE(SUM(CASE WHEN ar.status = 'present' THEN 1 ELSE 0 END), 0) as present_count,
          COALESCE(SUM(CASE WHEN ar.status = 'absent' THEN 1 ELSE 0 END), 0) as absent_count
        FROM attendance_sessions s
        JOIN classes c ON c.id = s.class_id
        JOIN subjects sub ON sub.id = s.subject_id
        LEFT JOIN users u ON u.id = s.marked_by_id
        LEFT JOIN attendance_records ar ON ar.session_id = s.id
        ${where}
        GROUP BY s.id
        ORDER BY s.date DESC, s.period_number ASC
        LIMIT 50`
      )
      .all(...params);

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
    const owns = db.prepare("SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?").get(subjectId, user.id);
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only access their assigned subjects." }, { status: 403 });
    }
  }

  const settings = getSettings();

  const session = db
    .prepare(
      `SELECT s.*, u.name as marked_by_name, u.role as marked_by_role
       FROM attendance_sessions s
       LEFT JOIN users u ON u.id = s.marked_by_id
       WHERE s.date = ? AND s.class_id = ? AND s.subject_id = ? AND s.period_number = ?`
    )
    .get(date, classId, subjectId, periodNumber) as
    | {
        id: number;
        status: SessionStatus;
        marked_by_name: string | null;
        marked_by_role: string | null;
        notes: string | null;
        updated_at: string;
      }
    | undefined;

  const students = db
    .prepare("SELECT id, roll_number, name, email FROM students WHERE class_id = ? ORDER BY roll_number ASC")
    .all(classId) as Array<{
    id: number;
    roll_number: string;
    name: string;
    email: string | null;
  }>;

  const recordMap = new Map<number, AttendanceStatus>();
  if (session) {
    const records = db
      .prepare("SELECT student_id, status FROM attendance_records WHERE session_id = ?")
      .all(session.id) as Array<{ student_id: number; status: AttendanceStatus }>;
    for (const r of records) {
      recordMap.set(r.student_id, r.status);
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
      student_id: st.id,
      roll_number: st.roll_number,
      name: st.name,
      email: st.email,
      status: recordMap.get(st.id) ?? "present",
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
    timetableSlotId?: number | null;
    notes?: string;
    submitStatus?: SessionStatus;
    records?: Array<{ student_id: number; status: AttendanceStatus }>;
  };

  const { classId, subjectId, date, periodNumber = 1, timetableSlotId = null, notes = "", submitStatus, records } = body;

  if (!classId || !subjectId || !date || !Array.isArray(records)) {
    return NextResponse.json({ error: "Missing required attendance payload." }, { status: 400 });
  }

  if (user.role === "cr" && user.assigned_class_id !== Number(classId)) {
    return NextResponse.json({ error: "CR can only mark attendance for their assigned class." }, { status: 403 });
  }

  // Validate statuses strictly: only 'present' or 'absent'
  for (const r of records) {
    if (r.status !== "present" && r.status !== "absent") {
      return NextResponse.json({ error: "Invalid attendance status. Only present or absent is allowed." }, { status: 400 });
    }
  }

  const db = getDb();
  const settings = getSettings();

  if (user.role === "teacher") {
    const owns = db
      .prepare("SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?")
      .get(Number(subjectId), user.id);
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only mark attendance for their assigned subjects." }, { status: 403 });
    }
  }

  const existing = db
    .prepare(
      "SELECT id, status FROM attendance_sessions WHERE date = ? AND class_id = ? AND subject_id = ? AND period_number = ?"
    )
    .get(date, Number(classId), Number(subjectId), Number(periodNumber)) as
    | { id: number; status: SessionStatus }
    | undefined;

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

  // Determine resulting status based on role
  let nextStatus: SessionStatus = "approved";
  if (user.role === "cr") {
    nextStatus = submitStatus === "draft" ? "draft" : "submitted";
  } else {
    nextStatus = submitStatus || "approved";
  }

  db.exec("BEGIN TRANSACTION;");
  try {
    let sessionId: number;
    if (existing) {
      db.prepare(
        `UPDATE attendance_sessions
         SET marked_by_id = ?, status = ?, notes = ?, timetable_slot_id = COALESCE(?, timetable_slot_id), updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).run(user.id, nextStatus, notes, timetableSlotId, existing.id);
      sessionId = existing.id;
    } else {
      const res = db
        .prepare(
          `INSERT INTO attendance_sessions (date, class_id, subject_id, timetable_slot_id, period_number, marked_by_id, status, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(date, Number(classId), Number(subjectId), timetableSlotId, Number(periodNumber), user.id, nextStatus, notes);
      sessionId = res.lastInsertRowid as number;
    }

    const upsertRec = db.prepare(
      `INSERT INTO attendance_records (session_id, student_id, status)
       VALUES (?, ?, ?)
       ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status`
    );

    for (const r of records) {
      upsertRec.run(sessionId, Number(r.student_id), r.status);
    }

    if (user.role === "cr" && nextStatus === "submitted") {
      const cls = db.prepare("SELECT name FROM classes WHERE id = ?").get(Number(classId)) as { name: string } | undefined;
      const sub = db.prepare("SELECT code, name FROM subjects WHERE id = ?").get(Number(subjectId)) as
        | { code: string; name: string }
        | undefined;
      db.prepare(
        "INSERT INTO notifications (title, message, type, target_role, class_id) VALUES (?, ?, ?, ?, ?)"
      ).run(
        "CR Submitted Attendance",
        `${user.name} submitted ${sub?.code ?? ""} ${sub?.name ?? ""} (${cls?.name ?? ""}) for ${date} Period ${periodNumber}.`,
        "info",
        "teacher",
        Number(classId)
      );
    }

    db.exec("COMMIT;");
    return NextResponse.json({ ok: true, sessionId, status: nextStatus });
  } catch (err) {
    db.exec("ROLLBACK;");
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

  const db = getDb();
  if (user.role === "teacher") {
    const owns = db
      .prepare(
        `SELECT 1 FROM attendance_sessions s
         JOIN subjects sub ON sub.id = s.subject_id
         WHERE s.id = ? AND sub.teacher_id = ?`
      )
      .get(Number(sessionId), user.id);
    if (!owns) {
      return NextResponse.json({ error: "Faculty can only manage sessions for their assigned subjects." }, { status: 403 });
    }
  }
  db.prepare("UPDATE attendance_sessions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
    status,
    Number(sessionId)
  );
  return NextResponse.json({ ok: true });
}
