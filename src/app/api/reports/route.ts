import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStudentSummaries, getSubjectBreakdown } from "@/lib/analytics";
import { getSettings } from "@/lib/settings";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const classIdParam = searchParams.get("classId");
  const subjectIdParam = searchParams.get("subjectId");
  const fromDate = searchParams.get("fromDate") || undefined;
  const toDate = searchParams.get("toDate") || undefined;

  const effectiveClassId =
    user.role === "cr" && user.assigned_class_id
      ? user.assigned_class_id
      : classIdParam
      ? Number(classIdParam)
      : undefined;

  const subjectId = subjectIdParam ? Number(subjectIdParam) : undefined;
  const teacherId = user.role === "teacher" ? user.id : undefined;

  if (user.role === "teacher" && subjectId) {
    const db = await getDb();
    const owns = await db.get("SELECT 1 FROM subjects WHERE id = ? AND teacher_id = ?", subjectId, user.id);
    if (!owns) {
      return NextResponse.json({ error: "Access restricted to your assigned subjects." }, { status: 403 });
    }
  }

  const settings = await getSettings();

  const studentReports = await getStudentSummaries({
    classId: effectiveClassId,
    subjectId,
    teacherId,
    fromDate,
    toDate,
  });

  const subjectReports = await getSubjectBreakdown({
    classId: effectiveClassId,
    teacherId,
    fromDate,
    toDate,
  });

  return NextResponse.json({
    threshold: settings.attendance_threshold,
    institutionName: settings.institution_name,
    studentReports,
    subjectReports,
  });
}
