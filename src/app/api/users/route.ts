import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { UserRole } from "@/lib/types";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const roleFilter = new URL(req.url).searchParams.get("role");
  const db = getDb();

  let query = `
    SELECT u.id, u.name, u.email, u.role, u.assigned_class_id, u.department, c.name as assigned_class_name
    FROM users u
    LEFT JOIN classes c ON c.id = u.assigned_class_id
  `;
  const params: string[] = [];
  if (roleFilter) {
    query += " WHERE u.role = ?";
    params.push(roleFilter);
  }
  query += " ORDER BY u.role ASC, u.name ASC";

  const users = db.prepare(query).all(...params);
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can manage users." }, { status: 403 });
  }

  const { name, email, password, role, assigned_class_id, department } = (await req.json()) as {
    name?: string;
    email?: string;
    password?: string;
    role?: UserRole;
    assigned_class_id?: number | null;
    department?: string;
  };

  if (!name?.trim() || !email?.trim() || !password || !role) {
    return NextResponse.json({ error: "Name, email, password, and role are required." }, { status: 400 });
  }

  try {
    const db = getDb();
    const hash = bcrypt.hashSync(password, 10);
    const res = db
      .prepare(
        "INSERT INTO users (name, email, password_hash, role, assigned_class_id, department) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(
        name.trim(),
        email.trim().toLowerCase(),
        hash,
        role,
        role === "cr" && assigned_class_id ? Number(assigned_class_id) : null,
        department?.trim() || null
      );
    return NextResponse.json({ id: res.lastInsertRowid }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can delete users." }, { status: 403 });
  }
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!id || id === user.id) {
    return NextResponse.json({ error: "Cannot delete this user." }, { status: 400 });
  }
  const db = getDb();
  db.prepare("DELETE FROM users WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
