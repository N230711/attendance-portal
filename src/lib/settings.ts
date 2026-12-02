import { getDb } from "./db";

export const DEFAULT_EMAIL_SUBJECT =
  "[{{institution_name}}] Attendance Warning: {{student_name}} ({{percentage}}%)";

export const DEFAULT_EMAIL_BODY = `Dear {{recipient_label}},

This is an official attendance notice from {{institution_name}}.

Student Name: {{student_name}}
Roll Number: {{roll_number}}
Class: {{class_name}}
Current Attendance: {{percentage}}% ({{attended}} / {{total}} classes)
Required Minimum: {{threshold}}%

Your current attendance is below the mandatory {{threshold}}% threshold. Please attend upcoming classes regularly to avoid academic shortage.

Regards,
Attendance Office
{{institution_name}}`;

export interface AppSettings {
  attendance_threshold: number;
  institution_name: string;
  cr_lock_after_submit: boolean;
  email_alerts_enabled: boolean;
  email_template_subject: string;
  email_template_body: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  smtp_from: string;
  smtp_secure: boolean;
}

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    attendance_threshold: Number(map.get("attendance_threshold") ?? 75),
    institution_name: map.get("institution_name") ?? "RAJIV GANDHI UNIVERSITY OF KNOWLEDGE TECHNOLOGIES NUZVID",
    cr_lock_after_submit: (map.get("cr_lock_after_submit") ?? "true") === "true",
    email_alerts_enabled: (map.get("email_alerts_enabled") ?? "true") === "true",
    email_template_subject: map.get("email_template_subject") ?? DEFAULT_EMAIL_SUBJECT,
    email_template_body: map.get("email_template_body") ?? DEFAULT_EMAIL_BODY,
    smtp_host: map.get("smtp_host") ?? "",
    smtp_port: Number(map.get("smtp_port") ?? 587),
    smtp_user: map.get("smtp_user") ?? "",
    smtp_pass: map.get("smtp_pass") ?? "",
    smtp_from: map.get("smtp_from") ?? "attendance@college.edu",
    smtp_secure: (map.get("smtp_secure") ?? "false") === "true",
  };
}

export function updateSettings(updates: Partial<Record<keyof AppSettings, string | number | boolean>>) {
  const db = getDb();
  const stmt = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)");
  db.exec("BEGIN TRANSACTION;");
  try {
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) {
        stmt.run(k, String(v));
      }
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}
