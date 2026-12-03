"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2, BookOpen } from "lucide-react";
import AppShell from "@/components/AppShell";
import type { ClassRow, SessionUser, SubjectRow, TimetableSlotRow } from "@/lib/types";

const DAYS = [
  { id: 1, label: "MONDAY" },
  { id: 2, label: "TUESDAY" },
  { id: 3, label: "WEDNESDAY" },
  { id: 4, label: "THURSDAY" },
  { id: 5, label: "FRIDAY" },
  { id: 6, label: "SATURDAY" },
];

const PERIOD_HEADERS = [
  { p: 1, label: "P1", time: "9:15–10:15", start: "09:15", end: "10:15" },
  { p: 2, label: "P2", time: "10:15–11:15", start: "10:15", end: "11:15" },
  { p: 3, label: "P3", time: "11:15–12:15", start: "11:15", end: "12:15" },
  { p: 4, label: "P4", time: "12:15–1:15", start: "12:15", end: "13:15" },
  { p: 5, label: "P5", time: "2:15–3:15", start: "14:15", end: "15:15" },
  { p: 6, label: "P6", time: "3:15–4:15", start: "15:15", end: "16:15" },
  { p: 7, label: "P7", time: "4:15–5:15", start: "16:15", end: "17:15" },
];

const SUBJECT_STYLES: Record<string, string> = {
  WT: "bg-blue-100/90 text-blue-800 border-blue-200 hover:bg-blue-200/80",
  COA: "bg-emerald-100/90 text-emerald-800 border-emerald-200 hover:bg-emerald-200/80",
  DSP: "bg-amber-100/90 text-amber-800 border-amber-200 hover:bg-amber-200/80",
  CD: "bg-purple-100/90 text-purple-800 border-purple-200 hover:bg-purple-200/80",
  IOR: "bg-rose-100/90 text-rose-800 border-rose-200 hover:bg-rose-200/80",
  "DSP LAB": "bg-orange-100/90 text-orange-800 border-orange-200 hover:bg-orange-200/80",
  "WT LAB": "bg-cyan-100/90 text-cyan-800 border-cyan-200 hover:bg-cyan-200/80",
  "COA LAB": "bg-teal-100/90 text-teal-800 border-teal-200 hover:bg-teal-200/80",
};

const DOT_COLORS: Record<string, string> = {
  WT: "bg-blue-600",
  COA: "bg-emerald-600",
  DSP: "bg-amber-500",
  CD: "bg-purple-600",
  IOR: "bg-rose-600",
  "DSP LAB": "bg-orange-500",
  "WT LAB": "bg-cyan-600",
  "COA LAB": "bg-teal-600",
};

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function TimetableContent({ user }: { user: SessionUser }) {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [teachers, setTeachers] = useState<Array<{ id: number; name: string }>>([]);
  const [slots, setSlots] = useState<TimetableSlotRow[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number>(0);

  // Admin add form
  const [showEditor, setShowEditor] = useState(false);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [periodNumber, setPeriodNumber] = useState(1);
  const [endPeriod, setEndPeriod] = useState(1);
  const [subjectId, setSubjectId] = useState(0);
  const [teacherId, setTeacherId] = useState<string>("");
  const [startTime, setStartTime] = useState("09:15");
  const [endTime, setEndTime] = useState("10:15");
  const [msg, setMsg] = useState("");

  async function loadAll() {
    const [cRes, sRes, uRes, tRes] = await Promise.all([
      fetch("/api/classes"),
      fetch("/api/subjects"),
      fetch("/api/users?role=teacher"),
      fetch("/api/timetable"),
    ]);
    const [cData, sData, uData, tData] = await Promise.all([
      cRes.json(),
      sRes.json(),
      uRes.json(),
      tRes.json(),
    ]);

    const clsList: ClassRow[] = cData.classes || [];
    setClasses(clsList);
    setSubjects(sData.subjects || []);
    setTeachers(uData.users || []);
    setSlots(tData.slots || []);

    setSelectedClassId((prev) => {
      if (prev && clsList.some((c) => c.id === prev)) return prev;
      return user.role === "cr" && user.assigned_class_id
        ? user.assigned_class_id
        : clsList[0]?.id || 0;
    });
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId]
  );

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.class_id === selectedClassId),
    [subjects, selectedClassId]
  );

  useEffect(() => {
    if (classSubjects.length > 0 && !classSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(classSubjects[0].id);
    }
  }, [classSubjects, subjectId]);

  const classSlots = useMemo(
    () => slots.filter((sl) => sl.class_id === selectedClassId),
    [slots, selectedClassId]
  );

  const hasSaturday = classSlots.some((s) => s.day_of_week === 6);
  const visibleDays = hasSaturday ? DAYS : DAYS.slice(0, 5);

  function handlePeriodChange(p: number) {
    setPeriodNumber(p);
    if (endPeriod < p) setEndPeriod(p);
    const ph = PERIOD_HEADERS.find((x) => x.p === p);
    if (ph) {
      setStartTime(ph.start);
      const eh = PERIOD_HEADERS.find((x) => x.p === Math.max(p, endPeriod));
      setEndTime(eh ? eh.end : ph.end);
    }
  }

  function handleEndPeriodChange(ep: number) {
    const validEnd = Math.max(periodNumber, ep);
    setEndPeriod(validEnd);
    const eh = PERIOD_HEADERS.find((x) => x.p === validEnd);
    if (eh) setEndTime(eh.end);
  }

  async function handleAddSlot(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const res = await fetch("/api/timetable", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        class_id: selectedClassId,
        subject_id: subjectId,
        teacher_id: teacherId ? Number(teacherId) : null,
        day_of_week: dayOfWeek,
        period_number: periodNumber,
        end_period: endPeriod,
        start_time: startTime,
        end_time: endTime,
      }),
    });
    if (res.ok) {
      setMsg("Timetable slot saved.");
      loadAll();
    } else {
      const d = await res.json();
      setMsg(d.error || "Failed to save slot.");
    }
  }

  async function handleDeleteSlot(id: number) {
    await fetch(`/api/timetable?id=${id}`, { method: "DELETE" });
    loadAll();
  }

  const todayStr = getTodayStr();
  const canEditTimetable = user.role === "admin" || user.role === "teacher";

  function canAccessSlot(slot: TimetableSlotRow) {
    if (user.role !== "teacher") return true;
    return slot.effective_teacher_id === user.id || slot.subject_teacher_id === user.id;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Class Timetable</h2>
          <p className="text-sm text-slate-500">
            Click any scheduled subject or lab cell to mark today&apos;s attendance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={selectedClassId}
            disabled={user.role === "cr"}
            onChange={(e) => setSelectedClassId(Number(e.target.value))}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 disabled:bg-slate-100"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {canEditTimetable && (
            <button
              type="button"
              onClick={() => setShowEditor((s) => !s)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{showEditor ? "Hide Editor" : "Edit Timetable"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Admin / Faculty Slot Editor */}
      {canEditTimetable && showEditor && (
        <form
          onSubmit={handleAddSlot}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-semibold text-slate-900 text-sm">
              {user.role === "teacher"
                ? "Schedule / Update Your Subject Slot"
                : "Add / Update Timetable Slot"}
            </h3>
            {msg && <span className="text-xs font-semibold text-blue-600">{msg}</span>}
          </div>

          {classSubjects.length === 0 ? (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
              No subjects are assigned to your faculty account for this class yet. Ask Admin to link your subject in Directory &amp; CSV.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {DAYS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>

              <select
                value={periodNumber}
                onChange={(e) => handlePeriodChange(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {PERIOD_HEADERS.map((ph) => (
                  <option key={ph.p} value={ph.p}>
                    Start: {ph.label} ({ph.time})
                  </option>
                ))}
              </select>

              <select
                value={endPeriod}
                onChange={(e) => handleEndPeriodChange(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {PERIOD_HEADERS.filter((ph) => ph.p >= periodNumber).map((ph) => (
                  <option key={ph.p} value={ph.p}>
                    End: {ph.label} ({ph.time})
                  </option>
                ))}
              </select>

              <select
                value={subjectId}
                onChange={(e) => setSubjectId(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {classSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>

              {user.role === "admin" && (
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="">Faculty (Optional / Inherit)</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Save Slot
              </button>
            </div>
          )}
        </form>
      )}

      {/* Matrix Timetable Card */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Navy Banner Header */}
        <div className="bg-[#0f2547] text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-2xl font-extrabold tracking-tight">
              {selectedClass?.name || "E2 CSE-04"}
            </h3>
            <p className="text-xs font-medium tracking-wider text-blue-200 uppercase mt-0.5">
              {selectedClass?.semester || "SEMESTER 2 | A.Y. 2026–27"}
            </p>
          </div>
          <div className="text-sm font-bold tracking-wide text-blue-100">RGUKT NUZVID</div>
        </div>

        {/* Weekly Matrix */}
        <div className="p-4 sm:p-6 overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-2">
            <thead>
              <tr className="bg-slate-100/90 text-slate-700">
                <th className="py-3 px-4 rounded-xl text-xs font-bold tracking-wider uppercase text-center w-32">
                  DAY
                </th>
                {PERIOD_HEADERS.map((ph) => (
                  <th key={ph.p} className="py-2.5 px-2 rounded-xl text-center">
                    <div className="text-xs font-extrabold text-slate-900">{ph.label}</div>
                    <div className="text-[11px] font-medium text-slate-500 tabular-nums">{ph.time}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleDays.map((day) => {
                const daySlots = classSlots.filter((s) => s.day_of_week === day.id);
                const cells: React.ReactNode[] = [];

                let p = 1;
                while (p <= 7) {
                  const slot = daySlots.find((s) => s.period_number === p);
                  if (slot) {
                    const span = Math.max(1, Math.min(7 - p + 1, (slot.end_period ?? p) - p + 1));
                    const code = slot.subject_code || "";
                    const style =
                      SUBJECT_STYLES[code] ||
                      "bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200";

                    const allowed = canAccessSlot(slot);

                    cells.push(
                      <td key={`p-${p}`} colSpan={span} className="align-middle">
                        <div className="relative group">
                          {allowed ? (
                            <Link
                              href={`/attendance?classId=${slot.class_id}&subjectId=${slot.subject_id}&date=${todayStr}&period=${slot.period_number}&hours=${span}&slotId=${slot.id}`}
                              title={`${slot.subject_name}${slot.teacher_name ? ` — ${slot.teacher_name}` : ""} (Click to mark attendance)`}
                              className={`flex items-center justify-center h-11 px-3 rounded-xl border text-xs font-bold tracking-wide transition shadow-2xs ${style}`}
                            >
                              {code}
                            </Link>
                          ) : (
                            <div
                              title={`${slot.subject_name} (Assigned to another faculty)`}
                              className="flex items-center justify-center h-11 px-3 rounded-xl border border-slate-200 bg-slate-100/70 text-slate-400 text-xs font-semibold tracking-wide cursor-not-allowed"
                            >
                              {code}
                            </div>
                          )}
                          {canEditTimetable && showEditor && allowed && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSlot(slot.id)}
                              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white hidden group-hover:flex items-center justify-center shadow cursor-pointer"
                              title="Remove slot"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    );
                    p += span;
                  } else {
                    cells.push(
                      <td key={`p-${p}`} className="align-middle">
                        <div className="flex items-center justify-center h-11 rounded-xl border border-slate-200/80 bg-white text-slate-400 text-sm font-medium">
                          —
                        </div>
                      </td>
                    );
                    p += 1;
                  }
                }

                return (
                  <tr key={day.id}>
                    <td className="align-middle">
                      <div className="flex items-center justify-center h-11 px-3 rounded-xl bg-[#0f2547] text-white text-xs font-bold tracking-wider">
                        {day.label}
                      </div>
                    </td>
                    {cells}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Subject Key */}
        <div className="px-6 py-5 bg-slate-50/70 border-t border-slate-200/80">
          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wider uppercase text-slate-800 mb-3">
            <BookOpen className="w-4 h-4 text-blue-600" />
            <span>Subject Key</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 text-xs">
            {classSubjects.map((sub) => (
              <div key={sub.id} className="flex items-center gap-2.5 text-slate-700">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    DOT_COLORS[sub.code] || "bg-slate-500"
                  }`}
                />
                <span>
                  <strong className="text-slate-900">{sub.code}:</strong> {sub.name}
                  {sub.teacher_name ? ` — ${sub.teacher_name}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TimetablePage() {
  return <AppShell>{({ user }) => <TimetableContent user={user} />}</AppShell>;
}
