"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, FileText, Filter, AlertTriangle, CheckCircle2, Table2 } from "lucide-react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import AppShell from "@/components/AppShell";
import type { ClassRow, SessionUser, SubjectRow } from "@/lib/types";

interface StudentReportRow {
  student_id: number;
  roll_number: string;
  class_roll_number: number | null;
  student_name: string;
  email: string | null;
  class_id: number;
  class_name: string;
  total_sessions: number;
  present_count: number;
  absent_count: number;
  percentage: number;
  below_threshold: boolean;
}

interface SubjectReportRow {
  subject_id: number;
  subject_code: string;
  subject_name: string;
  class_id: number;
  class_name: string;
  teacher_name: string | null;
  total_sessions: number;
  percentage: number;
}

function ReportsContent({ user, institutionName }: { user: SessionUser; institutionName: string }) {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [classId, setClassId] = useState<string>("");
  const [subjectId, setSubjectId] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [defaultersOnly, setDefaultersOnly] = useState(false);
  const [tab, setTab] = useState<"students" | "subjects">("students");

  const [threshold, setThreshold] = useState(75);
  const [studentReports, setStudentReports] = useState<StudentReportRow[]>([]);
  const [subjectReports, setSubjectReports] = useState<SubjectReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([fetch("/api/classes").then((r) => r.json()), fetch("/api/subjects").then((r) => r.json())]).then(
      ([cData, sData]) => {
        const cls: ClassRow[] = cData.classes || [];
        setClasses(cls);
        setSubjects(sData.subjects || []);
        if (user.role === "cr" && user.assigned_class_id) {
          setClassId(String(user.assigned_class_id));
        }
      }
    );
  }, [user.assigned_class_id, user.role]);

  const filteredSubjects = useMemo(
    () => (classId ? subjects.filter((s) => s.class_id === Number(classId)) : subjects),
    [subjects, classId]
  );

  async function loadReports() {
    setLoading(true);
    const params = new URLSearchParams();
    if (classId) params.set("classId", classId);
    if (subjectId) params.set("subjectId", subjectId);
    if (fromDate) params.set("fromDate", fromDate);
    if (toDate) params.set("toDate", toDate);

    const res = await fetch(`/api/reports?${params.toString()}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setThreshold(data.threshold);
      setStudentReports(data.studentReports || []);
      setSubjectReports(data.subjectReports || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, subjectId, fromDate, toDate]);

  const visibleRows = defaultersOnly
    ? studentReports.filter((r) => r.below_threshold)
    : studentReports;

  function exportCSV() {
    const headers = ["ID Number", "Total Attended", "Total Classes Conducted"];
    const lines = [
      headers.join(","),
      ...visibleRows.map((r) =>
        [`"${r.roll_number}"`, r.present_count, r.total_sessions].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportExcel() {
    const sheetData = visibleRows.map((r) => ({
      "ID Number": r.roll_number,
      "Total Attended": r.present_count,
      "Total Classes Conducted": r.total_sessions,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, "Attendance");

    XLSX.writeFile(wb, `attendance-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function exportPDF() {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`${institutionName} — Attendance Report`, 14, 16);
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Generated: ${new Date().toLocaleDateString()} | Records: ${visibleRows.length}`, 14, 23);

    autoTable(doc, {
      startY: 28,
      head: [["ID Number", "Total Attended", "Total Classes Conducted"]],
      body: visibleRows.map((r) => [
        r.roll_number,
        String(r.present_count),
        String(r.total_sessions),
      ]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [37, 99, 235] },
    });

    doc.save(`attendance-report-${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h2>
          <p className="text-sm text-slate-500">
            Filter student &amp; subject attendance and export to CSV, Excel, or PDF.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/register"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Table2 className="w-4 h-4 text-blue-600" />
            Subject Register
          </Link>
          <button
            onClick={exportCSV}
            disabled={visibleRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            onClick={exportExcel}
            disabled={visibleRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel (.xlsx)
          </button>
          <button
            onClick={exportPDF}
            disabled={visibleRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Class</label>
          <select
            value={classId}
            disabled={user.role === "cr"}
            onChange={(e) => {
              setClassId(e.target.value);
              setSubjectId("");
            }}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
          >
            <option value="">All Classes</option>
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
            onChange={(e) => setSubjectId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            <option value="">All Subjects</option>
            {filteredSubjects.map((s) => (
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

        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-xs font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={defaultersOnly}
            onChange={(e) => setDefaultersOnly(e.target.checked)}
            className="rounded text-blue-600"
          />
          <Filter className="w-3.5 h-3.5 text-rose-600" />
          Below {threshold}% Only
        </label>
      </div>

      {/* View Switch Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab("students")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
            tab === "students"
              ? "bg-blue-600 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          Student Report ({visibleRows.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("subjects")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
            tab === "subjects"
              ? "bg-blue-600 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          Subject-wise Summary ({subjectReports.length})
        </button>
      </div>

      {tab === "students" ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Roll No</th>
                  <th className="px-4 py-3">ID Number</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3 text-center">Attended (hrs)</th>
                  <th className="px-4 py-3 text-center">Absent (hrs)</th>
                  <th className="px-4 py-3 text-center">Conducted (hrs)</th>
                  <th className="px-4 py-3 text-right">Attendance %</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      Generating report...
                    </td>
                  </tr>
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      No matching student records found.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((r, idx) => (
                    <tr key={r.student_id} className={r.below_threshold ? "bg-rose-50/40" : "hover:bg-slate-50/70"}>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">
                        {r.class_roll_number ?? idx + 1}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{r.roll_number}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{r.student_name}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{r.class_name}</td>
                      <td className="px-4 py-3 text-center font-semibold text-emerald-600 tabular-nums">
                        {r.present_count}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-rose-600 tabular-nums">
                        {r.absent_count}
                      </td>
                      <td className="px-4 py-3 text-center text-slate-700 tabular-nums">{r.total_sessions}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        <span className={r.below_threshold ? "text-rose-600" : "text-slate-900"}>
                          {r.percentage}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.below_threshold ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                            <AlertTriangle className="w-3 h-3" />
                            Defaulter
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            Regular
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase border-b border-slate-100">
                <tr>
                  <th className="px-4 py-3">Subject Code</th>
                  <th className="px-4 py-3">Subject Name</th>
                  <th className="px-4 py-3">Faculty</th>
                  <th className="px-4 py-3 text-center">Hours Conducted</th>
                  <th className="px-4 py-3 text-right">Attendance %</th>
                  <th className="px-4 py-3 text-right">Register</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectReports.map((sub) => (
                  <tr key={sub.subject_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-blue-700">{sub.subject_code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{sub.subject_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{sub.teacher_name || "Optional"}</td>
                    <td className="px-4 py-3 text-center font-mono text-slate-700 tabular-nums">
                      {sub.total_sessions}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">
                      {sub.total_sessions === 0 ? (
                        <span className="text-xs font-normal text-slate-400">No classes yet</span>
                      ) : (
                        <span className={sub.percentage < threshold ? "text-rose-600" : "text-emerald-600"}>
                          {sub.percentage}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/register?classId=${sub.class_id}&subjectId=${sub.subject_id}`}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Open Register →
                      </Link>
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

export default function ReportsPage() {
  return (
    <AppShell>
      {({ user, institutionName }) => <ReportsContent user={user} institutionName={institutionName} />}
    </AppShell>
  );
}
