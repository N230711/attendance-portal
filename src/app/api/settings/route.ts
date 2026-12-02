import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/settings";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const settings = await getSettings();
  if (user.role !== "admin") {
    return NextResponse.json({
      settings: {
        attendance_threshold: settings.attendance_threshold,
        institution_name: settings.institution_name,
        cr_lock_after_submit: settings.cr_lock_after_submit,
        email_alerts_enabled: settings.email_alerts_enabled,
      },
    });
  }

  return NextResponse.json({
    settings: {
      ...settings,
      smtp_pass: settings.smtp_pass ? "••••••••" : "",
    },
  });
}

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can update settings." }, { status: 403 });
  }

  const body = (await req.json()) as Record<string, string | number | boolean>;
  const updates: Record<string, string | number | boolean> = {};

  if (body.attendance_threshold !== undefined) {
    const val = Math.max(1, Math.min(100, Number(body.attendance_threshold)));
    updates.attendance_threshold = val;
  }
  if (typeof body.institution_name === "string" && body.institution_name.trim()) {
    updates.institution_name = body.institution_name.trim();
  }
  if (body.cr_lock_after_submit !== undefined) {
    updates.cr_lock_after_submit = Boolean(body.cr_lock_after_submit);
  }
  if (body.email_alerts_enabled !== undefined) {
    updates.email_alerts_enabled = Boolean(body.email_alerts_enabled);
  }
  if (typeof body.smtp_host === "string") updates.smtp_host = body.smtp_host.trim();
  if (body.smtp_port !== undefined) updates.smtp_port = Number(body.smtp_port) || 587;
  if (typeof body.smtp_user === "string") updates.smtp_user = body.smtp_user.trim();
  if (typeof body.smtp_pass === "string" && body.smtp_pass !== "••••••••") {
    updates.smtp_pass = body.smtp_pass;
  }
  if (typeof body.smtp_from === "string") updates.smtp_from = body.smtp_from.trim();
  if (body.smtp_secure !== undefined) updates.smtp_secure = Boolean(body.smtp_secure);

  await updateSettings(updates);
  return NextResponse.json({ ok: true });
}
