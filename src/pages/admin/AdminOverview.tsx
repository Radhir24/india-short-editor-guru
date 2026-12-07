import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  CreditCard,
  Film,
  ServerCog,
  Users,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Card, LinkButton, LoadingPage, SectionTitle, Stat } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { formatDate, inr } from "../../lib/format";

type Overview = {
  counts: {
    users: number;
    verified_users: number;
    admins: number;
    active_subs: number;
    pending_payments: number;
    approved_payments: number;
    revenue: number;
    jobs: number;
    jobs_running: number;
    jobs_completed: number;
    jobs_awaiting_setup: number;
    jobs_failed: number;
    outputs: number;
  };
  queue: { queued: number; active: number; concurrency: number; ist_date: string };
  setup: {
    upi_configured: boolean;
    upi_qr_uploaded: boolean;
    ffmpeg: { available: boolean; version: string | null; error: string | null; binary: string };
    ai_primary_configured: boolean;
    ai_fallback_configured: boolean;
    intended_admin_email: string;
    intended_admin_registered: boolean;
    intended_admin_verified: boolean;
    worker_paused: boolean;
  };
  recent_audit: { id: string; action: string; target_type: string; created_at: string; admin_email: string | null }[];
};

function ChecklistItem({ ok, title, detail, action }: { ok: boolean; title: string; detail?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
      ) : (
        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-white">{title}</p>
        {detail ? <p className="mt-0.5 break-words text-xs text-slate-400">{detail}</p> : null}
      </div>
      {!ok && action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Overview>("/api/admin/overview")
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : "Failed to load overview"));
  }, []);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <LoadingPage label="Loading admin overview" />;

  const { counts, setup, queue } = data;

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Admin"
        title="Studio overview"
        subtitle="Server-verified admin area. All decisions here are written to the audit log."
        right={<LinkButton to="/admin/payments" size="sm" icon={CreditCard}>Payment queue</LinkButton>}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Pending payments" value={counts.pending_payments} hint="Awaiting manual approval" icon={Wallet} accent="saffron" />
        <Stat label="Approved revenue" value={inr(counts.revenue)} hint={`${counts.approved_payments} approved requests`} icon={CreditCard} accent="mint" />
        <Stat label="Active subscriptions" value={counts.active_subs} hint={`${counts.users} users · ${counts.verified_users} verified`} icon={Users} accent="violet" />
        <Stat label="Jobs in flight" value={counts.jobs_running} hint={`${counts.jobs_completed} completed · ${counts.jobs_failed} failed`} icon={Film} accent="rose" />
      </div>

      {counts.jobs_awaiting_setup > 0 ? (
        <Alert tone="warning" title={`${counts.jobs_awaiting_setup} job(s) waiting on processing setup`}>
          These jobs were saved without charging the creator. Finish the setup checklist, then retry them from{" "}
          <Link to="/admin/jobs" className="underline">Jobs &amp; usage</Link>.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
            <ServerCog className="h-4 w-4" /> Setup checklist
          </h2>
          <div className="space-y-2">
            <ChecklistItem
              ok={setup.intended_admin_verified}
              title="Admin identity verified"
              detail={
                setup.intended_admin_verified
                  ? `${setup.intended_admin_email} is verified and holds admin access.`
                  : setup.intended_admin_registered
                    ? `${setup.intended_admin_email} is registered but has not verified its email.`
                    : `${setup.intended_admin_email} has not registered yet. Sign up with that exact email and verify it — admin rights are granted only after verification.`
              }
              action={<LinkButton to="/admin/settings" size="sm" variant="ghost">Settings</LinkButton>}
            />
            <ChecklistItem
              ok={setup.upi_configured && setup.upi_qr_uploaded}
              title="UPI collection configured"
              detail={
                setup.upi_configured
                  ? setup.upi_qr_uploaded
                    ? "UPI ID and QR are published on the payment page."
                    : "UPI ID saved. Upload the QR image so creators can scan."
                  : "No UPI ID yet — creators cannot submit payment requests."
              }
              action={<LinkButton to="/admin/settings" size="sm" variant="ghost">Add UPI</LinkButton>}
            />
            <ChecklistItem
              ok={setup.ffmpeg.available}
              title="FFmpeg render worker"
              detail={
                setup.ffmpeg.available
                  ? setup.ffmpeg.version ?? "FFmpeg detected"
                  : setup.ffmpeg.error ?? "FFmpeg binary missing — renders stay queued."
              }
            />
            <ChecklistItem
              ok={setup.ai_primary_configured}
              title="OpenAI planner (primary)"
              detail={
                setup.ai_primary_configured
                  ? "OPENAI_API_KEY is set as a server environment secret."
                  : "Set OPENAI_API_KEY in the server environment (.env) and restart. Keys are never stored in the database or shown here."
              }
            />
            <ChecklistItem
              ok={setup.ai_fallback_configured}
              title="Gemini planner (fallback)"
              detail={
                setup.ai_fallback_configured
                  ? "GEMINI_API_KEY is set — transient OpenAI failures fall back automatically."
                  : "Optional but recommended: set GEMINI_API_KEY for fallback."
              }
            />
            <ChecklistItem
              ok={!setup.worker_paused}
              title="Render queue accepting jobs"
              detail={setup.worker_paused ? "Queue is paused from settings." : `${queue.active} active / ${queue.concurrency} concurrency · ${queue.queued} queued`}
            />
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Access &amp; roles</h2>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center justify-between gap-2">
                <span>Verified admins</span>
                <Badge tone={setup.intended_admin_verified ? "success" : "warning"}>{counts.admins}</Badge>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Intended admin email</span>
                <span className="truncate font-mono text-xs text-slate-400">{setup.intended_admin_email}</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Job outputs stored</span>
                <span className="text-slate-400">{counts.outputs}</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Quota timezone</span>
                <span className="text-slate-400">Asia/Kolkata · {queue.ist_date}</span>
              </li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Roles are checked from the database on every request; a client cannot claim admin with an email
              string or frontend flag.
            </p>
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <AlertTriangle className="h-4 w-4" /> Recent admin actions
            </h2>
            {data.recent_audit.length === 0 ? (
              <p className="text-sm text-slate-400">No admin actions recorded yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.recent_audit.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-3 border-b border-white/5 pb-2 last:border-0">
                    <div>
                      <p className="font-mono text-slate-300">{a.action}</p>
                      <p className="text-slate-500">
                        {a.admin_email ?? "system"} · {a.target_type}
                      </p>
                    </div>
                    <span className="shrink-0 text-slate-600">{formatDate(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
