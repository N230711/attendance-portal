import { getDb } from "./db";
import { getSettings } from "./settings";

export interface StudentAttendanceSummary {
  student_id: number;
  roll_number: string;
  class_roll_number: number | null;
  student_name: string;
  email: string | null;
  class_id: number;
  class_name: string;
  total_sessions: number;
  present_count: number;
  absent_count: number;
  percentage: number;
  below_threshold: boolean;
}

export interface SubjectAttendanceBreakdown {
  subject_id: number;
  subject_code: string;
  subject_name: string;
  class_id: number;
  class_name: string;
  teacher_name: string | null;
  total_sessions: number;
  total_records: number;
  present_count: number;
  percentage: number;
}

export async function getStudentSummaries(options?: {
  classId?: number;
  subjectId?: number;
  teacherId?: number;
  fromDate?: string;
  toDate?: string;
}): Promise<StudentAttendanceSummary[]> {
  const db = await getDb();
  const { attendance_threshold } = await getSettings();

  const conditions: string[] = [];
  const joinFilters: string[] = [];
  const orderedParams: Array<string | number> = [];

  if (options?.subjectId) {
    joinFilters.push("s.subject_id = ?");
    orderedParams.push(options.subjectId);
  }
  if (options?.teacherId) {
    joinFilters.push("s.subject_id IN (SELECT id FROM subjects WHERE teacher_id = ?)");
    orderedParams.push(options.teacherId);
  }
  if (options?.fromDate) {
    joinFilters.push("s.date >= ?");
    orderedParams.push(options.fromDate);
  }
  if (options?.toDate) {
    joinFilters.push("s.date <= ?");
    orderedParams.push(options.toDate);
  }

  if (options?.classId) {
    conditions.push("st.class_id = ?");
    orderedParams.push(options.classId);
  }

  const joinClause = joinFilters.length > 0 ? `AND ${joinFilters.join(" AND ")}` : "";
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.all<{
    student_id: number;
    roll_number: string;
    class_roll_number: number | null;
    student_name: string;
    email: string | null;
    class_id: number;
    class_name: string;
    total_sessions: number;
    present_count: number;
    absent_count: number;
  }>(
    `SELECT
      st.id as student_id,
      st.roll_number,
      st.class_roll_number,
      st.name as student_name,
      st.email,
      st.class_id,
      c.name as class_name,
      COALESCE(SUM(CASE WHEN s.id IS NOT NULL THEN COALESCE(s.hours_count, 1) ELSE 0 END), 0) as total_sessions,
      COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND ar.status = 'present' THEN COALESCE(s.hours_count, 1) ELSE 0 END), 0) as present_count,
      COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND ar.status = 'absent' THEN COALESCE(s.hours_count, 1) ELSE 0 END), 0) as absent_count
    FROM students st
    JOIN classes c ON c.id = st.class_id
    LEFT JOIN attendance_records ar ON ar.student_id = st.id
    LEFT JOIN attendance_sessions s ON s.id = ar.session_id ${joinClause}
    ${whereClause}
    GROUP BY st.id
    ORDER BY c.name ASC, COALESCE(st.class_roll_number, 999999) ASC, st.roll_number ASC`,
    ...orderedParams
  );

  return rows.map((r) => {
    const total = Number(r.total_sessions);
    const present = Number(r.present_count);
    const absent = Number(r.absent_count);
    const pct = total > 0 ? Math.round((present / total) * 1000) / 10 : 100;
    return {
      ...r,
      total_sessions: total,
      present_count: present,
      absent_count: absent,
      percentage: pct,
      below_threshold: total > 0 && pct < attendance_threshold,
    };
  });
}

export async function getSubjectBreakdown(options?: {
  classId?: number;
  teacherId?: number;
  fromDate?: string;
  toDate?: string;
}): Promise<SubjectAttendanceBreakdown[]> {
  const db = await getDb();
  const whereConds: string[] = [];
  const joinConds: string[] = [];
  const subQueryConds: string[] = ["s2.subject_id = sub.id"];
  const params: Array<string | number> = [];
  const subQueryParams: Array<string | number> = [];

  if (options?.fromDate) {
    joinConds.push("s.date >= ?");
    params.push(options.fromDate);
    subQueryConds.push("s2.date >= ?");
    subQueryParams.push(options.fromDate);
  }
  if (options?.toDate) {
    joinConds.push("s.date <= ?");
    params.push(options.toDate);
    subQueryConds.push("s2.date <= ?");
    subQueryParams.push(options.toDate);
  }
  if (options?.classId) {
    whereConds.push("sub.class_id = ?");
  }
  if (options?.teacherId) {
    whereConds.push("sub.teacher_id = ?");
  }

  const orderedParams: Array<string | number> = [...subQueryParams, ...params];
  if (options?.classId) orderedParams.push(options.classId);
  if (options?.teacherId) orderedParams.push(options.teacherId);

  const joinExtra = joinConds.length > 0 ? `AND ${joinConds.join(" AND ")}` : "";
  const whereClause = whereConds.length > 0 ? `WHERE ${whereConds.join(" AND ")}` : "";

  const rows = await db.all<{
    subject_id: number;
    subject_code: string;
    subject_name: string;
    class_id: number;
    class_name: string;
    teacher_name: string | null;
    total_sessions: number;
    total_records: number;
    present_count: number;
  }>(
    `SELECT
      sub.id as subject_id,
      sub.code as subject_code,
      sub.name as subject_name,
      sub.class_id,
      c.name as class_name,
      COALESCE(u.name, sub.faculty_name) as teacher_name,
      (SELECT COALESCE(SUM(COALESCE(s2.hours_count, 1)), 0) FROM attendance_sessions s2 WHERE ${subQueryConds.join(" AND ")}) as total_sessions,
      COALESCE(SUM(CASE WHEN ar.id IS NOT NULL THEN COALESCE(s.hours_count, 1) ELSE 0 END), 0) as total_records,
      COALESCE(SUM(CASE WHEN ar.status = 'present' THEN COALESCE(s.hours_count, 1) ELSE 0 END), 0) as present_count
    FROM subjects sub
    JOIN classes c ON c.id = sub.class_id
    LEFT JOIN users u ON u.id = sub.teacher_id
    LEFT JOIN attendance_sessions s ON s.subject_id = sub.id ${joinExtra}
    LEFT JOIN attendance_records ar ON ar.session_id = s.id
    ${whereClause}
    GROUP BY sub.id
    ORDER BY c.name ASC, sub.id ASC`,
    ...orderedParams
  );

  return rows.map((r) => {
    const totalRecs = Number(r.total_records);
    const present = Number(r.present_count);
    return {
      ...r,
      total_sessions: Number(r.total_sessions),
      total_records: totalRecs,
      present_count: present,
      percentage: totalRecs > 0 ? Math.round((present / totalRecs) * 1000) / 10 : 0,
    };
  });
}
