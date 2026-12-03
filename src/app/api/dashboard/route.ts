import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStudentSummaries, getSubjectBreakdown } from "@/lib/analytics";
import { getSettings } from "@/lib/settings";

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const settings = await getSettings();
  const classScope = user.role === "cr" && user.assigned_class_id ? user.assigned_class_id : undefined;
  const teacherScope = user.role === "teacher" ? user.id : undefined;

  const studentSummaries = await getStudentSummaries({ classId: classScope, teacherId: teacherScope });
  const subjectBreakdown = await getSubjectBreakdown({ classId: classScope, teacherId: teacherScope });

  const totalStudents = studentSummaries.length;
  const defaulters = studentSummaries.filter((s) => s.below_threshold);

  const totalRecords = studentSummaries.reduce((acc, s) => acc + s.total_sessions, 0);
  const totalPresent = studentSummaries.reduce((acc, s) => acc + s.present_count, 0);
  const overallPercentage = totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 1000) / 10 : 0;

  const today = new Date();
  const todayStr = formatDate(today);
  const jsDay = today.getDay();
  const dayOfWeek = jsDay === 0 ? 1 : jsDay;

  let todaySlotsQuery = `
    SELECT
      ts.id,
      ts.class_id,
      c.name as class_name,
      ts.subject_id,
      sub.code as subject_code,
      sub.name as subject_name,
      COALESCE(ts.teacher_id, sub.teacher_id) as effective_teacher_id,
      COALESCE(u.name, sub.faculty_name) as teacher_name,
      ts.day_of_week,
      ts.period_number,
      ts.end_period,
      ts.start_time,
      ts.end_time,
      ts.room,
      s.id as session_id,
      s.status as session_status
    FROM timetable_slots ts
    JOIN classes c ON c.id = ts.class_id
    JOIN subjects sub ON sub.id = ts.subject_id
    LEFT JOIN users u ON u.id = COALESCE(ts.teacher_id, sub.teacher_id)
    LEFT JOIN attendance_sessions s
      ON s.date = ? AND s.class_id = ts.class_id AND s.subject_id = ts.subject_id AND s.period_number = ts.period_number
    WHERE ts.day_of_week = ?
  `;
  const slotParams: Array<string | number> = [todayStr, dayOfWeek];
  if (classScope) {
    todaySlotsQuery += " AND ts.class_id = ?";
    slotParams.push(classScope);
  }
  if (teacherScope) {
    todaySlotsQuery += " AND COALESCE(ts.teacher_id, sub.teacher_id) = ?";
    slotParams.push(teacherScope);
  }
  todaySlotsQuery += " ORDER BY ts.start_time ASC, c.name ASC";

  const todayTimetable = await db.all(todaySlotsQuery, ...slotParams);

  const trendConds: string[] = [];
  const trendParams: number[] = [];
  if (classScope) {
    trendConds.push("s.class_id = ?");
    trendParams.push(classScope);
  }
  if (teacherScope) {
    trendConds.push("s.subject_id IN (SELECT id FROM subjects WHERE teacher_id = ?)");
    trendParams.push(teacherScope);
  }
  const trendWhere = trendConds.length > 0 ? `WHERE ${trendConds.join(" AND ")}` : "";
  const trendRows = await db.all<{ date: string; total: number; present: number }>(
    `SELECT
      s.date,
      COALESCE(SUM(COALESCE(s.hours_count, 1)), 0) as total,
      COALESCE(SUM(CASE WHEN ar.status = 'present' THEN COALESCE(s.hours_count, 1) ELSE 0 END), 0) as present
    FROM attendance_sessions s
    JOIN attendance_records ar ON ar.session_id = s.id
    ${trendWhere}
    GROUP BY s.date
    ORDER BY s.date DESC
    LIMIT 10`,
    ...trendParams
  );

  const trend = trendRows
    .reverse()
    .map((r) => {
      const total = Number(r.total);
      const present = Number(r.present);
      return {
        date: r.date,
        percentage: total > 0 ? Math.round((present / total) * 1000) / 10 : 0,
        present,
        total,
      };
    });

  const pendingConds = ["status = 'submitted'"];
  const pendingParams: number[] = [];
  if (classScope) {
    pendingConds.push("class_id = ?");
    pendingParams.push(classScope);
  }
  if (teacherScope) {
    pendingConds.push("subject_id IN (SELECT id FROM subjects WHERE teacher_id = ?)");
    pendingParams.push(teacherScope);
  }
  const pendingCountRow = await db.get<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM attendance_sessions WHERE ${pendingConds.join(" AND ")}`,
    ...pendingParams
  );

  return NextResponse.json({
    todayDate: todayStr,
    isSundayFallback: jsDay === 0,
    dayOfWeek,
    threshold: settings.attendance_threshold,
    stats: {
      totalStudents,
      overallPercentage,
      defaultersCount: defaulters.length,
      pendingReviewsCount: Number(pendingCountRow?.cnt ?? 0),
      totalSubjects: subjectBreakdown.length,
    },
    todayTimetable,
    trend,
    subjectBreakdown,
    topDefaulters: defaulters.slice(0, 6),
  });
}
