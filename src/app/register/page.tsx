"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Table2, Download, FileSpreadsheet } from "lucide-react";
import * as XLSX from "xlsx";
import AppShell from "@/components/AppShell";
import type { ClassRow, SessionUser, SubjectRow } from "@/lib/types";

interface RegisterSession {
  id: number;
  date: string;
  period_number: number;
  end_period: number | null;
  hours_count: number;
  status: string;
}

interface RegisterStudent {
  id: number;
  roll_number: string;
  class_roll_number: number | null;
  name: string;
}

interface RegisterRecord {
  session_id: number;
  student_id: number;
  status: "present" | "absent";
}

interface RegisterPayload {
  threshold: number;
  institutionName: string;
  classInfo: { id: number; name: string } | null;
  subject: { id: number; code: string; name: string; teacher_name: string | null };
  totalConductedHours: number;
  sessions: RegisterSession[];
  students: RegisterStudent[];
  records: RegisterRecord[];
}

function formatColPeriod(s: RegisterSession) {
  const h = Number(s.hours_count || 1);
  if (h <= 1) return `P${s.period_number}`;
  return `P${s.period_number}-${s.period_number + h - 1} (${h}h)`;
}

function RegisterContent({ user }: { user: SessionUser }) {
  const searchParams = useSearchParams();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [classId, setClassId] = useState<number>(0);
  const [subjectId, setSubjectId] = useState<number>(0);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [data, setData] = useState<RegisterPayload | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([fetch("/api/classes").then((r) => r.json()), fetch("/api/subjects").then((r) => r.json())]).then(
      ([cData, sData]) => {
        const clsList: ClassRow[] = cData.classes || [];
        const subList: SubjectRow[] = sData.subjects || [];
        setClasses(clsList);
        setSubjects(subList);

        const paramClass = Number(searchParams.get("classId"));
        const paramSub = Number(searchParams.get("subjectId"));

        const initClass =
          paramClass && clsList.some((c) => c.id === paramClass)
            ? paramClass
            : user.role === "cr" && user.assigned_class_id
            ? user.assigned_class_id
            : clsList[0]?.id || 0;
        setClassId(initClass);

        const clsSubs = subList.filter((s) => s.class_id === initClass);
        const initSub =
          paramSub && clsSubs.some((s) => s.id === paramSub) ? paramSub : clsSubs[0]?.id || 0;
        setSubjectId(initSub);
      }
    );
  }, [searchParams, user.assigned_class_id, user.role]);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.class_id === classId),
    [subjects, classId]
  );

  useEffect(() => {
    if (classId && !classSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(classSubjects[0]?.id || 0);
    }
  }, [classId, classSubjects, subjectId]);

  useEffect(() => {
    if (!classId || !subjectId) return;
    setLoading(true);
    const params = new URLSearchParams({
      classId: String(classId),
      subjectId: String(subjectId),
    });
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);

    fetch(`/api/register?${params.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [classId, subjectId, fromDate, toDate]);

  const recordMap = useMemo(() => {
    const m = new Map<string, "present" | "absent">();
    if (!data) return m;
    for (const r of data.records) {
      m.set(`${r.student_id}-${r.session_id}`, r.status);
    }
    return m;
  }, [data]);

  function getStudentRegisterRow(studentId: number) {
    if (!data) return { cells: [] as Array<number | null>, attended: 0, conducted: 0, pct: 100 };
    let attended = 0;
    let conducted = 0;
    const cells: Array<number | null> = [];

    for (const s of data.sessions) {
      const status = recordMap.get(`${studentId}-${s.id}`);
      if (!status) {
        cells.push(null);
        continue;
      }
      const hrs = Number(s.hours_count || 1);
      conducted += hrs;
      if (status === "present") {
        attended += hrs;
        cells.push(attended);
      } else {
        cells.push(0);
      }
    }
    const pct = conducted > 0 ? Math.round((attended / conducted) * 1000) / 10 : 100;
    return { cells, attended, conducted, pct };
  }

  function exportRegisterCSV() {
    if (!data) return;
    const sessionHeaders = data.sessions.map((s) => `${s.date} (${formatColPeriod(s)})`);
    const headers = ["Roll No", "ID Number", "Student Name", ...sessionHeaders, "Attended", "Conducted", "%"];
    const lines = [
      headers.map((h) => `"${h}"`).join(","),
      ...data.students.map((st, idx) => {
        const row = getStudentRegisterRow(st.id);
        const cells = row.cells.map((v) => (v === null ? "-" : v));
        return [
          st.class_roll_number ?? idx + 1,
          `"${st.roll_number}"`,
          `"${st.name}"`,
          ...cells,
          row.attended,
          row.conducted,
          `${row.pct}%`,
        ].join(",");
      }),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.subject.code}-register.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportRegisterExcel() {
    if (!data) return;
    const rows = data.students.map((st, idx) => {
      const rowInfo = getStudentRegisterRow(st.id);
      const row: Record<string, string | number> = {
        "Roll No": st.class_roll_number ?? idx + 1,
        "ID Number": st.roll_number,
        "Student Name": st.name,
      };
      data.sessions.forEach((s, sIdx) => {
        const v = rowInfo.cells[sIdx];
        row[`${s.date} ${formatColPeriod(s)}`] = v === null ? "-" : v;
      });
      row["Attended"] = rowInfo.attended;
      row["Conducted"] = rowInfo.conducted;
      row["%"] = rowInfo.pct;
      return row;
    });
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, `${data.subject.code} Register`);
    XLSX.writeFile(wb, `${data.subject.code}-register.xlsx`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Subject Attendance Register</h2>
          <p className="text-sm text-slate-500">
            Date-by-date register sheet for any selected subject
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={!data || data.students.length === 0}
            onClick={exportRegisterCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Export Register CSV
          </button>
          <button
            type="button"
            disabled={!data || data.students.length === 0}
            onClick={exportRegisterExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Register Excel
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Class</label>
          <select
            value={classId}
            disabled={user.role === "cr"}
            onChange={(e) => setClassId(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Subject</label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            {classSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
        </div>
      </div>

      {/* Register Sheet */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Loading subject register...
        </div>
      ) : !data ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Select a class and subject to view the register.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-[#0f2547] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Table2 className="w-5 h-5 text-blue-300" />
              <div>
                <h3 className="font-bold text-base">
                  {data.subject.code} — {data.subject.name}
                </h3>
                <p className="text-xs text-blue-200">
                  {data.classInfo?.name}
                  {data.subject.teacher_name ? ` • Faculty: ${data.subject.teacher_name}` : ""}
                </p>
              </div>
            </div>
            <div className="text-xs font-semibold bg-white/10 px-3 py-1.5 rounded-lg">
              Conducted: {data.totalConductedHours} hr(s) ({data.sessions.length} session{data.sessions.length === 1 ? "" : "s"})
            </div>
          </div>

          {data.students.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No students found in {data.classInfo?.name}.
            </div>
          ) : data.sessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No classes have been marked yet for {data.subject.code}.{" "}
              <Link
                href={`/attendance?classId=${classId}&subjectId=${subjectId}`}
                className="text-blue-600 font-semibold hover:underline"
              >
                Mark first session →
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-3 sticky left-0 bg-slate-50 z-10 w-16">Roll No</th>
                    <th className="px-3 py-3 sticky left-16 bg-slate-50 z-10 min-w-[100px]">ID Number</th>
                    <th className="px-3 py-3 min-w-[160px] border-r border-slate-200">Student Name</th>
                    {data.sessions.map((s) => (
                      <th key={s.id} className="px-2.5 py-2.5 text-center min-w-[76px] border-r border-slate-100">
                        <Link
                          href={`/attendance?classId=${classId}&subjectId=${subjectId}&date=${s.date}&period=${s.period_number}`}
                          className="hover:text-blue-600 block"
                          title="Click to open this session"
                        >
                          <div className="font-mono font-bold text-slate-800">{s.date.slice(5)}</div>
                          <div className="text-[10px] text-slate-500 font-medium">{formatColPeriod(s)}</div>
                        </Link>
                      </th>
                    ))}
                    <th className="px-3 py-3 text-center bg-slate-100/70">Attended</th>
                    <th className="px-3 py-3 text-center bg-slate-100/70">Conducted</th>
                    <th className="px-3 py-3 text-right bg-slate-100/70">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.students.map((st, idx) => {
                    const totals = getStudentRegisterRow(st.id);
                    const below = totals.conducted > 0 && totals.pct < data.threshold;
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-700 sticky left-0 bg-white">
                          {st.class_roll_number ?? idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-800 sticky left-16 bg-white">
                          {st.roll_number}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900 border-r border-slate-200">
                          {st.name}
                        </td>
                        {data.sessions.map((s, sIdx) => {
                          const cellVal = totals.cells[sIdx];
                          return (
                            <td key={s.id} className="px-2 py-2 text-center border-r border-slate-100 tabular-nums">
                              {cellVal !== null && cellVal > 0 ? (
                                <span className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                                  {cellVal}
                                </span>
                              ) : cellVal === 0 ? (
                                <span className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md bg-rose-50 text-rose-700 font-bold border border-rose-200">
                                  0
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-center font-semibold text-emerald-700 bg-slate-50/50 tabular-nums">
                          {totals.attended}
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-700 bg-slate-50/50 tabular-nums">
                          {totals.conducted}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-bold bg-slate-50/50 tabular-nums ${
                            below ? "text-rose-600" : "text-slate-900"
                          }`}
                        >
                          {totals.pct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function RegisterPage() {
  return (
    <AppShell>
      {({ user }) => (
        <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading register...</div>}>
          <RegisterContent user={user} />
        </Suspense>
      )}
    </AppShell>
  );
}
