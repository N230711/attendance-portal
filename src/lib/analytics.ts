import { getDb } from "./db";
import { getSettings } from "./settings";

export interface StudentAttendanceSummary {
  student_id: number;
  roll_number: string;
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

export function getStudentSummaries(options?: {
  classId?: number;
  subjectId?: number;
  teacherId?: number;
  fromDate?: string;
  toDate?: string;
}): StudentAttendanceSummary[] {
  const db = getDb();
  const { attendance_threshold } = getSettings();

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

  const rows = db
    .prepare(
      `SELECT
        st.id as student_id,
        st.roll_number,
        st.name as student_name,
        st.email,
        st.class_id,
        c.name as class_name,
        COUNT(s.id) as total_sessions,
        COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND ar.status = 'present' THEN 1 ELSE 0 END), 0) as present_count,
        COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND ar.status = 'absent' THEN 1 ELSE 0 END), 0) as absent_count
      FROM students st
      JOIN classes c ON c.id = st.class_id
      LEFT JOIN attendance_records ar ON ar.student_id = st.id
      LEFT JOIN attendance_sessions s ON s.id = ar.session_id ${joinClause}
      ${whereClause}
      GROUP BY st.id
      ORDER BY c.name ASC, st.roll_number ASC`
    )
    .all(...orderedParams) as Array<{
    student_id: number;
    roll_number: string;
    student_name: string;
    email: string | null;
    class_id: number;
    class_name: string;
    total_sessions: number;
    present_count: number;
    absent_count: number;
  }>;

  return rows.map((r) => {
    const pct = r.total_sessions > 0 ? Math.round((r.present_count / r.total_sessions) * 1000) / 10 : 100;
    return {
      ...r,
      percentage: pct,
      below_threshold: r.total_sessions > 0 && pct < attendance_threshold,
    };
  });
}

export function getSubjectBreakdown(options?: {
  classId?: number;
  teacherId?: number;
  fromDate?: string;
  toDate?: string;
}): SubjectAttendanceBreakdown[] {
  const db = getDb();
  const whereConds: string[] = [];
  const joinConds: string[] = [];
  const params: Array<string | number> = [];

  if (options?.fromDate) {
    joinConds.push("s.date >= ?");
    params.push(options.fromDate);
  }
  if (options?.toDate) {
    joinConds.push("s.date <= ?");
    params.push(options.toDate);
  }
  if (options?.classId) {
    whereConds.push("sub.class_id = ?");
    params.push(options.classId);
  }
  if (options?.teacherId) {
    whereConds.push("sub.teacher_id = ?");
    params.push(options.teacherId);
  }

  const joinExtra = joinConds.length > 0 ? `AND ${joinConds.join(" AND ")}` : "";
  const whereClause = whereConds.length > 0 ? `WHERE ${whereConds.join(" AND ")}` : "";

  const rows = db
    .prepare(
      `SELECT
        sub.id as subject_id,
        sub.code as subject_code,
        sub.name as subject_name,
        sub.class_id,
        c.name as class_name,
        COALESCE(u.name, sub.faculty_name) as teacher_name,
        COUNT(DISTINCT s.id) as total_sessions,
        COUNT(ar.id) as total_records,
        COALESCE(SUM(CASE WHEN ar.status = 'present' THEN 1 ELSE 0 END), 0) as present_count
      FROM subjects sub
      JOIN classes c ON c.id = sub.class_id
      LEFT JOIN users u ON u.id = sub.teacher_id
      LEFT JOIN attendance_sessions s ON s.subject_id = sub.id ${joinExtra}
      LEFT JOIN attendance_records ar ON ar.session_id = s.id
      ${whereClause}
      GROUP BY sub.id
      ORDER BY c.name ASC, sub.code ASC`
    )
    .all(...params) as Array<{
    subject_id: number;
    subject_code: string;
    subject_name: string;
    class_id: number;
    class_name: string;
    teacher_name: string | null;
    total_sessions: number;
    total_records: number;
    present_count: number;
  }>;

  return rows.map((r) => ({
    ...r,
    percentage: r.total_records > 0 ? Math.round((r.present_count / r.total_records) * 1000) / 10 : 0,
  }));
}
