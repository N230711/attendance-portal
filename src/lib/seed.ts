import bcrypt from "bcryptjs";
import { getDb } from "./db";
import { DEFAULT_EMAIL_BODY, DEFAULT_EMAIL_SUBJECT } from "./settings";

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

async function runSeed(): Promise<void> {
  const db = await getDb();

  const existingUsers = await db.get<{ cnt: number }>("SELECT COUNT(*) as cnt FROM users");
  if ((existingUsers?.cnt ?? 0) > 0) {
    return;
  }

  // 1. Settings
  await db.batch([
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["attendance_threshold", "75"] },
    {
      sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
      args: ["institution_name", "RAJIV GANDHI UNIVERSITY OF KNOWLEDGE TECHNOLOGIES NUZVID"],
    },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["cr_lock_after_submit", "true"] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["email_alerts_enabled", "true"] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["email_template_subject", DEFAULT_EMAIL_SUBJECT] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["email_template_body", DEFAULT_EMAIL_BODY] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["smtp_host", ""] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["smtp_port", "587"] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["smtp_user", ""] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["smtp_pass", ""] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["smtp_from", "hemanth230711@gmail.com"] },
    { sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: ["smtp_secure", "false"] },
  ]);

  // 2. E2 CSE-04 Class
  const cse04 = (
    await db.run(
      "INSERT INTO classes (name, department, semester, section) VALUES (?, ?, ?, ?)",
      "E2 CSE-04",
      "Computer Science",
      "Sem 2 | A.Y. 2026-27",
      "CSE-04"
    )
  ).lastInsertRowid;

  // 3. Institution Accounts
  const adminHash = bcrypt.hashSync(process.env.SEED_ADMIN_PASSWORD || "change-me-admin", 10);
  const cr1Hash = bcrypt.hashSync(process.env.SEED_CR1_PASSWORD || "change-me-cr1", 10);
  const cr2Hash = bcrypt.hashSync(process.env.SEED_CR2_PASSWORD || "change-me-cr2", 10);

  await db.run(
    "INSERT INTO users (name, email, password_hash, role, assigned_class_id, department) VALUES (?, ?, ?, ?, ?, ?)",
    "HEMANTH KUMAR PARUSU",
    "hemanth230711@gmail.com",
    adminHash,
    "admin",
    null,
    "Administration"
  );

  await db.run(
    "INSERT INTO users (name, email, password_hash, role, assigned_class_id, department) VALUES (?, ?, ?, ?, ?, ?)",
    "HEMANTH KUMAR",
    "n230711@rguktn.ac.in",
    cr1Hash,
    "cr",
    cse04,
    "Computer Science"
  );

  await db.run(
    "INSERT INTO users (name, email, password_hash, role, assigned_class_id, department) VALUES (?, ?, ?, ?, ?, ?)",
    "TEJA SRI",
    "n230671@rguktn.ac.in",
    cr2Hash,
    "cr",
    cse04,
    "Computer Science"
  );

  // 4. E2 CSE-04 Subjects
  const insertSubject = async (code: string, name: string, faculty: string | null) =>
    (
      await db.run(
        "INSERT INTO subjects (code, name, class_id, teacher_id, faculty_name) VALUES (?, ?, ?, ?, ?)",
        code,
        name,
        cse04,
        null,
        faculty
      )
    ).lastInsertRowid;

  const wt = await insertSubject("WT", "Web Technologies", "Mrs. B. Sita Durga");
  const coa = await insertSubject("COA", "Computer Organization & Architecture", "Mrs. M. Jyothi");
  const dsp = await insertSubject("DSP", "Data Science with Python", "Mr. K. Lakshmi Kanth");
  const cd = await insertSubject("CD", "Compiler Design", "Mr. N. Rama Krishna");
  const ior = await insertSubject("IOR", "Industrial Organization & Research", null);
  const dspLab = await insertSubject("DSP LAB", "Data Science with Python Lab", "Mr. K. Lakshmi Kanth");
  const wtLab = await insertSubject("WT LAB", "Web Technologies Lab", "Mrs. B. Sita Durga");
  const coaLab = await insertSubject("COA LAB", "Computer Organization & Architecture Lab", "Mrs. M. Jyothi");

  // 5. E2 CSE-04 Timetable Slots (no fake attendance sessions seeded)
  const weekly: Array<[number, number, number, number, string, string]> = [
    [1, 1, 1, wt, "09:15", "10:15"],
    [1, 3, 3, cd, "11:15", "12:15"],
    [1, 4, 4, coa, "12:15", "13:15"],
    [1, 5, 7, dspLab, "14:15", "17:15"],
    [2, 1, 1, dsp, "09:15", "10:15"],
    [2, 2, 2, wt, "10:15", "11:15"],
    [3, 1, 1, wt, "09:15", "10:15"],
    [3, 2, 2, dsp, "10:15", "11:15"],
    [3, 3, 3, cd, "11:15", "12:15"],
    [3, 5, 7, wtLab, "14:15", "17:15"],
    [4, 1, 1, dsp, "09:15", "10:15"],
    [4, 2, 2, coa, "10:15", "11:15"],
    [4, 3, 3, ior, "11:15", "12:15"],
    [4, 4, 4, ior, "12:15", "13:15"],
    [5, 1, 1, ior, "09:15", "10:15"],
    [5, 3, 3, coa, "11:15", "12:15"],
    [5, 5, 7, coaLab, "14:15", "17:15"],
  ];

  await db.batch(
    weekly.map(([day, pStart, pEnd, subId, st, et]) => ({
      sql: `INSERT INTO timetable_slots (class_id, subject_id, teacher_id, day_of_week, period_number, end_period, start_time, end_time, room)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [cse04, subId, null, day, pStart, pEnd, st, et, null],
    }))
  );
}
