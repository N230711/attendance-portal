import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { createSessionToken, getCookieName } from "@/lib/auth";
import type { UserRole } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    ensureSeeded();
    const { email, password } = (await req.json()) as { email?: string; password?: string };
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const db = getDb();
    const user = db
      .prepare(
        "SELECT id, name, email, password_hash, role, assigned_class_id, department FROM users WHERE LOWER(email) = LOWER(?)"
      )
      .get(email.trim()) as
      | {
          id: number;
          name: string;
          email: string;
          password_hash: string;
          role: UserRole;
          assigned_class_id: number | null;
          department: string | null;
        }
      | undefined;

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
    res.cookies.set(getCookieName(), token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}
