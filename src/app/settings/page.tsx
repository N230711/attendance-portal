"use client";

import { useEffect, useState } from "react";
import { Save, Shield, Mail } from "lucide-react";
import AppShell from "@/components/AppShell";
import type { SessionUser } from "@/lib/types";

function SettingsContent({ user }: { user: SessionUser }) {
  const [institutionName, setInstitutionName] = useState("");
  const [threshold, setThreshold] = useState(75);
  const [crLock, setCrLock] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);

  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [smtpSecure, setSmtpSecure] = useState(false);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        const s = d.settings;
        if (!s) return;
        setInstitutionName(s.institution_name || "");
        setThreshold(s.attendance_threshold ?? 75);
        setCrLock(Boolean(s.cr_lock_after_submit));
        setEmailEnabled(Boolean(s.email_alerts_enabled));
        setSmtpHost(s.smtp_host || "");
        setSmtpPort(s.smtp_port ?? 587);
        setSmtpUser(s.smtp_user || "");
        setSmtpPass(s.smtp_pass || "");
        setSmtpFrom(s.smtp_from || "");
        setSmtpSecure(Boolean(s.smtp_secure));
      });
  }, []);

  if (user.role !== "admin") {
    return (
      <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-sm text-slate-600">
        Only Admins can configure institutional thresholds and SMTP settings.
      </div>
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          institution_name: institutionName,
          attendance_threshold: threshold,
          cr_lock_after_submit: crLock,
          email_alerts_enabled: emailEnabled,
          smtp_host: smtpHost,
          smtp_port: smtpPort,
          smtp_user: smtpUser,
          smtp_pass: smtpPass,
          smtp_from: smtpFrom,
          smtp_secure: smtpSecure,
        }),
      });
      if (res.ok) {
        setMsg("Settings saved! Refreshing portal state...");
        window.location.reload();
      } else {
        setMsg("Failed to save settings.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Portal Settings & SMTP</h2>
        <p className="text-sm text-slate-500">
          Configure minimum attendance threshold, CR submission lock rules, and outgoing SMTP email alerts.
        </p>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          {msg}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-600" />
          Attendance Policy & CR Workflow
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Institution Name</label>
            <input
              required
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Minimum Attendance Threshold (%)
            </label>
            <input
              type="number"
              min={1}
              max={100}
              required
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={crLock}
            onChange={(e) => setCrLock(e.target.checked)}
          />
          <span>Lock attendance for Class Representative (CR) immediately after submission</span>
        </label>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => setEmailEnabled(e.target.checked)}
          />
          <span>Enable low-attendance email alerts to students</span>
        </label>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <h3 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
          <Mail className="w-4 h-4 text-blue-600" />
          SMTP Mail Server Configuration
        </h3>
        <p className="text-xs text-slate-500">
          Leave SMTP Host blank to use safe Preview/Simulation Mode. Enter Gmail, Outlook, or institutional SMTP details to send real emails.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">SMTP Host</label>
            <input
              placeholder="smtp.gmail.com"
              value={smtpHost}
              onChange={(e) => setSmtpHost(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">SMTP Port</label>
            <input
              type="number"
              value={smtpPort}
              onChange={(e) => setSmtpPort(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">SMTP Username</label>
            <input
              placeholder="attendance@college.edu"
              value={smtpUser}
              onChange={(e) => setSmtpUser(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">SMTP Password / App Password</label>
            <input
              type="password"
              value={smtpPass}
              onChange={(e) => setSmtpPass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">From Address</label>
            <input
              placeholder="attendance@horizon.edu"
              value={smtpFrom}
              onChange={(e) => setSmtpFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={smtpSecure}
                onChange={(e) => setSmtpSecure(e.target.checked)}
              />
              <span>Use SSL/TLS (Port 465)</span>
            </label>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
      >
        <Save className="w-4 h-4" />
        <span>{saving ? "Saving..." : "Save Configuration"}</span>
      </button>
    </form>
  );
}

export default function SettingsPage() {
  return <AppShell>{({ user }) => <SettingsContent user={user} />}</AppShell>;
}
