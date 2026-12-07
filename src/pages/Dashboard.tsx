import {
  ArrowRight,
  CalendarClock,
  CircleAlert,
  Clock,
  Film,
  Plus,
  Sparkles,
  Upload,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  LinkButton,
  LoadingPage,
  ProgressBar,
  SectionTitle,
  Stat,
} from "../components/ui";
import { api, type Entitlement, type JobSummary, type PaymentRequest, type Subscription, type User } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate, formatDateShort, inr, planDuration, statusLabel, statusTone } from "../lib/format";

type DashboardResponse = {
  user: User;
  entitlement: Entitlement;
  jobs: JobSummary[];
  purchases: Subscription[];
  payments: PaymentRequest[];
  unread_notifications: number;
};

type Capabilities = {
  rendering: { ready: boolean; detail: string };
  ai: { primary_configured: boolean; fallback_configured: boolean; detail: string };
};

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<DashboardResponse>("/api/dashboard"),
      api.get<Capabilities>("/api/capabilities").catch(() => null),
    ])
      .then(([d, c]) => {
        setData(d);
        setCaps(c);
      })
      .catch((e) => setError(e?.message ?? "Failed to load dashboard"));
  }, []);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <LoadingPage label="Loading your studio" />;

  const ent = data.entitlement;
  const plan = ent.subscription?.plan;
  const pendingPayment = data.payments.find((p) => p.status === "pending");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-saffron-500">Creator studio</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">
            Namaste{user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""} 👋
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Upload a source video, tune the style, and let the studio handle the cut.
          </p>
        </div>
        <LinkButton to="/app/new" icon={ArrowRight}>New edit</LinkButton>
      </div>

      {caps && (!caps.rendering.ready || !caps.ai.primary_configured) ? (
        <Alert
          tone="warning"
          title="Processing setup required on this deployment"
        >
          <p>
            {!caps.rendering.ready
              ? "FFmpeg is not installed on the server yet, so renders will be queued as “processing setup required”."
              : ""}
            {!caps.rendering.ready && !caps.ai.primary_configured ? " " : ""}
            {!caps.ai.primary_configured
              ? "AI provider keys (OpenAI primary / Gemini fallback) are not configured. Jobs are retained and credits are refunded automatically until setup is complete."
              : ""}
          </p>
          <p className="mt-1 text-xs opacity-80">An admin can finish both from Admin → Settings.</p>
        </Alert>
      ) : null}

      {pendingPayment ? (
        <Alert tone="info" title="Payment submitted — waiting for admin approval">
          {pendingPayment.plan_name ?? pendingPayment.plan_code} · {inr(pendingPayment.amount_inr)} · UTR{" "}
          {pendingPayment.utr}. Your paid quota activates only after approval.
          <Link to="/app/payments" className="ml-1 underline">View status</Link>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Plan"
          value={plan ? plan.name : ent.free_credit_available ? "Free edit" : "No active plan"}
          hint={plan ? `Active until ${formatDateShort(ent.expires_at)}` : ent.free_credit_available ? "1 lifetime edit" : "Buy a plan to continue"}
          icon={Sparkles}
        />
        <Stat
          label="Credits left"
          value={plan ? (plan.unlimited ? "Unlimited" : ent.remaining ?? 0) : ent.free_credit_available ? "1" : "0"}
          hint={
            plan?.unlimited
              ? `Fair use: ${ent.daily_remaining ?? "—"} left today`
              : plan
                ? `${plan.quota_total ?? 0} total · ${ent.subscription?.credits_used ?? 0} used`
                : "One-time free credit"
          }
          icon={Film}
          accent="mint"
        />
        <Stat
          label="Resets"
          value={ent.resets_at ? formatDateShort(ent.resets_at) : "—"}
          hint={ent.resets_at ? "Next daily window (IST)" : "No daily window on this plan"}
          icon={CalendarClock}
          accent="violet"
        />
        <Stat
          label="My edits"
          value={data.jobs.length}
          hint="Recent jobs shown below"
          icon={Upload}
          accent="saffron"
        />
      </div>

      {!ent.allowed ? (
        <Card className="border-saffron-500/25 bg-saffron-500/[0.04]">
          <div className="flex flex-wrap items-center gap-4">
            <CircleAlert className="h-6 w-6 shrink-0 text-saffron-400" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-white">{ent.reason ?? "No editing credits available"}</p>
              <p className="mt-0.5 text-sm text-slate-400">
                Plans start at ₹1 for a day. Pay by UPI and an admin approves your request.
              </p>
            </div>
            <LinkButton to="/app/payments" size="sm" icon={Wallet}>Choose a plan</LinkButton>
          </div>
        </Card>
      ) : null}

      <section>
        <SectionTitle
          eyebrow="Recent work"
          title="Your editing jobs"
          subtitle="Every output is a real render. Status updates as the worker progresses."
          right={<Link to="/app/jobs" className="text-sm text-saffron-400 hover:underline">View all</Link>}
        />
        {data.jobs.length === 0 ? (
          <EmptyState
            icon={Film}
            title="No edits yet"
            description="Upload your first video — the free credit covers one source video with up to 4 output versions."
            action={<LinkButton to="/app/new" size="sm" icon={Plus}>Create your first edit</LinkButton>}
          />
        ) : (
          <div className="space-y-2">
            {data.jobs.map((job) => (
              <Link
                key={job.id}
                to={`/app/jobs/${job.id}`}
                className="card flex items-center gap-3 p-3.5 transition hover:border-saffron-500/25 md:p-4"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-saffron-400">
                  <Film className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-white">{job.original_name}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusTone[job.status]}`}>
                      {statusLabel[job.status]}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {job.category} · {job.aspect_ratio} · {job.requested_versions} version
                    {job.requested_versions === 1 ? "" : "s"} · {formatDate(job.created_at)}
                  </p>
                  {["queued", "analyzing", "planning", "rendering"].includes(job.status) ? (
                    <ProgressBar value={job.progress} className="mt-2 h-1" />
                  ) : null}
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-600" />
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Plan details</h3>
            <Link to="/app/payments" className="text-xs text-saffron-400 hover:underline">Manage</Link>
          </div>
          {ent.subscription && plan ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-slate-400">Plan</span><span className="font-medium">{plan.name}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Validity</span><span>{planDuration(plan.duration_hours)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Started</span><span>{formatDate(ent.subscription.started_at)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Expires</span><span>{formatDate(ent.subscription.expires_at)}</span></div>
              <div className="flex justify-between">
                <span className="text-slate-400">Credits</span>
                <span>
                  {plan.unlimited ? "Unlimited (fair use)" : `${ent.remaining} of ${plan.quota_total} left`}
                </span>
              </div>
              {ent.resets_at ? (
                <div className="flex justify-between"><span className="text-slate-400">Next reset</span><span>{formatDate(ent.resets_at)}</span></div>
              ) : null}
            </div>
          ) : (
            <div className="text-sm text-slate-400">
              No active subscription. {ent.free_credit_available ? "Your free edit is still unused." : "Buy a plan to keep rendering."}
              <div className="mt-3"><LinkButton to="/app/payments" size="sm" variant="secondary">See plans</LinkButton></div>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Purchase history</h3>
            <Link to="/app/payments" className="text-xs text-saffron-400 hover:underline">All payments</Link>
          </div>
          {data.purchases.length === 0 ? (
            <p className="text-sm text-slate-400">No purchases yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {data.purchases.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium text-white">{p.plan_name ?? p.plan_code}</p>
                    <p className="text-xs text-slate-500">
                      {formatDateShort(p.started_at)} → {formatDateShort(p.expires_at)} · {p.status}
                    </p>
                  </div>
                  <Badge tone={p.status === "active" ? "success" : "neutral"}>{p.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <p className="flex items-center gap-2 text-xs text-slate-600">
        <Clock className="h-3.5 w-3.5" /> Daily quotas reset at midnight Asia/Kolkata. Server-side enforcement
        means counters cannot be bypassed from the browser.
      </p>
    </div>
  );
}
