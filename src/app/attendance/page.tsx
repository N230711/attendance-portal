"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Lock,
  Unlock,
  Search,
  Save,
  ShieldCheck,
  History,
  Trash2,
  Copy,
  Check,
  X,
  ClipboardList,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import type { AttendanceStatus, ClassRow, SessionStatus, SessionUser, SubjectRow } from "@/lib/types";

interface RosterItem {
  student_id: number;
  roll_number: string;
  class_roll_number?: number | null;
  name: string;
  email: string | null;
  status: AttendanceStatus;
}

interface SessionListRow {
  id: number;
  date: string;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  period_number: number;
  end_period: number | null;
  hours_count: number;
  status: SessionStatus;
  marked_by_name: string | null;
  marked_by_role: string | null;
  present_count: number;
  absent_count: number;
  total_students: number;
  absent_roll_numbers: string | null;
}

interface SummaryModalData {
  subjectLabel: string;
  className: string;
  date: string;
  periodLabel: string;
  presentCount: number;
  absentCount: number;
  totalCount: number;
  absentIds: string[];
}

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatPeriodRange(start: number, hours?: number | null, end?: number | null) {
  const h = hours && hours > 1 ? hours : end && end > start ? end - start + 1 : 1;
  if (h <= 1) return `P${start} (1 hr)`;
  return `P${start}–P${start + h - 1} (${h} hrs)`;
}

function AttendanceWorkspace({ user, refreshAlerts }: { user: SessionUser; refreshAlerts: () => void }) {
  const searchParams = useSearchParams();

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number>(0);
  const [selectedSubjectId, setSelectedSubjectId] = useState<number>(0);
  const [date, setDate] = useState<string>(searchParams.get("date") || getTodayStr());
  const [period, setPeriod] = useState<number>(Number(searchParams.get("period") || 1));
  const [hoursCount, setHoursCount] = useState<number>(Number(searchParams.get("hours") || 1));
  const [slotId, setSlotId] = useState<number | null>(
    searchParams.get("slotId") ? Number(searchParams.get("slotId")) : null
  );

  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [markedByName, setMarkedByName] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [notes, setNotes] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [recentSessions, setRecentSessions] = useState<SessionListRow[]>([]);

  const [summaryModal, setSummaryModal] = useState<SummaryModalData | null>(null);
  const [copiedIds, setCopiedIds] = useState(false);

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

        setSelectedClassId(initClass);
        const classSubs = subList.filter((s) => s.class_id === initClass);
        const initSub =
          paramSub && classSubs.some((s) => s.id === paramSub) ? paramSub : classSubs[0]?.id || 0;
        setSelectedSubjectId(initSub);
      }
    );
    loadRecentSessions();
  }, [searchParams, user.assigned_class_id, user.role]);

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.class_id === selectedClassId),
    [subjects, selectedClassId]
  );

  useEffect(() => {
    if (selectedClassId && !classSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(classSubjects[0]?.id || 0);
    }
  }, [selectedClassId, classSubjects, selectedSubjectId]);

  useEffect(() => {
    if (selectedClassId && selectedSubjectId && date && period) {
      loadRoster();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClassId, selectedSubjectId, date, period]);

  async function loadRecentSessions() {
    const res = await fetch("/api/attendance?mode=sessions", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setRecentSessions(d.sessions || []);
    }
  }

  async function loadRoster() {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/attendance?classId=${selectedClassId}&subjectId=${selectedSubjectId}&date=${date}&period=${period}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (res.ok) {
        setRoster(data.roster || []);
        setSessionId(data.session?.id ?? null);
        setSessionStatus(data.session?.status ?? null);
        setMarkedByName(data.session?.marked_by_name ?? null);
        setNotes(data.session?.notes ?? "");
        if (data.session?.hours_count) {
          setHoursCount(Number(data.session.hours_count));
        }
        setIsLocked(Boolean(data.isLockedForCurrentUser));
      } else {
        setFeedback({ type: "err", text: data.error || "Could not load roster" });
      }
    } finally {
      setLoading(false);
    }
  }

  function setStudentStatus(studentId: number, status: AttendanceStatus) {
    if (isLocked) return;
    setRoster((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, status } : r)));
  }

  function markAll(status: AttendanceStatus) {
    if (isLocked) return;
    setRoster((prev) => prev.map((r) => ({ ...r, status })));
  }

  async function handleSave(submitStatus: SessionStatus) {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: selectedClassId,
          subjectId: selectedSubjectId,
          date,
          periodNumber: period,
          hoursCount,
          timetableSlotId: slotId,
          notes,
          submitStatus,
          records: roster.map((r) => ({ student_id: r.student_id, status: r.status })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Save failed." });
      } else {
        setFeedback({
          type: "ok",
          text:
            data.status === "submitted"
              ? "Attendance submitted and locked for CR. Faculty/Admin can now verify."
              : data.status === "approved"
              ? "Attendance saved and verified successfully."
              : "Attendance saved as draft.",
        });

        const activeCls = classes.find((c) => c.id === selectedClassId);
        const activeSub = classSubjects.find((s) => s.id === selectedSubjectId);
        const absentRolls = roster
          .map((r, idx) => ({ r, roll: String(r.class_roll_number ?? idx + 1) }))
          .filter((item) => item.r.status === "absent")
          .map((item) => item.roll);

        setSummaryModal({
          subjectLabel: activeSub ? `${activeSub.code} — ${activeSub.name}` : "Attendance Session",
          className: activeCls?.name || "",
          date,
          periodLabel: formatPeriodRange(period, hoursCount),
          presentCount: roster.length - absentRolls.length,
          absentCount: absentRolls.length,
          totalCount: roster.length,
          absentIds: absentRolls,
        });
        setCopiedIds(false);

        await loadRoster();
        await loadRecentSessions();
        refreshAlerts();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleLock(targetStatus: SessionStatus) {
    if (!sessionId) return;
    const res = await fetch("/api/attendance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, status: targetStatus }),
    });
    if (res.ok) {
      setFeedback({
        type: "ok",
        text: targetStatus === "draft" ? "Session unlocked for CR editing." : "Session marked as verified.",
      });
      await loadRoster();
      await loadRecentSessions();
    }
  }

  async function handleDeleteSession(idToDelete: number) {
    const res = await fetch(`/api/attendance?sessionId=${idToDelete}`, { method: "DELETE" });
    if (res.ok) {
      if (idToDelete === sessionId) {
        setSessionId(null);
        setSessionStatus(null);
      }
      await loadRecentSessions();
      refreshAlerts();
    }
  }

  function copyAbsentIds(ids: string[]) {
    navigator.clipboard.writeText(ids.join(", "));
    setCopiedIds(true);
    setTimeout(() => setCopiedIds(false), 2000);
  }

  const filteredRoster = roster.filter(
    (r) =>
      r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.roll_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(r.class_roll_number ?? "").includes(searchQuery.trim())
  );

  const presentCount = roster.filter((r) => r.status === "present").length;
  const absentCount = roster.length - presentCount;
  const pct = roster.length > 0 ? Math.round((presentCount / roster.length) * 1000) / 10 : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Mark Attendance</h2>
          <p className="text-sm text-slate-500">
            Mark single or multi-period sessions (1–4 hrs in one go) with instant absentees summary
          </p>
        </div>

        {sessionStatus && (
          <div className="flex items-center gap-2">
            {sessionStatus === "approved" && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Verified {markedByName ? `by ${markedByName}` : ""}
              </span>
            )}
            {sessionStatus === "submitted" && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <Lock className="w-4 h-4" />
                CR Submitted {markedByName ? `(${markedByName})` : ""}
              </span>
            )}
            {sessionStatus === "draft" && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold">
                Draft Saved
              </span>
            )}
          </div>
        )}
      </div>

      {/* Filter Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Class / Section</label>
          <select
            value={selectedClassId}
            disabled={user.role === "cr"}
            onChange={(e) => {
              setSlotId(null);
              setSelectedClassId(Number(e.target.value));
            }}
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
            value={selectedSubjectId}
            onChange={(e) => {
              setSlotId(null);
              setSelectedSubjectId(Number(e.target.value));
            }}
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
          <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Start Period</label>
          <select
            value={period}
            onChange={(e) => setPeriod(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
          >
            {[1, 2, 3, 4, 5, 6, 7].map((p) => (
              <option key={p} value={p}>
                Period {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Periods / Hours</label>
          <select
            value={hoursCount}
            disabled={isLocked}
            onChange={(e) => setHoursCount(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
          >
            <option value={1}>1 Period (1 hr)</option>
            <option value={2}>2 Periods (2 hrs)</option>
            <option value={3}>3 Periods (3 hrs)</option>
            <option value={4}>4 Periods (4 hrs)</option>
          </select>
        </div>
      </div>

      {isLocked && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-center gap-3">
          <Lock className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <div className="font-semibold">This attendance sheet is locked for Class Representative edits.</div>
            <div className="text-xs text-amber-800">
              It has already been submitted. Contact your Faculty or Admin if a correction or unlock is needed.
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-sm border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Marking Sheet */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search Roll No, ID, or name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white w-56"
              />
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-lg bg-slate-200/70 text-slate-700">
                {formatPeriodRange(period, hoursCount)}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800">
                Present: {presentCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800">
                Absent: {absentCount}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800">
                {pct}%
              </span>
            </div>
          </div>

          {!isLocked && roster.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => markAll("present")}
                className="px-3 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
              >
                Mark All Present
              </button>
              <button
                type="button"
                onClick={() => markAll("absent")}
                className="px-3 py-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
              >
                Mark All Absent
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading student roster...</div>
        ) : filteredRoster.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No students found for this class/filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredRoster.map((student, idx) => {
              const isPresent = student.status === "present";
              return (
                <div
                  key={student.student_id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 transition ${
                    !isPresent ? "bg-rose-50/40" : "hover:bg-slate-50/60"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center min-w-[32px] h-7 px-2 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-bold">
                      {student.class_roll_number ?? idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">{student.name}</div>
                      <div className="text-xs font-mono text-slate-500">{student.roll_number}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => setStudentStatus(student.student_id, "present")}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:cursor-not-allowed ${
                        isPresent
                          ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Present</span>
                    </button>

                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => setStudentStatus(student.student_id, "absent")}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:cursor-not-allowed ${
                        !isPresent
                          ? "bg-rose-600 border-rose-600 text-white shadow-xs"
                          : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Absent</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {roster.length > 0 && (
          <div className="p-4 border-t border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              disabled={isLocked}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional session remarks..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
            />

            <div className="flex items-center gap-2.5 flex-wrap">
              {user.role === "cr" ? (
                !isLocked && (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave("draft")}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-sm font-semibold cursor-pointer"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave("submitted")}
                      className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer shadow-xs"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{saving ? "Submitting..." : "Submit & Lock"}</span>
                    </button>
                  </>
                )
              ) : (
                <>
                  {sessionId && sessionStatus === "submitted" && (
                    <button
                      type="button"
                      onClick={() => handleToggleLock("draft")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-sm font-semibold cursor-pointer"
                    >
                      <Unlock className="w-4 h-4" />
                      <span>Unlock for CR</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave("approved")}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer shadow-xs"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? "Saving..." : "Save & Verify Attendance"}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Recent Attendance Sessions Log */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <h3 className="font-semibold text-slate-900">Recent Attendance Sessions</h3>
          </div>
          <span className="text-xs text-slate-500">{recentSessions.length} recorded</span>
        </div>

        {recentSessions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No attendance sessions have been taken yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Date &amp; Period</th>
                  <th className="px-4 py-3">Class &amp; Subject</th>
                  <th className="px-4 py-3">Marked By</th>
                  <th className="px-4 py-3">Present / Absent</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentSessions.slice(0, 20).map((s) => {
                  const absentIds = s.absent_roll_numbers
                    ? s.absent_roll_numbers
                        .split(",")
                        .filter(Boolean)
                        .sort((a, b) => {
                          const na = Number(a);
                          const nb = Number(b);
                          if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
                          return a.localeCompare(b);
                        })
                    : [];
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {s.date}{" "}
                        <span className="text-slate-500">
                          • {formatPeriodRange(s.period_number, s.hours_count, s.end_period)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {s.subject_code} — {s.subject_name}
                        </div>
                        <div className="text-xs text-slate-500">{s.class_name}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {s.marked_by_name || "—"}{" "}
                        {s.marked_by_role && (
                          <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 ml-1">
                            {s.marked_by_role}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span className="text-emerald-600">{s.present_count}P</span> /{" "}
                        <span className="text-rose-600">{s.absent_count}A</span>
                      </td>
                      <td className="px-4 py-3">
                        {s.status === "approved" ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                            Verified
                          </span>
                        ) : s.status === "submitted" ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800">
                            CR Submitted
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                            Draft
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setCopiedIds(false);
                              setSummaryModal({
                                subjectLabel: `${s.subject_code} — ${s.subject_name}`,
                                className: s.class_name,
                                date: s.date,
                                periodLabel: formatPeriodRange(s.period_number, s.hours_count, s.end_period),
                                presentCount: Number(s.present_count),
                                absentCount: Number(s.absent_count),
                                totalCount: Number(s.total_students),
                                absentIds,
                              });
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-blue-600 cursor-pointer"
                          >
                            <ClipboardList className="w-3.5 h-3.5" />
                            Summary
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClassId(s.class_id);
                              setSelectedSubjectId(s.subject_id);
                              setDate(s.date);
                              setPeriod(s.period_number);
                              setHoursCount(Number(s.hours_count || 1));
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                          >
                            Load
                          </button>
                          {user.role !== "cr" && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSession(s.id)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="Delete session"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Absentees Summary Pop-up Modal */}
      {summaryModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#0f2547] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Attendance Summary</h3>
                <p className="text-xs text-blue-200">
                  {summaryModal.subjectLabel} • {summaryModal.className}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModal(null)}
                className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200/80">
                <span>
                  <strong className="text-slate-800">Date:</strong> {summaryModal.date}
                </span>
                <span>
                  <strong className="text-slate-800">Slot:</strong> {summaryModal.periodLabel}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xl font-bold text-slate-900 tabular-nums">{summaryModal.totalCount}</div>
                  <div className="text-[11px] font-semibold text-slate-500 uppercase">Total</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-xl font-bold text-emerald-700 tabular-nums">{summaryModal.presentCount}</div>
                  <div className="text-[11px] font-semibold text-emerald-700 uppercase">Present</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-xl font-bold text-rose-700 tabular-nums">{summaryModal.absentCount}</div>
                  <div className="text-[11px] font-semibold text-rose-700 uppercase">Absent</div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Absentees Roll Numbers ({summaryModal.absentIds.length})
                  </span>
                  {summaryModal.absentIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => copyAbsentIds(summaryModal.absentIds)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer"
                    >
                      {copiedIds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedIds ? "Copied!" : "Copy Roll Numbers"}
                    </button>
                  )}
                </div>

                {summaryModal.absentIds.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold text-center">
                    No absentees — 100% present!
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 max-h-48 overflow-y-auto flex flex-wrap gap-2">
                    {summaryModal.absentIds.map((id) => (
                      <span
                        key={id}
                        className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 font-mono text-xs font-semibold text-rose-700"
                      >
                        {id}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setSummaryModal(null)}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AttendancePage() {
  return (
    <AppShell>
      {({ user, refreshAlerts }) => (
        <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading attendance workspace...</div>}>
          <AttendanceWorkspace user={user} refreshAlerts={refreshAlerts} />
        </Suspense>
      )}
    </AppShell>
  );
}
