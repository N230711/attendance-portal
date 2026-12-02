import bcrypt from "bcryptjs";
import { getDb } from "./db";
import { DEFAULT_EMAIL_BODY, DEFAULT_EMAIL_SUBJECT } from "./settings";

let seeded = false;

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function ensureSeeded() {
  if (seeded) return;
  const db = getDb();

  const existingUsers = db.prepare("SELECT COUNT(*) as cnt FROM users").get() as { cnt: number };
  if (existingUsers.cnt > 0) {
    seeded = true;
    return;
  }

  db.exec("BEGIN TRANSACTION;");
  try {
    // 1. Settings
    const insertSetting = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)");
    insertSetting.run("attendance_threshold", "75");
    insertSetting.run("institution_name", "RAJIV GANDHI UNIVERSITY OF KNOWLEDGE TECHNOLOGIES NUZVID");
    insertSetting.run("cr_lock_after_submit", "true");
    insertSetting.run("email_alerts_enabled", "true");
    insertSetting.run("email_template_subject", DEFAULT_EMAIL_SUBJECT);
    insertSetting.run("email_template_body", DEFAULT_EMAIL_BODY);
    insertSetting.run("smtp_host", "");
    insertSetting.run("smtp_port", "587");
    insertSetting.run("smtp_user", "");
    insertSetting.run("smtp_pass", "");
    insertSetting.run("smtp_from", "hemanth230711@gmail.com");
    insertSetting.run("smtp_secure", "false");

    // 2. E2 CSE-04 Class
    const insertClass = db.prepare(
      "INSERT INTO classes (name, department, semester, section) VALUES (?, ?, ?, ?)"
    );
    const cse04 = insertClass.run("E2 CSE-04", "Computer Science", "Sem 2 | A.Y. 2026-27", "CSE-04").lastInsertRowid as number;

    // 3. Institution Accounts (Admin & CRs; Faculty optional)
    const insertUser = db.prepare(
      "INSERT INTO users (name, email, password_hash, role, assigned_class_id, department) VALUES (?, ?, ?, ?, ?, ?)"
    );
    const adminHash = bcrypt.hashSync(process.env.SEED_ADMIN_PASSWORD || "change-me-admin", 10);
    const cr1Hash = bcrypt.hashSync(process.env.SEED_CR1_PASSWORD || "change-me-cr1", 10);
    const cr2Hash = bcrypt.hashSync(process.env.SEED_CR2_PASSWORD || "change-me-cr2", 10);

    const adminId = insertUser.run("HEMANTH KUMAR PARUSU", "hemanth230711@gmail.com", adminHash, "admin", null, "Administration").lastInsertRowid as number;
    insertUser.run("HEMANTH KUMAR", "n230711@rguktn.ac.in", cr1Hash, "cr", cse04, "Computer Science");
    insertUser.run("TEJA SRI", "n230671@rguktn.ac.in", cr2Hash, "cr", cse04, "Computer Science");

    // 4. E2 CSE-04 Subjects
    const insertSubject = db.prepare(
      "INSERT INTO subjects (code, name, class_id, teacher_id, faculty_name) VALUES (?, ?, ?, ?, ?)"
    );
    const wt = insertSubject.run("WT", "Web Technologies", cse04, null, "Mrs. B. Sita Durga").lastInsertRowid as number;
    const coa = insertSubject.run("COA", "Computer Organization & Architecture", cse04, null, "Mrs. M. Jyothi").lastInsertRowid as number;
    const dsp = insertSubject.run("DSP", "Data Science with Python", cse04, null, "Mr. K. Lakshmi Kanth").lastInsertRowid as number;
    const cd = insertSubject.run("CD", "Compiler Design", cse04, null, "Mr. N. Rama Krishna").lastInsertRowid as number;
    const ior = insertSubject.run("IOR", "Industrial Organization & Research", cse04, null, null).lastInsertRowid as number;
    const dspLab = insertSubject.run("DSP LAB", "Data Science with Python Lab", cse04, null, "Mr. K. Lakshmi Kanth").lastInsertRowid as number;
    const wtLab = insertSubject.run("WT LAB", "Web Technologies Lab", cse04, null, "Mrs. B. Sita Durga").lastInsertRowid as number;
    const coaLab = insertSubject.run("COA LAB", "Computer Organization & Architecture Lab", cse04, null, "Mrs. M. Jyothi").lastInsertRowid as number;

    // 5. Starter Students (Roll No, Name, Student Email only)
    const insertStudent = db.prepare(
      "INSERT INTO students (roll_number, name, email, class_id) VALUES (?, ?, ?, ?)"
    );

    const starterStudents = [
      ["N230701", "Aarav Patel", "n230701@rguktn.ac.in"],
      ["N230702", "Diya Verma", "n230702@rguktn.ac.in"],
      ["N230703", "Rohan Kulkarni", "n230703@rguktn.ac.in"],
      ["N230704", "Meera Nair", "n230704@rguktn.ac.in"],
      ["N230705", "Kabir Singh", "n230705@rguktn.ac.in"],
      ["N230706", "Ishita Gupta", "n230706@rguktn.ac.in"],
    ];

    const studentIds: number[] = [];
    for (const s of starterStudents) {
      const id = insertStudent.run(s[0], s[1], s[2], cse04).lastInsertRowid as number;
      studentIds.push(id);
    }

    // 6. E2 CSE-04 Timetable Slots (Mon=1 .. Fri=5, P1..P7)
    const insertSlot = db.prepare(
      `INSERT INTO timetable_slots (class_id, subject_id, teacher_id, day_of_week, period_number, end_period, start_time, end_time, room)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const slotMap: Record<number, { slotId: number; subjectId: number; period: number }[]> = {};
    const weekly: Array<[number, number, number, number, string, string]> = [
      // Monday
      [1, 1, 1, wt, "09:15", "10:15"],
      [1, 3, 3, cd, "11:15", "12:15"],
      [1, 4, 4, coa, "12:15", "13:15"],
      [1, 5, 7, dspLab, "14:15", "17:15"],
      // Tuesday
      [2, 1, 1, dsp, "09:15", "10:15"],
      [2, 2, 2, wt, "10:15", "11:15"],
      // Wednesday
      [3, 1, 1, wt, "09:15", "10:15"],
      [3, 2, 2, dsp, "10:15", "11:15"],
      [3, 3, 3, cd, "11:15", "12:15"],
      [3, 5, 7, wtLab, "14:15", "17:15"],
      // Thursday
      [4, 1, 1, dsp, "09:15", "10:15"],
      [4, 2, 2, coa, "10:15", "11:15"],
      [4, 3, 3, ior, "11:15", "12:15"],
      [4, 4, 4, ior, "12:15", "13:15"],
      // Friday
      [5, 1, 1, ior, "09:15", "10:15"],
      [5, 3, 3, coa, "11:15", "12:15"],
      [5, 5, 7, coaLab, "14:15", "17:15"],
    ];

    for (const [day, pStart, pEnd, subId, st, et] of weekly) {
      const slotId = insertSlot.run(cse04, subId, null, day, pStart, pEnd, st, et, null).lastInsertRowid as number;
      if (!slotMap[day]) slotMap[day] = [];
      slotMap[day].push({ slotId, subjectId: subId, period: pStart });
    }

    // 7. Sample 5-day attendance history
    const insertSession = db.prepare(
      `INSERT INTO attendance_sessions (date, class_id, subject_id, timetable_slot_id, period_number, marked_by_id, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertRecord = db.prepare(
      "INSERT INTO attendance_records (session_id, student_id, status) VALUES (?, ?, ?)"
    );

    const today = new Date();
    const lowIndices = new Set([2, 4]);

    for (let offset = 5; offset >= 1; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const jsDay = d.getDay();
      if (jsDay === 0 || jsDay === 6) continue;
      const dateStr = formatDate(d);

      const daySlots = slotMap[jsDay] || [];
      for (let sIdx = 0; sIdx < daySlots.length; sIdx++) {
        const slot = daySlots[sIdx];
        const sessionId = insertSession.run(
          dateStr,
          cse04,
          slot.subjectId,
          slot.slotId,
          slot.period,
          adminId,
          "approved",
          ""
        ).lastInsertRowid as number;

        for (let i = 0; i < studentIds.length; i++) {
          const isLow = lowIndices.has(i);
          const present = isLow ? (offset + i + sIdx) % 2 === 0 : (offset + i) % 7 !== 0;
          insertRecord.run(sessionId, studentIds[i], present ? "present" : "absent");
        }
      }
    }

    db.exec("COMMIT;");
    seeded = true;
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}
