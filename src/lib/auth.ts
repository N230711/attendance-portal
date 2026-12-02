import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { getDb } from "./db";
import { ensureSeeded } from "./seed";
import type { SessionUser, UserRole } from "./types";

const COOKIE_NAME = "attendance_session";

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || "horizon-attendance-portal-local-dev-secret-key-2026";
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    assigned_class_id: user.assigned_class_id,
    department: user.department,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return {
      id: Number(payload.id),
      name: String(payload.name),
      email: String(payload.email),
      role: payload.role as UserRole,
      assigned_class_id: payload.assigned_class_id !== null && payload.assigned_class_id !== undefined
        ? Number(payload.assigned_class_id)
        : null,
      department: payload.department ? String(payload.department) : null,
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  ensureSeeded();
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const parsed = await verifySessionToken(token);
  if (!parsed) return null;

  // Fetch latest user row from DB in case assigned_class_id or role changed
  const db = getDb();
  const row = db
    .prepare("SELECT id, name, email, role, assigned_class_id, department FROM users WHERE id = ?")
    .get(parsed.id) as SessionUser | undefined;
  return row ?? null;
}

export function getCookieName(): string {
  return COOKIE_NAME;
}
