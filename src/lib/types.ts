export type UserRole = "admin" | "teacher" | "cr";

export type AttendanceStatus = "present" | "absent";

export type SessionStatus = "draft" | "submitted" | "approved";

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  assigned_class_id: number | null;
  department: string | null;
}

export interface ClassRow {
  id: number;
  name: string;
  department: string;
  semester: string;
  section: string;
  student_count?: number;
  subject_count?: number;
}

export interface SubjectRow {
  id: number;
  code: string;
  name: string;
  class_id: number;
  class_name?: string;
  teacher_id: number | null;
  teacher_name?: string | null;
  faculty_name?: string | null;
}

export interface StudentRow {
  id: number;
  roll_number: string;
  class_roll_number?: number | null;
  name: string;
  email: string | null;
  class_id: number;
  class_name?: string;
}

export interface TimetableSlotRow {
  id: number;
  class_id: number;
  class_name?: string;
  subject_id: number;
  subject_code?: string;
  subject_name?: string;
  teacher_id: number | null;
  teacher_name?: string | null;
  faculty_name?: string | null;
  subject_teacher_id?: number | null;
  effective_teacher_id?: number | null;
  day_of_week: number;
  period_number: number;
  end_period?: number;
  start_time: string;
  end_time: string;
  room: string | null;
}
