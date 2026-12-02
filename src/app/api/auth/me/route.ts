import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    const settings = await getSettings();
    return NextResponse.json({
      user,
      settings: {
        attendance_threshold: settings.attendance_threshold,
        institution_name: settings.institution_name,
        cr_lock_after_submit: settings.cr_lock_after_submit,
      },
    });
  } catch (err) {
    console.error("Auth check error:", err);
    const message = err instanceof Error ? err.message : "Auth check failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
