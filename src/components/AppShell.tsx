import clsx from "clsx";
import {
  Bell,
  CreditCard,
  Film,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  User as UserIcon,
  Users,
  X,
  Wallet,
  ListVideo,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { api, type Notification } from "../lib/api";
import { relativeTime } from "../lib/format";
import { LoadingPage } from "./ui";
import { SiteFooter } from "./SiteFooter";

const creatorNav = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/new", label: "New edit", icon: Plus },
  { to: "/app/jobs", label: "My edits", icon: ListVideo },
  { to: "/app/payments", label: "Plans & payments", icon: Wallet },
  { to: "/app/profile", label: "Profile", icon: UserIcon },
];

const adminNav = [
  { to: "/admin", label: "Overview", icon: ShieldCheck, end: true },
  { to: "/admin/payments", label: "Payments", icon: CreditCard },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/jobs", label: "Jobs & usage", icon: Film },
  { to: "/admin/settings", label: "Settings", icon: Settings },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="group flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-brand-sweep text-ink-950 shadow-glow">
        <Film className="h-5 w-5" strokeWidth={2.4} />
      </span>
      <span className={clsx("font-display leading-tight", compact ? "text-sm" : "text-[15px]")}>
        <span className="block font-semibold tracking-tight text-white">India Short</span>
        <span className="block text-xs font-medium text-saffron-400">Editor Guru</span>
      </span>
    </Link>
  );
}

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ notifications: Notification[] }>("/api/notifications");
      setItems(res.notifications);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void load();
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open, load]);

  const unread = items.filter((n) => !n.read_at).length;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-slate-300 transition hover:text-white"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-chai-500 px-1 text-[10px] font-bold text-white">
            {unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/10 bg-ink-900 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
            <p className="text-sm font-semibold text-white">Notifications</p>
            <button
              className="text-xs text-saffron-400 hover:underline"
              onClick={async () => {
                await api.post("/api/notifications/read-all");
                void load();
              }}
            >
              Mark all read
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {loading && !items.length ? (
              <p className="p-4 text-sm text-slate-400">Loading…</p>
            ) : items.length === 0 ? (
              <p className="p-4 text-sm text-slate-400">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <div
                  key={n.id}
                  className={clsx(
                    "border-b border-white/5 px-4 py-3 text-sm last:border-0",
                    !n.read_at && "bg-saffron-500/[0.04]",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-white">{n.title}</p>
                    <span className="shrink-0 text-[10px] text-slate-500">{relativeTime(n.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{n.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AppShell() {
  const { user, admin, loading, logout, verificationPending } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const isAdminArea = location.pathname.startsWith("/admin");

  useEffect(() => setMobileOpen(false), [location.pathname]);

  if (loading) return <LoadingPage label="Checking your session" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const nav = isAdminArea ? adminNav : creatorNav;
  const sidebar = (
    <div className="flex h-full flex-col gap-6">
      <div className="px-1">
        <Brand />
      </div>
      <nav className="space-y-1">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={"end" in item ? (item as any).end : false}
            className={({ isActive }) =>
              clsx(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition",
                isActive
                  ? "bg-white/[0.08] font-medium text-white"
                  : "text-slate-400 hover:bg-white/[0.04] hover:text-white",
              )
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-2">
        {admin ? (
          <Link
            to={isAdminArea ? "/app" : "/admin"}
            className="flex items-center gap-3 rounded-xl border border-saffron-500/20 bg-saffron-500/[0.06] px-3 py-2.5 text-sm text-saffron-300 transition hover:bg-saffron-500/10"
          >
            <ShieldCheck className="h-4 w-4" />
            {isAdminArea ? "Creator dashboard" : "Admin dashboard"}
          </Link>
        ) : null}
        <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
          <p className="truncate text-xs font-medium text-white">{user.full_name || user.email}</p>
          <p className="truncate text-[11px] text-slate-500">{user.email}</p>
          <button
            onClick={() => void logout()}
            className="mt-2 flex items-center gap-1.5 text-xs text-slate-400 hover:text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-white/5 bg-ink-950/80 p-4 backdrop-blur-xl lg:block">
        {sidebar}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 border-r border-white/10 bg-ink-950 p-4">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-white/10"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:px-6">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-white/10 p-2.5 text-slate-300 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="lg:hidden">
              <Brand compact />
            </div>
            <div className="hidden items-center gap-2 text-sm text-slate-400 lg:flex">
              <span className="font-medium text-white">{isAdminArea ? "Admin" : "Creator studio"}</span>
              {isAdminArea ? (
                <span className="rounded-full border border-saffron-500/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-saffron-400">
                  Authorized
                </span>
              ) : null}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <NotificationBell />
              {!isAdminArea ? (
                <Link
                  to="/app/new"
                  className="hidden items-center gap-1.5 rounded-xl bg-brand-sweep px-3 py-2.5 text-xs font-semibold text-ink-950 sm:flex"
                >
                  <Plus className="h-3.5 w-3.5" /> New edit
                </Link>
              ) : null}
            </div>
          </div>
          {verificationPending ? (
            <Link
              to="/verify-email"
              className="block bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-200 hover:bg-amber-500/15"
            >
              Verify your email to unlock admin eligibility and account recovery → 
            </Link>
          ) : null}
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">
          <Outlet />
        </main>

        <SiteFooter className="mb-16 lg:mb-0" />
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <div className="grid grid-cols-4">
          {(isAdminArea ? adminNav.slice(0, 4) : creatorNav.slice(0, 4)).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={"end" in item ? (item as any).end : false}
              className={({ isActive }) =>
                clsx(
                  "flex flex-col items-center gap-1 py-2.5 text-[10px]",
                  isActive ? "text-saffron-400" : "text-slate-500",
                )
              }
            >
              <item.icon className="h-4.5 w-4.5 h-5 w-5" />
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { admin, loading } = useAuth();
  if (loading) return <LoadingPage label="Verifying admin access" />;
  if (!admin) {
    return (
      <div className="card mx-auto mt-10 max-w-lg p-6 text-center">
        <ShieldCheck className="mx-auto h-8 w-8 text-saffron-500" />
        <h2 className="mt-3 text-lg font-semibold">Admin access required</h2>
        <p className="mt-1 text-sm text-slate-400">
          This area is restricted to server-verified admin accounts. If you believe you should have access,
          sign in with the allowlisted operator email and verify it.
        </p>
        <Link to="/app" className="mt-4 inline-block text-sm text-saffron-400 hover:underline">
          Back to your studio
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
