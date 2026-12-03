"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  TrendingUp,
  AlertTriangle,
  Clock,
  ArrowRight,
  CheckCircle2,
  Lock,
  BookOpen,
  Calendar,
} from "lucide-react";
import AppShell from "@/components/AppShell";

interface DashboardData {
  todayDate: string;
  isSundayFallback: boolean;
  dayOfWeek: number;
  threshold: number;
  stats: {
    totalStudents: number;
    overallPercentage: number;
    defaultersCount: number;
    pendingReviewsCount: number;
    totalSubjects: number;
  };
  todayTimetable: Array<{
    id: number;
    class_id: number;
    class_name: string;
    subject_id: number;
    subject_code: string;
    subject_name: string;
    teacher_name: string | null;
    period_number: number;
    end_period?: number | null;
    start_time: string;
    end_time: string;
    room: string | null;
    session_id: number | null;
    session_status: string | null;
  }>;
  trend: Array<{ date: string; percentage: number; present: number; total: number }>;
  subjectBreakdown: Array<{
    subject_id: number;
    subject_code: string;
    subject_name: string;
    class_id: number;
    class_name: string;
    teacher_name: string | null;
    total_sessions: number;
    percentage: number;
  }>;
  topDefaulters: Array<{
    student_id: number;
    roll_number: string;
    student_name: string;
    class_name: string;
    present_count: number;
    total_sessions: number;
    percentage: number;
  }>;
}

const DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function DashboardContent({ userRole }: { userRole: string }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Attendance Overview</h2>
          <p className="text-sm text-slate-500">
            {data.isSundayFallback
              ? `Today is Sunday — showing ${DAY_NAMES[data.dayOfWeek]}'s upcoming timetable preview`
              : `${DAY_NAMES[data.dayOfWeek]}, ${data.todayDate}`}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/register"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition"
          >
            Subject Register
          </Link>
          <Link
            href="/attendance"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-sm shadow-blue-600/20 transition"
          >
            <span>Mark Attendance</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>Overall Attendance</span>
            <span className="p-2 rounded-lg bg-blue-50 text-blue-600">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-bold text-slate-900 tabular-nums">{data.stats.overallPercentage}%</div>
          <div className="text-xs text-slate-500 mt-1">{data.stats.totalSubjects} active subjects</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>Enrolled Students</span>
            <span className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-bold text-slate-900 tabular-nums">{data.stats.totalStudents}</div>
          <div className="text-xs text-slate-500 mt-1">Active in current scope</div>
        </div>

        <Link
          href="/alerts"
          className="bg-white rounded-2xl border border-slate-200 hover:border-rose-300 p-5 shadow-xs transition group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>Below {data.threshold}% Threshold</span>
            <span className="p-2 rounded-lg bg-rose-50 text-rose-600 group-hover:bg-rose-100">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-bold text-rose-600 tabular-nums">{data.stats.defaultersCount}</div>
          <div className="text-xs text-rose-600/80 mt-1 font-medium">View defaulters &amp; alerts →</div>
        </Link>

        <Link
          href="/attendance"
          className="bg-white rounded-2xl border border-slate-200 hover:border-amber-300 p-5 shadow-xs transition group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>CR Pending Review</span>
            <span className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="text-3xl font-bold text-amber-600 tabular-nums">{data.stats.pendingReviewsCount}</div>
          <div className="text-xs text-slate-500 mt-1">
            {userRole === "cr" ? "Submitted & locked by CR" : "Awaiting verification"}
          </div>
        </Link>
      </div>

      {/* Today's Timetable & Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <h3 className="font-semibold text-slate-900">
                {data.isSundayFallback ? "Monday Timetable Preview" : "Today's Scheduled Periods"}
              </h3>
            </div>
            <Link href="/timetable" className="text-xs font-semibold text-blue-600 hover:underline">
              Full Timetable →
            </Link>
          </div>

          {data.todayTimetable.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No timetable periods scheduled for {DAY_NAMES[data.dayOfWeek]}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.todayTimetable.map((slot) => {
                const span =
                  slot.end_period && slot.end_period > slot.period_number
                    ? slot.end_period - slot.period_number + 1
                    : 1;
                const periodBadge =
                  span > 1 ? `P${slot.period_number}–P${slot.end_period}` : `P${slot.period_number}`;

                const statusBadge =
                  slot.session_status === "approved" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  ) : slot.session_status === "submitted" ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                      <Lock className="w-3.5 h-3.5" />
                      CR Submitted
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                      Pending
                    </span>
                  );

                return (
                  <div
                    key={slot.id}
                    className="p-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                          {periodBadge} • {slot.start_time}–{slot.end_time}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">{slot.class_name}</span>
                      </div>
                      <div className="font-semibold text-slate-900 text-sm">
                        {slot.subject_code} — {slot.subject_name}
                      </div>
                      {slot.teacher_name && (
                        <div className="text-xs text-slate-500">Faculty: {slot.teacher_name}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-3 self-start sm:self-center">
                      {statusBadge}
                      <Link
                        href={`/attendance?classId=${slot.class_id}&subjectId=${slot.subject_id}&date=${data.todayDate}&period=${slot.period_number}&hours=${span}&slotId=${slot.id}`}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition"
                      >
                        {slot.session_id ? "Open" : "Mark"}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Daily Trend */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col">
          <h3 className="font-semibold text-slate-900 mb-1">Recent Daily Trend</h3>
          <p className="text-xs text-slate-500 mb-5">Attendance % over recent class days</p>

          {data.trend.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              No attendance sessions recorded yet.
            </div>
          ) : (
            <div className="flex-1 flex items-end gap-2 min-h-[180px] pt-4">
              {data.trend.map((day) => {
                const below = day.percentage < data.threshold;
                return (
                  <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 group">
                    <span className="text-[10px] font-semibold text-slate-600 opacity-80 group-hover:opacity-100">
                      {Math.round(day.percentage)}%
                    </span>
                    <div className="w-full bg-slate-100 rounded-t-lg h-36 flex items-end overflow-hidden">
                      <div
                        className={`w-full rounded-t-lg transition-all ${
                          below ? "bg-rose-500" : "bg-blue-600"
                        }`}
                        style={{ height: `${Math.max(8, day.percentage)}%` }}
                        title={`${day.date}: ${day.present}/${day.total} (${day.percentage}%)`}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">{day.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Clean Subject-wise Attendance Table + Top Defaulters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Clean Subject-wise Attendance */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <h3 className="font-semibold text-slate-900">Subject-wise Attendance</h3>
            </div>
            <Link href="/register" className="text-xs font-semibold text-blue-600 hover:underline">
              Open Register →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5 text-center">Hours</th>
                  <th className="px-4 py-2.5 text-right">Attendance</th>
                  <th className="px-4 py-2.5 text-right">Register</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.subjectBreakdown.map((sub) => (
                  <tr key={sub.subject_id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <span className="font-mono font-bold text-slate-900">{sub.subject_code}</span>
                      <div className="text-slate-500 truncate max-w-[200px]">{sub.subject_name}</div>
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono text-slate-700 tabular-nums">
                      {sub.total_sessions}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {sub.total_sessions === 0 ? (
                        <span className="text-slate-400">No classes yet</span>
                      ) : (
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold tabular-nums ${
                            sub.percentage < data.threshold
                              ? "bg-rose-50 text-rose-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {sub.percentage}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/register?classId=${sub.class_id}&subjectId=${sub.subject_id}`}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Attendance Defaulters */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <h3 className="font-semibold text-slate-900">
                Students Below {data.threshold}% Threshold
              </h3>
            </div>
            <Link href="/alerts" className="text-xs font-semibold text-rose-600 hover:underline">
              Manage Alerts →
            </Link>
          </div>

          {data.topDefaulters.length === 0 ? (
            <div className="p-6 text-center text-sm text-emerald-700 bg-emerald-50 rounded-xl">
              No students below {data.threshold}% right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.topDefaulters.map((st) => (
                <div key={st.student_id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {st.student_name}{" "}
                      <span className="text-xs font-mono text-slate-500">({st.roll_number})</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate">{st.class_name}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-rose-600 tabular-nums">{st.percentage}%</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {st.present_count}/{st.total_sessions} hrs
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return <AppShell>{({ user }) => <DashboardContent userRole={user.role} />}</AppShell>;
}
