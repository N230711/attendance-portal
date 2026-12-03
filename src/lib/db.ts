import fs from "node:fs";
import path from "node:path";
import { createClient as createLocalClient, type Client, type InValue } from "@libsql/client";
import { createClient as createHttpClient } from "@libsql/client/http";

export interface DbRunResult {
  lastInsertRowid: number;
  rowsAffected: number;
}

export interface DbClient {
  get<T = Record<string, unknown>>(sql: string, ...args: InValue[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...args: InValue[]): Promise<T[]>;
  run(sql: string, ...args: InValue[]): Promise<DbRunResult>;
  batch(statements: Array<{ sql: string; args?: InValue[] }>): Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __libsqlClient?: Client;
  __schemaReadyPromise?: Promise<void>;
};

function getClient(): Client {
  if (!globalForDb.__libsqlClient) {
    const rawTursoUrl = process.env.TURSO_DATABASE_URL?.trim();
    if (rawTursoUrl) {
      // Pure HTTP client works reliably in Vercel Serverless Functions
      const httpUrl = rawTursoUrl.replace(/^libsql:\/\//i, "https://");
      globalForDb.__libsqlClient = createHttpClient({
        url: httpUrl,
        authToken: process.env.TURSO_AUTH_TOKEN?.trim(),
      });
    } else {
      if (process.env.VERCEL) {
        throw new Error(
          "TURSO_DATABASE_URL is missing in Vercel Environment Variables. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel Settings and redeploy."
        );
      }
      const dataDir = path.join(process.cwd(), "data");
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      const dbFile = path.join(dataDir, "attendance.db").replace(/\\/g, "/");
      globalForDb.__libsqlClient = createLocalClient({
        url: `file:${dbFile}`,
      });
    }
  }
  return globalForDb.__libsqlClient;
}

const SCHEMA_TABLES = [
  `CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    department TEXT NOT NULL,
    semester TEXT NOT NULL,
    section TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(name, semester, section)
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'teacher', 'cr')),
    assigned_class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
    department TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    faculty_name TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(code, class_id)
  )`,
  `CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    roll_number TEXT NOT NULL,
    class_roll_number INTEGER,
    name TEXT NOT NULL,
    email TEXT,
    parent_email TEXT,
    phone TEXT,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(roll_number, class_id)
  )`,
  `CREATE TABLE IF NOT EXISTS timetable_slots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 1 AND 6),
    period_number INTEGER NOT NULL CHECK(period_number BETWEEN 1 AND 10),
    end_period INTEGER,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    room TEXT,
    UNIQUE(class_id, day_of_week, period_number)
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    timetable_slot_id INTEGER REFERENCES timetable_slots(id) ON DELETE SET NULL,
    period_number INTEGER NOT NULL DEFAULT 1,
    end_period INTEGER,
    hours_count INTEGER NOT NULL DEFAULT 1,
    marked_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'approved')),
    notes TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(date, class_id, subject_id, period_number)
  )`,
  `CREATE TABLE IF NOT EXISTS attendance_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(status IN ('present', 'absent')),
    UNIQUE(session_id, student_id)
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient_email TEXT NOT NULL,
    recipient_type TEXT NOT NULL,
    student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL,
    error_message TEXT,
    sent_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS email_approval_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    requested_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    approved_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    student_ids_json TEXT NOT NULL,
    include_parents INTEGER NOT NULL DEFAULT 1,
    subject_template TEXT NOT NULL,
    body_template TEXT NOT NULL,
    total_recipients INTEGER NOT NULL DEFAULT 0,
    sent_count INTEGER NOT NULL DEFAULT 0,
    simulated_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    target_role TEXT,
    class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];

async function initSchema(client: Client) {
  await client.batch(
    SCHEMA_TABLES.map((sql) => ({ sql, args: [] })),
    "write"
  );

  try {
    await client.execute("ALTER TABLE subjects ADD COLUMN faculty_name TEXT;");
  } catch {
    // column already exists
  }
  try {
    await client.execute("ALTER TABLE timetable_slots ADD COLUMN end_period INTEGER;");
  } catch {
    // column already exists
  }
  try {
    await client.execute("ALTER TABLE attendance_sessions ADD COLUMN end_period INTEGER;");
  } catch {
    // column already exists
  }
  try {
    await client.execute("ALTER TABLE attendance_sessions ADD COLUMN hours_count INTEGER NOT NULL DEFAULT 1;");
  } catch {
    // column already exists
  }
  try {
    await client.execute("ALTER TABLE students ADD COLUMN class_roll_number INTEGER;");
  } catch {
    // column already exists
  }

  // Auto-assign sequential roll numbers (1..N) for any students missing class_roll_number
  const missing = await client.execute(
    "SELECT id, class_id FROM students WHERE class_roll_number IS NULL ORDER BY class_id ASC, roll_number ASC"
  );
  if (missing.rows.length > 0) {
    const classIds = Array.from(new Set(missing.rows.map((r) => Number(r.class_id))));
    for (const cid of classIds) {
      const clsStudents = await client.execute({
        sql: "SELECT id FROM students WHERE class_id = ? ORDER BY roll_number ASC",
        args: [cid],
      });
      if (clsStudents.rows.length > 0) {
        await client.batch(
          clsStudents.rows.map((row, idx) => ({
            sql: "UPDATE students SET class_roll_number = ? WHERE id = ?",
            args: [idx + 1, Number(row.id)],
          })),
          "write"
        );
      }
    }
  }
}

export async function getDb(): Promise<DbClient> {
  const client = getClient();
  if (!globalForDb.__schemaReadyPromise) {
    globalForDb.__schemaReadyPromise = initSchema(client).catch((err) => {
      globalForDb.__schemaReadyPromise = undefined;
      throw err;
    });
  }
  await globalForDb.__schemaReadyPromise;

  return {
    async get<T = Record<string, unknown>>(sql: string, ...args: InValue[]): Promise<T | undefined> {
      const res = await client.execute({ sql, args });
      if (res.rows.length === 0) return undefined;
      return { ...res.rows[0] } as unknown as T;
    },
    async all<T = Record<string, unknown>>(sql: string, ...args: InValue[]): Promise<T[]> {
      const res = await client.execute({ sql, args });
      return res.rows.map((r) => ({ ...r })) as unknown as T[];
    },
    async run(sql: string, ...args: InValue[]): Promise<DbRunResult> {
      const res = await client.execute({ sql, args });
      return {
        lastInsertRowid: Number(res.lastInsertRowid ?? 0),
        rowsAffected: res.rowsAffected ?? 0,
      };
    },
    async batch(statements: Array<{ sql: string; args?: InValue[] }>): Promise<void> {
      await client.batch(
        statements.map((s) => ({ sql: s.sql, args: s.args ?? [] })),
        "write"
      );
    },
  };
}
