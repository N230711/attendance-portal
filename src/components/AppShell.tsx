"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardCheck,
  CalendarDays,
  FileBarChart2,
  Table2,
  MailCheck,
  Bell,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  AlertTriangle,
  CheckCheck,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import LoginView from "./LoginView";

interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  is_read: number;
  created_at: string;
}

interface AppShellProps {
  children: (ctx: {
    user: SessionUser;
    threshold: number;
    institutionName: string;
    refreshAlerts: () => void;
  }) => React.ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [threshold, setThreshold] = useState(75);
  const [institutionName, setInstitutionName] = useState("Academic Attendance Portal");
  const [authChecked, setAuthChecked] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [bellOpen, setBellOpen] = useState(false);
  const [defaultersCount, setDefaultersCount] = useState(0);
  const [pendingBatchesCount, setPendingBatchesCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  async function fetchSession() {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        setAuthChecked(true);
        return;
      }
      const data = await res.json();
      setUser(data.user);
      if (data.settings) {
        setThreshold(data.settings.attendance_threshold);
        setInstitutionName(data.settings.institution_name);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthChecked(true);
    }
  }

  async function fetchAlerts() {
    try {
      const res = await fetch("/api/alerts", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setDefaultersCount(data.defaulters?.length ?? 0);
      setPendingBatchesCount(
        (data.batches ?? []).filter((b: { status: string }) => b.status === "pending").length
      );
      setNotifications(data.notifications ?? []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    fetchSession();

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        fetchSession();
      }
    };
    const handlePopState = () => {
      fetchSession();
    };
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useEffect(() => {
    if (authChecked && !user && pathname !== "/") {
      router.replace("/");
    }
  }, [authChecked, user, pathname, router]);

  useEffect(() => {
    if (user) {
      fetchAlerts();
    }
  }, [user, pathname]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    window.location.replace("/");
  }

  async function markAllRead() {
    await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read" }),
    });
    fetchAlerts();
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7fb]">
        <div className="flex items-center gap-3 text-slate-600 text-sm font-medium">
          <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span>Loading portal...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onSuccess={() => {
          setAuthChecked(false);
          if (pathname !== "/") {
            router.replace("/");
          }
          fetchSession();
        }}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const totalBadge = unreadCount + defaultersCount + (user.role === "admin" ? pendingBatchesCount : 0);

  const navItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["admin", "teacher", "cr"] },
    { href: "/attendance", label: "Mark Attendance", icon: ClipboardCheck, roles: ["admin", "teacher", "cr"] },
    { href: "/timetable", label: "Timetable", icon: CalendarDays, roles: ["admin", "teacher", "cr"] },
    { href: "/register", label: "Subject Register", icon: Table2, roles: ["admin", "teacher", "cr"] },
    { href: "/reports", label: "Reports", icon: FileBarChart2, roles: ["admin", "teacher", "cr"] },
    {
      href: "/alerts",
      label: "Sample Mail & Alerts",
      icon: MailCheck,
      roles: ["admin", "teacher", "cr"],
      badge: defaultersCount,
    },
    { href: "/manage", label: "Directory & CSV", icon: Users, roles: ["admin", "teacher"] },
    { href: "/settings", label: "Settings & SMTP", icon: Settings, roles: ["admin"] },
  ].filter((item) => item.roles.includes(user.role));

  const roleLabels: Record<string, { label: string; style: string }> = {
    admin: { label: "Admin", style: "bg-blue-500/15 text-blue-300 border-blue-400/30" },
    teacher: { label: "Faculty", style: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30" },
    cr: { label: "Class Rep", style: "bg-amber-500/15 text-amber-300 border-amber-400/30" },
  };
  const roleBadge = roleLabels[user.role];

  return (
    <div className="min-h-screen flex bg-[#f4f7fb]">
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-[#0b1120] text-slate-300 flex flex-col border-r border-slate-800/80 transition-transform duration-200 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="px-5 h-16 border-b border-slate-800/80 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl overflow-hidden bg-[#eaedf2] border border-slate-700/60 shrink-0 shadow-sm">
              <img
                src="/logo.jpg"
                alt="Smart Attendance System"
                className="w-full h-full object-cover scale-150"
              />
            </div>
            <div className="leading-tight">
              <div className="font-bold text-white tracking-tight text-sm">Smart Attendance</div>
              <div className="text-[11px] text-slate-400 truncate max-w-[130px]">{institutionName}</div>
            </div>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setMobileOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3.5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition ${
                  active
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                    : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-100"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 text-[11px] font-bold rounded-full tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-white truncate">{user.name}</span>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${roleBadge.style}`}>
                {roleBadge.label}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate font-mono">{user.email}</div>
          </div>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:bg-slate-800 hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg overflow-hidden bg-[#eaedf2] border border-slate-200 shrink-0">
                <img
                  src="/logo.jpg"
                  alt="Smart Attendance System"
                  className="w-full h-full object-cover scale-150"
                />
              </div>
              <span className="text-sm font-semibold text-slate-900">{institutionName}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 relative">
            <button
              onClick={() => setBellOpen((o) => !o)}
              className="relative p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition cursor-pointer"
              title="Alerts & Approvals"
            >
              <Bell className="w-4 h-4" />
              {totalBadge > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {totalBadge}
                </span>
              )}
            </button>

            {bellOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setBellOpen(false)} />
                <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 z-40 overflow-hidden">
                  <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                    <span className="text-sm font-semibold text-slate-900">Alerts</span>
                    <button
                      onClick={markAllRead}
                      className="text-xs text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark read
                    </button>
                  </div>

                  {defaultersCount > 0 && (
                    <Link
                      href="/alerts"
                      onClick={() => setBellOpen(false)}
                      className="block p-3.5 bg-rose-50 hover:bg-rose-100/80 border-b border-rose-100 transition"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-semibold text-rose-900">
                            {defaultersCount} Student{defaultersCount > 1 ? "s" : ""} Below {threshold}%
                          </div>
                          <div className="text-xs text-rose-700 mt-0.5">
                            Open Sample Mail & Admin Approval queue →
                          </div>
                        </div>
                      </div>
                    </Link>
                  )}

                  {user.role === "admin" && pendingBatchesCount > 0 && (
                    <Link
                      href="/alerts"
                      onClick={() => setBellOpen(false)}
                      className="block p-3.5 bg-amber-50 hover:bg-amber-100/80 border-b border-amber-100 transition"
                    >
                      <div className="text-xs font-semibold text-amber-900">
                        {pendingBatchesCount} Email Batch{pendingBatchesCount > 1 ? "es" : ""} Awaiting Admin Approval
                      </div>
                    </Link>
                  )}

                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">All caught up.</div>
                    ) : (
                      notifications.slice(0, 6).map((n) => (
                        <div key={n.id} className={`p-3.5 text-xs ${n.is_read ? "bg-white" : "bg-blue-50/40"}`}>
                          <div className="font-semibold text-slate-800">{n.title}</div>
                          <p className="text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <Link
                    href="/alerts"
                    onClick={() => setBellOpen(false)}
                    className="block p-2.5 text-center text-xs font-semibold text-blue-600 hover:bg-slate-50 border-t border-slate-100"
                  >
                    Open Sample Mail & Alerts →
                  </Link>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {children({ user, threshold, institutionName, refreshAlerts: fetchAlerts })}
        </main>
      </div>
    </div>
  );
}
