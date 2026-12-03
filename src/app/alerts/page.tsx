"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Mail,
  Send,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Clock,
  Save,
  Eye,
  Settings as SettingsIcon,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import type { SessionUser } from "@/lib/types";

interface Defaulter {
  student_id: number;
  roll_number: string;
  student_name: string;
  email: string | null;
  class_name: string;
  present_count: number;
  total_sessions: number;
  percentage: number;
}

interface ApprovalBatch {
  id: number;
  status: "pending" | "approved" | "rejected";
  requested_by_name: string | null;
  approved_by_name: string | null;
  student_ids_json: string;
  include_parents: number;
  subject_template: string;
  body_template: string;
  total_recipients: number;
  sent_count: number;
  simulated_count: number;
  failed_count: number;
  created_at: string;
  reviewed_at: string | null;
}

interface EmailLog {
  id: number;
  recipient_email: string;
  recipient_type: string;
  student_name: string | null;
  roll_number: string | null;
  subject: string;
  status: string;
  created_at: string;
}

function AlertsContent({ user, refreshAlerts }: { user: SessionUser; refreshAlerts: () => void }) {
  const [threshold, setThreshold] = useState(75);
  const [institutionName, setInstitutionName] = useState("Academic Attendance Portal");
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  const [defaulters, setDefaulters] = useState<Defaulter[]>([]);
  const [batches, setBatches] = useState<ApprovalBatch[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);

  const [tplSubject, setTplSubject] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function loadAll() {
    const res = await fetch("/api/alerts", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setThreshold(data.threshold);
    setInstitutionName(data.institutionName || "Academic Attendance Portal");
    setSmtpConfigured(data.smtpConfigured);
    setDefaulters(data.defaulters || []);
    setBatches(data.batches || []);
    setEmailLogs(data.emailLogs || []);
    if (data.emailTemplate) {
      setTplSubject((prev) => prev || data.emailTemplate.subject);
      setTplBody((prev) => prev || data.emailTemplate.body);
    }
    setSelectedIds((data.defaulters || []).map((d: Defaulter) => d.student_id));
  }

  useEffect(() => {
    loadAll();
  }, []);

  const sampleStudent: Defaulter = useMemo(
    () =>
      defaulters[0] || {
        student_id: 0,
        roll_number: "CSE2303",
        student_name: "Sample Student",
        email: "student@institution.edu",
        class_name: "E2 CSE-04",
        present_count: 10,
        total_sessions: 16,
        percentage: 62.5,
      },
    [defaulters]
  );

  function fillPreview(template: string) {
    return template
      .replaceAll("{{institution_name}}", institutionName)
      .replaceAll("{{recipient_label}}", sampleStudent.student_name)
      .replaceAll("{{student_name}}", sampleStudent.student_name)
      .replaceAll("{{roll_number}}", sampleStudent.roll_number)
      .replaceAll("{{class_name}}", sampleStudent.class_name)
      .replaceAll("{{percentage}}", String(sampleStudent.percentage))
      .replaceAll("{{attended}}", String(sampleStudent.present_count))
      .replaceAll("{{total}}", String(sampleStudent.total_sessions))
      .replaceAll("{{threshold}}", String(threshold));
  }

  function toggleStudent(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function saveTemplate() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_template", subject: tplSubject, body: tplBody }),
      });
      const d = await res.json();
      setMsg(res.ok ? { type: "ok", text: "Sample mail template saved." } : { type: "err", text: d.error });
    } finally {
      setBusy(false);
    }
  }

  async function queueForApproval() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_approval",
          studentIds: selectedIds,
          includeParents: false,
          subject: tplSubject,
          body: tplBody,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        setMsg({
          type: "ok",
          text: "Batch queued for Admin approval. Emails will only be sent once Admin approves.",
        });
        await loadAll();
        refreshAlerts();
      } else {
        setMsg({ type: "err", text: d.error || "Could not create request." });
      }
    } finally {
      setBusy(false);
    }
  }

  async function approveBatch(batchId?: number) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          batchId
            ? { action: "approve_and_send", batchId }
            : {
                action: "approve_and_send",
                studentIds: selectedIds,
                includeParents: false,
                subject: tplSubject,
                body: tplBody,
              }
        ),
      });
      const d = await res.json();
      if (res.ok) {
        setMsg({
          type: "ok",
          text: d.smtpConfigured
            ? `Admin approved! Sent ${d.sentCount} email(s) to below-${threshold}% students (${d.failedCount} failed).`
            : `Admin approved! Logged ${d.simulatedCount} warning email(s) in Preview Mode (configure SMTP in Settings for live delivery).`,
        });
        await loadAll();
        refreshAlerts();
      } else {
        setMsg({ type: "err", text: d.error || "Approval failed." });
      }
    } finally {
      setBusy(false);
    }
  }

  async function rejectBatch(batchId: number) {
    setBusy(true);
    await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reject_batch", batchId }),
    });
    await loadAll();
    refreshAlerts();
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Sample Mail &amp; Admin-Approved Alerts
          </h2>
          <p className="text-sm text-slate-500">
            Only students below <span className="font-semibold text-rose-600">{threshold}%</span> are eligible, and emails dispatch strictly after <span className="font-semibold text-slate-800">Admin approval</span>.
          </p>
        </div>

        {user.role === "admin" && (
          <Link
            href="/settings"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <SettingsIcon className="w-4 h-4 text-blue-600" />
            <span>{smtpConfigured ? "SMTP Connected" : "Configure SMTP"}</span>
          </Link>
        )}
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-xl text-sm border font-medium ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Sample Mail Builder & Live Preview */}
      {user.role !== "cr" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-600" />
                Sample Mail Template
              </h3>
              {user.role === "admin" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Template
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Email Subject
              </label>
              <input
                value={tplSubject}
                disabled={user.role !== "admin"}
                onChange={(e) => setTplSubject(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                Email Body
              </label>
              <textarea
                rows={8}
                value={tplBody}
                disabled={user.role !== "admin"}
                onChange={(e) => setTplBody(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-300 text-xs font-mono leading-relaxed disabled:bg-slate-50"
              />
            </div>

            <p className="text-[11px] text-slate-400">
              Variables: <code>{"{{student_name}}"}</code>, <code>{"{{roll_number}}"}</code>,{" "}
              <code>{"{{percentage}}"}</code>, <code>{"{{attended}}"}</code>, <code>{"{{total}}"}</code>,{" "}
              <code>{"{{threshold}}"}</code>
            </p>
          </div>

          {/* Live Rendered Sample Mail Preview */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
                <Eye className="w-4 h-4 text-blue-600" />
                Live Sample Mail Preview
              </h3>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                {sampleStudent.roll_number} ({sampleStudent.percentage}%)
              </span>
            </div>

            <div className="space-y-2 text-xs text-slate-600 mb-3">
              <div>
                <span className="font-semibold text-slate-800">To:</span>{" "}
                <span className="font-mono">{sampleStudent.email || "student@institution.edu"}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">Subject:</span>{" "}
                <span className="text-slate-900 font-medium">{fillPreview(tplSubject)}</span>
              </div>
            </div>

            <pre className="flex-1 bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
              {fillPreview(tplBody)}
            </pre>
          </div>
        </div>
      )}

      {/* Students Below 75% */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <h3 className="font-semibold text-slate-900 text-sm">
              Eligible Students Below {threshold}% ({defaulters.length})
            </h3>
          </div>

          {user.role !== "cr" && defaulters.length > 0 && (
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                disabled={busy || selectedIds.length === 0}
                onClick={queueForApproval}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Clock className="w-3.5 h-3.5" />
                Queue for Admin Approval ({selectedIds.length})
              </button>

              {user.role === "admin" && (
                <button
                  type="button"
                  disabled={busy || selectedIds.length === 0}
                  onClick={() => approveBatch()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Approve &amp; Send Now ({selectedIds.length})
                </button>
              )}
            </div>
          )}
        </div>

        {defaulters.length === 0 ? (
          <div className="p-8 text-center text-sm text-emerald-700 flex flex-col items-center gap-2">
            <CheckCircle2 className="w-6 h-6" />
            <span>No students are below {threshold}%. No emails will be sent.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  {user.role !== "cr" && <th className="px-4 py-3 w-10">Sel</th>}
                  <th className="px-4 py-3">ID Number</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Student Email</th>
                  <th className="px-4 py-3 text-right">Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {defaulters.map((d) => (
                  <tr key={d.student_id} className="hover:bg-rose-50/30">
                    {user.role !== "cr" && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(d.student_id)}
                          onChange={() => toggleStudent(d.student_id)}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-mono text-xs">{d.roll_number}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{d.student_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{d.class_name}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600">
                      {d.email || "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className="font-bold text-rose-600">{d.percentage}%</span>
                      <div className="text-[11px] text-slate-500">
                        {d.present_count}/{d.total_sessions}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Approval Queue */}
      {user.role !== "cr" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <h3 className="font-semibold text-slate-900 text-sm">Admin Approval Queue</h3>
          </div>
          {batches.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No email approval batches yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">
                        Batch #{b.id} • {b.total_recipients} student(s) below {threshold}%
                      </span>
                      {b.status === "pending" && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                          Awaiting Admin Approval
                        </span>
                      )}
                      {b.status === "approved" && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                          Approved &amp; Processed ({b.sent_count} sent, {b.simulated_count} preview)
                        </span>
                      )}
                      {b.status === "rejected" && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800">
                          Rejected
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Requested by {b.requested_by_name || "Staff"} •{" "}
                      {b.approved_by_name ? `Reviewed by ${b.approved_by_name}` : "Pending review"}
                    </div>
                  </div>

                  {b.status === "pending" && user.role === "admin" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => approveBatch(b.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Send
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => rejectBatch(b.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Email Dispatch Audit Log */}
      {user.role !== "cr" && emailLogs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center gap-2">
            <Mail className="w-4 h-4 text-blue-600" />
            <h3 className="font-semibold text-slate-900 text-sm">Approved Email Dispatch Log</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Recipient</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emailLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-700">{log.recipient_email}</td>
                    <td className="px-4 py-2.5 uppercase text-slate-500">{log.recipient_type}</td>
                    <td className="px-4 py-2.5 text-slate-800">{log.student_name || "—"}</td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate">{log.subject}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          log.status === "sent"
                            ? "bg-emerald-100 text-emerald-700"
                            : log.status === "simulated"
                            ? "bg-blue-100 text-blue-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {log.status}
                      </span>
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

export default function AlertsPage() {
  return (
    <AppShell>
      {({ user, refreshAlerts }) => <AlertsContent user={user} refreshAlerts={refreshAlerts} />}
    </AppShell>
  );
}
