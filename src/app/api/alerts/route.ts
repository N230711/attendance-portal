import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getStudentSummaries, type StudentAttendanceSummary } from "@/lib/analytics";
import { getSettings, updateSettings } from "@/lib/settings";

function renderTemplate(
  template: string,
  student: StudentAttendanceSummary,
  recipientLabel: string,
  institutionName: string,
  threshold: number
): string {
  return template
    .replaceAll("{{institution_name}}", institutionName)
    .replaceAll("{{recipient_label}}", recipientLabel)
    .replaceAll("{{student_name}}", student.student_name)
    .replaceAll("{{roll_number}}", student.roll_number)
    .replaceAll("{{class_name}}", student.class_name)
    .replaceAll("{{percentage}}", String(student.percentage))
    .replaceAll("{{attended}}", String(student.present_count))
    .replaceAll("{{total}}", String(student.total_sessions))
    .replaceAll("{{threshold}}", String(threshold));
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const settings = getSettings();
  const classScope = user.role === "cr" && user.assigned_class_id ? user.assigned_class_id : undefined;
  const teacherScope = user.role === "teacher" ? user.id : undefined;

  // Strictly ONLY students below threshold (< 75% by default)
  const defaulters = getStudentSummaries({ classId: classScope, teacherId: teacherScope }).filter(
    (s) => s.total_sessions > 0 && s.percentage < settings.attendance_threshold
  );

  const notifWhere = classScope ? "WHERE (class_id IS NULL OR class_id = ?)" : "";
  const notifParams = classScope ? [classScope] : [];
  const notifications = db
    .prepare(`SELECT * FROM notifications ${notifWhere} ORDER BY id DESC LIMIT 20`)
    .all(...notifParams);

  const batches =
    user.role === "cr"
      ? []
      : db
          .prepare(
            `SELECT
              b.*,
              req.name as requested_by_name,
              app.name as approved_by_name
            FROM email_approval_batches b
            LEFT JOIN users req ON req.id = b.requested_by_id
            LEFT JOIN users app ON app.id = b.approved_by_id
            ORDER BY b.id DESC
            LIMIT 25`
          )
          .all();

  const emailLogs =
    user.role === "cr"
      ? []
      : db
          .prepare(
            `SELECT el.*, st.name as student_name, st.roll_number
             FROM email_logs el
             LEFT JOIN students st ON st.id = el.student_id
             ORDER BY el.id DESC
             LIMIT 40`
          )
          .all();

  return NextResponse.json({
    threshold: settings.attendance_threshold,
    institutionName: settings.institution_name,
    emailAlertsEnabled: settings.email_alerts_enabled,
    smtpConfigured: Boolean(settings.smtp_host && settings.smtp_user),
    emailTemplate: {
      subject: settings.email_template_subject,
      body: settings.email_template_body,
    },
    defaulters,
    batches,
    notifications,
    emailLogs,
  });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as {
    action?: "mark_read" | "save_template" | "request_approval" | "approve_and_send" | "reject_batch";
    notificationId?: number;
    subject?: string;
    body?: string;
    studentIds?: number[];
    includeParents?: boolean;
    batchId?: number;
  };

  const db = getDb();
  const settings = getSettings();

  if (body.action === "mark_read") {
    if (body.notificationId) {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ?").run(body.notificationId);
    } else {
      db.prepare("UPDATE notifications SET is_read = 1").run();
    }
    return NextResponse.json({ ok: true });
  }

  if (body.action === "save_template") {
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Only Admin can update the sample email template." }, { status: 403 });
    }
    if (!body.subject?.trim() || !body.body?.trim()) {
      return NextResponse.json({ error: "Subject and body template are required." }, { status: 400 });
    }
    updateSettings({
      email_template_subject: body.subject.trim(),
      email_template_body: body.body.trim(),
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "request_approval") {
    if (user.role === "cr") {
      return NextResponse.json({ error: "CR cannot request email dispatches." }, { status: 403 });
    }

    // Strictly allow ONLY students below threshold
    const allBelow = getStudentSummaries({
      teacherId: user.role === "teacher" ? user.id : undefined,
    }).filter((s) => s.total_sessions > 0 && s.percentage < settings.attendance_threshold);
    const eligible =
      body.studentIds && body.studentIds.length > 0
        ? allBelow.filter((s) => body.studentIds!.includes(s.student_id))
        : allBelow;

    if (eligible.length === 0) {
      return NextResponse.json(
        { error: `No selected students are below ${settings.attendance_threshold}%.` },
        { status: 400 }
      );
    }

    const subjTpl = body.subject?.trim() || settings.email_template_subject;
    const bodyTpl = body.body?.trim() || settings.email_template_body;

    const res = db
      .prepare(
        `INSERT INTO email_approval_batches
          (requested_by_id, status, student_ids_json, include_parents, subject_template, body_template, total_recipients)
         VALUES (?, 'pending', ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        JSON.stringify(eligible.map((s) => s.student_id)),
        body.includeParents !== false ? 1 : 0,
        subjTpl,
        bodyTpl,
        eligible.length
      );

    db.prepare(
      "INSERT INTO notifications (title, message, type, target_role) VALUES (?, ?, 'warning', 'admin')"
    ).run(
      "Email Batch Pending Admin Approval",
      `${user.name} queued low-attendance warning emails for ${eligible.length} student(s) below ${settings.attendance_threshold}%.`
    );

    return NextResponse.json({ ok: true, batchId: res.lastInsertRowid }, { status: 201 });
  }

  if (body.action === "reject_batch") {
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Only Admin can reject email batches." }, { status: 403 });
    }
    if (!body.batchId) return NextResponse.json({ error: "Missing batchId" }, { status: 400 });

    db.prepare(
      "UPDATE email_approval_batches SET status = 'rejected', approved_by_id = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'"
    ).run(user.id, body.batchId);

    return NextResponse.json({ ok: true });
  }

  if (body.action === "approve_and_send") {
    // STRICT ADMIN-ONLY GATE
    if (user.role !== "admin") {
      return NextResponse.json(
        { error: "Only Admin approval can send warning emails to students below threshold." },
        { status: 403 }
      );
    }

    let targetStudentIds: number[] = [];
    let includeParents = false;
    let subjTpl = body.subject?.trim() || settings.email_template_subject;
    let bodyTpl = body.body?.trim() || settings.email_template_body;
    let batchId = body.batchId;

    if (batchId) {
      const batch = db.prepare("SELECT * FROM email_approval_batches WHERE id = ?").get(batchId) as
        | {
            id: number;
            status: string;
            student_ids_json: string;
            include_parents: number;
            subject_template: string;
            body_template: string;
          }
        | undefined;
      if (!batch) return NextResponse.json({ error: "Approval batch not found." }, { status: 404 });
      if (batch.status !== "pending") {
        return NextResponse.json({ error: "This batch has already been reviewed." }, { status: 400 });
      }
      targetStudentIds = JSON.parse(batch.student_ids_json) as number[];
      includeParents = false;
      subjTpl = batch.subject_template;
      bodyTpl = batch.body_template;
    } else if (body.studentIds && body.studentIds.length > 0) {
      targetStudentIds = body.studentIds;
    }

    // Double-enforce: ONLY students strictly below threshold (< 75%) can receive emails!
    const allBelow = getStudentSummaries().filter(
      (s) => s.total_sessions > 0 && s.percentage < settings.attendance_threshold
    );
    const targets =
      targetStudentIds.length > 0
        ? allBelow.filter((s) => targetStudentIds.includes(s.student_id))
        : allBelow;

    if (targets.length === 0) {
      return NextResponse.json(
        { error: `No eligible students below ${settings.attendance_threshold}% found.` },
        { status: 400 }
      );
    }

    const smtpConfigured = Boolean(settings.smtp_host && settings.smtp_user && settings.smtp_pass);
    const transporter = smtpConfigured
      ? nodemailer.createTransport({
          host: settings.smtp_host,
          port: settings.smtp_port,
          secure: settings.smtp_secure,
          auth: {
            user: settings.smtp_user,
            pass: settings.smtp_pass,
          },
        })
      : null;

    const insertLog = db.prepare(
      `INSERT INTO email_logs (recipient_email, recipient_type, student_id, subject, body, status, error_message, sent_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    let sentCount = 0;
    let simulatedCount = 0;
    let failedCount = 0;

    for (const student of targets) {
      if (!student.email) continue;
      const recipients: Array<{ email: string; type: "student"; label: string }> = [
        { email: student.email, type: "student", label: student.student_name },
      ];

      for (const rec of recipients) {
        const renderedSubject = renderTemplate(
          subjTpl,
          student,
          rec.label,
          settings.institution_name,
          settings.attendance_threshold
        );
        const renderedBody = renderTemplate(
          bodyTpl,
          student,
          rec.label,
          settings.institution_name,
          settings.attendance_threshold
        );

        if (transporter) {
          try {
            await transporter.sendMail({
              from: settings.smtp_from || settings.smtp_user,
              to: rec.email,
              subject: renderedSubject,
              text: renderedBody,
            });
            insertLog.run(rec.email, rec.type, student.student_id, renderedSubject, renderedBody, "sent", null, user.id);
            sentCount++;
          } catch (err) {
            const msg = err instanceof Error ? err.message : "SMTP error";
            insertLog.run(rec.email, rec.type, student.student_id, renderedSubject, renderedBody, "failed", msg, user.id);
            failedCount++;
          }
        } else {
          insertLog.run(
            rec.email,
            rec.type,
            student.student_id,
            renderedSubject,
            renderedBody,
            "simulated",
            "SMTP not configured — approved & logged in preview mode",
            user.id
          );
          simulatedCount++;
        }
      }
    }

    if (batchId) {
      db.prepare(
        `UPDATE email_approval_batches
         SET status = 'approved', approved_by_id = ?, sent_count = ?, simulated_count = ?, failed_count = ?, reviewed_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).run(user.id, sentCount, simulatedCount, failedCount, batchId);
    } else {
      db.prepare(
        `INSERT INTO email_approval_batches
          (requested_by_id, approved_by_id, status, student_ids_json, include_parents, subject_template, body_template, total_recipients, sent_count, simulated_count, failed_count, reviewed_at)
         VALUES (?, ?, 'approved', ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
      ).run(
        user.id,
        user.id,
        JSON.stringify(targets.map((t) => t.student_id)),
        includeParents ? 1 : 0,
        subjTpl,
        bodyTpl,
        targets.length,
        sentCount,
        simulatedCount,
        failedCount
      );
    }

    return NextResponse.json({
      ok: true,
      sentCount,
      simulatedCount,
      failedCount,
      smtpConfigured,
    });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
