import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { createSessionToken, getCookieName } from "@/lib/auth";
import type { UserRole } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const { email, password } = (await req.json()) as { email?: string; password?: string };
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const db = await getDb();
    const user = await db.get<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      assigned_class_id: number | null;
      department: string | null;
    }>(
      "SELECT id, name, email, password_hash, role, assigned_class_id, department FROM users WHERE LOWER(email) = LOWER(?)",
      email.trim()
    );

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const sessionUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      assigned_class_id: user.assigned_class_id,
      department: user.department,
    };

    const token = await createSessionToken(sessionUser);
    const res = NextResponse.json({ user: sessionUser });
    // Session-only cookie (no maxAge) so closing the browser logs the user out automatically
    res.cookies.set(getCookieName(), token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
    return res;
  } catch (err) {
    console.error("Login error:", err);
    const message = err instanceof Error ? err.message : "Login failed.";
    return NextResponse.json({ error: `Login failed: ${message}` }, { status: 500 });
  }
}
