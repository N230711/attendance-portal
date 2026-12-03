"use client";

import { useEffect, useState } from "react";
import { Users, BookOpen, School, UserPlus, Upload, Trash2, Download } from "lucide-react";
import AppShell from "@/components/AppShell";
import type { ClassRow, SessionUser, StudentRow, SubjectRow, UserRole } from "@/lib/types";

interface UserAccount {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  assigned_class_id: number | null;
  assigned_class_name: string | null;
  department: string | null;
}

function parseCsvText(raw: string) {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const first = lines[0].toLowerCase();
  const startIdx = first.includes("roll") || first.includes("id") || first.includes("name") ? 1 : 0;

  return lines.slice(startIdx).map((line) => {
    const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    return {
      roll_number: cols[0] || "",
      name: cols[1] || "",
      email: cols[2] || "",
    };
  });
}

function ManageContent({ user }: { user: SessionUser }) {
  const [tab, setTab] = useState<"students" | "subjects" | "classes" | "users">("students");
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [filterClassId, setFilterClassId] = useState<number>(0);
  const [feedback, setFeedback] = useState("");

  // Student single add
  const [stClassRoll, setStClassRoll] = useState("");
  const [stRoll, setStRoll] = useState("");
  const [stName, setStName] = useState("");
  const [stEmail, setStEmail] = useState("");

  // Bulk CSV import
  const [csvText, setCsvText] = useState("");
  const [importClassId, setImportClassId] = useState<number>(0);

  // Subject add
  const [subCode, setSubCode] = useState("");
  const [subName, setSubName] = useState("");
  const [subClassId, setSubClassId] = useState<number>(0);
  const [subTeacherId, setSubTeacherId] = useState<string>("");

  // Class add
  const [clsName, setClsName] = useState("");
  const [clsDept, setClsDept] = useState("");
  const [clsSem, setClsSem] = useState("");
  const [clsSec, setClsSec] = useState("");

  // User add
  const [uName, setUName] = useState("");
  const [uEmail, setUEmail] = useState("");
  const [uPassword, setUPassword] = useState("");
  const [uRole, setURole] = useState<UserRole>("teacher");
  const [uClassId, setUClassId] = useState<string>("");
  const [uDept, setUDept] = useState("");

  async function loadAll() {
    const [cRes, sRes, stRes, uRes] = await Promise.all([
      fetch("/api/classes"),
      fetch("/api/subjects"),
      fetch("/api/students"),
      fetch("/api/users"),
    ]);
    const [cD, sD, stD, uD] = await Promise.all([cRes.json(), sRes.json(), stRes.json(), uRes.json()]);
    const clsList: ClassRow[] = cD.classes || [];
    setClasses(clsList);
    setSubjects(sD.subjects || []);
    setStudents(stD.students || []);
    setUsers(uD.users || []);

    if (clsList.length > 0) {
      setFilterClassId((p) => p || clsList[0].id);
      setImportClassId((p) => p || clsList[0].id);
      setSubClassId((p) => p || clsList[0].id);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  if (user.role === "cr") {
    return (
      <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-sm text-slate-600">
        Only Admin and Faculty accounts can manage classes, students, and CSV imports.
      </div>
    );
  }

  const teachers = users.filter((u) => u.role === "teacher");
  const visibleStudents = filterClassId
    ? students.filter((s) => s.class_id === filterClassId)
    : students;

  async function addStudent(e: React.FormEvent) {
    e.preventDefault();
    setFeedback("");
    const res = await fetch("/api/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        class_roll_number: stClassRoll ? Number(stClassRoll) : null,
        roll_number: stRoll,
        name: stName,
        email: stEmail,
        class_id: filterClassId,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setStClassRoll("");
      setStRoll("");
      setStName("");
      setStEmail("");
      setFeedback("Student added successfully.");
      loadAll();
    } else {
      setFeedback(d.error || "Failed to add student.");
    }
  }

  async function autoAssignRollNumbers() {
    setFeedback("");
    const res = await fetch("/api/students", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "auto_assign", class_id: filterClassId }),
    });
    const d = await res.json();
    if (res.ok) {
      setFeedback(`Assigned Roll Numbers 1–${d.count} (ordered by ID Number).`);
      loadAll();
    }
  }

  async function updateStudentRoll(studentId: number, val: string) {
    const num = val.trim() ? Number(val) : null;
    await fetch("/api/students", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, class_roll_number: num }),
    });
    loadAll();
  }

  function handleCsvFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ""));
    reader.readAsText(file);
  }

  function downloadCsvTemplate() {
    const sample =
      "roll_number,name,email\nN230711,Hemanth Kumar,n230711@rguktn.ac.in\nN230671,Teja Sri,n230671@rguktn.ac.in";
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "students-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importCsvStudents() {
    setFeedback("");
    const rows = parseCsvText(csvText);
    if (rows.length === 0) {
      setFeedback("Paste or upload at least one valid CSV row.");
      return;
    }
    const res = await fetch("/api/students/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ class_id: importClassId, rows }),
    });
    const d = await res.json();
    if (res.ok) {
      setCsvText("");
      setFeedback(`Imported/updated ${d.imported} student(s) (${d.skipped} skipped).`);
      loadAll();
    } else {
      setFeedback(d.error || "CSV import failed.");
    }
  }

  async function addSubject(e: React.FormEvent) {
    e.preventDefault();
    setFeedback("");
    const res = await fetch("/api/subjects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: subCode,
        name: subName,
        class_id: subClassId,
        teacher_id: subTeacherId ? Number(subTeacherId) : null,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setSubCode("");
      setSubName("");
      setSubTeacherId("");
      setFeedback("Subject created.");
      loadAll();
    } else {
      setFeedback(d.error || "Could not create subject.");
    }
  }

  async function reassignSubjectTeacher(subjectId: number, teacherIdStr: string) {
    await fetch("/api/subjects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: subjectId, teacher_id: teacherIdStr ? Number(teacherIdStr) : null }),
    });
    loadAll();
  }

  async function addClass(e: React.FormEvent) {
    e.preventDefault();
    setFeedback("");
    const res = await fetch("/api/classes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clsName, department: clsDept, semester: clsSem, section: clsSec }),
    });
    const d = await res.json();
    if (res.ok) {
      setClsName("");
      setClsDept("");
      setClsSem("");
      setClsSec("");
      setFeedback("Class created.");
      loadAll();
    } else {
      setFeedback(d.error || "Failed to create class.");
    }
  }

  async function addUser(e: React.FormEvent) {
    e.preventDefault();
    setFeedback("");
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: uName,
        email: uEmail,
        password: uPassword,
        role: uRole,
        assigned_class_id: uRole === "cr" && uClassId ? Number(uClassId) : null,
        department: uDept,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setUName("");
      setUEmail("");
      setUPassword("");
      setUDept("");
      setFeedback("User account created.");
      loadAll();
    } else {
      setFeedback(d.error || "Failed to create user.");
    }
  }

  const tabs = [
    { id: "students" as const, label: "Students & CSV Import", icon: Users, show: true },
    { id: "subjects" as const, label: "Subjects (Faculty Optional)", icon: BookOpen, show: user.role === "admin" },
    { id: "classes" as const, label: "Classes / Sections", icon: School, show: user.role === "admin" },
    { id: "users" as const, label: "Faculty & CR Accounts", icon: UserPlus, show: user.role === "admin" },
  ].filter((t) => t.show);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Academic Directory & Bulk Import</h2>
        <p className="text-sm text-slate-500">
          Manage classes, subjects, student rosters, CSV bulk imports, and CR/Faculty accounts.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 flex-wrap border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                setFeedback("");
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                active
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-sm">
          {feedback}
        </div>
      )}

      {/* STUDENTS & CSV TAB */}
      {tab === "students" && (
        <div className="space-y-6">
          {/* Bulk CSV Import Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                  <Upload className="w-4 h-4 text-blue-600" />
                  Bulk Import Students via CSV
                </h3>
                <p className="text-xs text-slate-500">
                  Columns: <code>id_number, name, email</code>
                </p>
              </div>
              <button
                type="button"
                onClick={downloadCsvTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Template CSV
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Target Class</label>
                <select
                  value={importClassId}
                  onChange={(e) => setImportClassId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Upload .csv File</label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFile}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold hover:file:bg-blue-100"
                />
              </div>
            </div>

            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"id_number,name,email\nN230711,Hemanth Kumar,n230711@rguktn.ac.in"}
              className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={importCsvStudents}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Import CSV Rows ({parseCsvText(csvText).length} detected)
              </button>
            </div>
          </div>

          {/* Add Single Student + Roster */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900 text-sm">
                Class Student Roster ({visibleStudents.length})
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={autoAssignRollNumbers}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-semibold cursor-pointer"
                >
                  Auto-Assign Roll No (1–{visibleStudents.length})
                </button>
                <select
                  value={filterClassId}
                  onChange={(e) => setFilterClassId(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <form onSubmit={addStudent} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="number"
                min={1}
                placeholder="Roll No (auto if blank)"
                value={stClassRoll}
                onChange={(e) => setStClassRoll(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="ID Number *"
                value={stRoll}
                onChange={(e) => setStRoll(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Full Name *"
                value={stName}
                onChange={(e) => setStName(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="email"
                placeholder="Student Email"
                value={stEmail}
                onChange={(e) => setStEmail(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                + Add Student
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2.5 w-24">Roll No</th>
                    <th className="px-3 py-2.5">ID Number</th>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Student Email</th>
                    {user.role === "admin" && <th className="px-3 py-2.5 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleStudents.map((st) => (
                    <tr key={st.id}>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={1}
                          defaultValue={st.class_roll_number ?? ""}
                          onBlur={(e) => {
                            const nextVal = e.target.value;
                            if (String(st.class_roll_number ?? "") !== nextVal) {
                              updateStudentRoll(st.id, nextVal);
                            }
                          }}
                          className="w-16 px-2 py-1 rounded-lg border border-slate-200 font-mono text-xs text-slate-800 bg-slate-50 focus:bg-white"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-700">{st.roll_number}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{st.name}</td>
                      <td className="px-3 py-2.5 text-slate-600">{st.email || "—"}</td>
                      {user.role === "admin" && (
                        <td className="px-3 py-2.5 text-right">
                          <button
                            onClick={async () => {
                              await fetch(`/api/students?id=${st.id}`, { method: "DELETE" });
                              loadAll();
                            }}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBJECTS TAB */}
      {tab === "subjects" && user.role === "admin" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="font-semibold text-slate-900 text-sm">Add Subject (Faculty Assignment is Optional)</h3>
          <form onSubmit={addSubject} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              placeholder="Code (e.g. CS505)"
              value={subCode}
              onChange={(e) => setSubCode(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Subject Name"
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <select
              value={subClassId}
              onChange={(e) => setSubClassId(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={subTeacherId}
              onChange={(e) => setSubTeacherId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              <option value="">No Faculty Assigned (Optional)</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Add Subject
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Subject</th>
                  <th className="px-3 py-2.5">Class</th>
                  <th className="px-3 py-2.5">Assigned Faculty (Optional)</th>
                  <th className="px-3 py-2.5 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => (
                  <tr key={sub.id}>
                    <td className="px-3 py-2.5 font-mono text-xs font-semibold text-blue-700">{sub.code}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{sub.name}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{sub.class_name}</td>
                    <td className="px-3 py-2.5">
                      <select
                        value={sub.teacher_id ?? ""}
                        onChange={(e) => reassignSubjectTeacher(sub.id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs bg-white"
                      >
                        <option value="">Optional / Unassigned</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        onClick={async () => {
                          await fetch(`/api/subjects?id=${sub.id}`, { method: "DELETE" });
                          loadAll();
                        }}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CLASSES TAB */}
      {tab === "classes" && user.role === "admin" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="font-semibold text-slate-900 text-sm">Create Class / Section</h3>
          <form onSubmit={addClass} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              placeholder="Display Name (e.g. B.Tech IT - Sem 3)"
              value={clsName}
              onChange={(e) => setClsName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Department (e.g. IT)"
              value={clsDept}
              onChange={(e) => setClsDept(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Semester (e.g. 3)"
              value={clsSem}
              onChange={(e) => setClsSem(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              placeholder="Section (e.g. A)"
              value={clsSec}
              onChange={(e) => setClsSec(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Add Class
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {classes.map((c) => (
              <div key={c.id} className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900 text-sm">{c.name}</div>
                  <div className="text-xs text-slate-500">
                    {c.department} • Sem {c.semester} • Sec {c.section} • {c.student_count ?? 0} students •{" "}
                    {c.subject_count ?? 0} subjects
                  </div>
                </div>
                <button
                  onClick={async () => {
                    await fetch(`/api/classes?id=${c.id}`, { method: "DELETE" });
                    loadAll();
                  }}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* USERS TAB */}
      {tab === "users" && user.role === "admin" && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <h3 className="font-semibold text-slate-900 text-sm">Create Faculty, CR, or Admin Account</h3>
          <form onSubmit={addUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              required
              placeholder="Full Name"
              value={uName}
              onChange={(e) => setUName(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Email Address"
              value={uEmail}
              onChange={(e) => setUEmail(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={uPassword}
              onChange={(e) => setUPassword(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
            <select
              value={uRole}
              onChange={(e) => setURole(e.target.value as UserRole)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
            >
              <option value="teacher">Faculty (Teacher)</option>
              <option value="cr">Class Representative (CR)</option>
              <option value="admin">Admin</option>
            </select>
            {uRole === "cr" ? (
              <select
                required
                value={uClassId}
                onChange={(e) => setUClassId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                <option value="">Assign CR Class *</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                placeholder="Department (optional)"
                value={uDept}
                onChange={(e) => setUDept(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            )}
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Create Account
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Scope / Class</th>
                  <th className="px-3 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{u.name}</td>
                    <td className="px-3 py-2.5 text-xs font-mono text-slate-600">{u.email}</td>
                    <td className="px-3 py-2.5">
                      <span className="uppercase text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">
                      {u.assigned_class_name || u.department || "All Classes"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {u.id !== user.id && (
                        <button
                          onClick={async () => {
                            await fetch(`/api/users?id=${u.id}`, { method: "DELETE" });
                            loadAll();
                          }}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ManagePage() {
  return <AppShell>{({ user }) => <ManageContent user={user} />}</AppShell>;
}
