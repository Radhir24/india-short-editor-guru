import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, LoadingPage, SectionTitle } from "../../components/ui";
import { ApiError, api, type JobSummary } from "../../lib/api";
import { formatDate, statusLabel, statusTone } from "../../lib/format";

type Logs = {
  usage: {
    id: string;
    email: string | null;
    entry_type: string;
    credits_delta: number;
    ist_date: string;
    note: string | null;
    created_at: string;
  }[];
  provider_logs: {
    id: string;
    provider: string;
    operation: string;
    status: string;
    http_status: number | null;
    latency_ms: number | null;
    error_code: string | null;
    error_message: string | null;
    created_at: string;
  }[];
  audit: { id: string; action: string; target_type: string; admin_email: string | null; created_at: string }[];
};

const statusFilters = ["all", "awaiting_setup", "failed", "rendering", "completed"];

export default function AdminJobs() {
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [logs, setLogs] = useState<Logs | null>(null);
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useState<"usage" | "providers" | "audit">("usage");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [j, l] = await Promise.all([
        api.get<{ jobs: JobSummary[] }>(`/api/admin/jobs?status=${filter}`),
        api.get<Logs>("/api/admin/logs"),
      ]);
      setJobs(j.jobs);
      setLogs(l);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load jobs");
    }
  }, [filter]);

  useEffect(() => {
    setJobs(null);
    void load();
  }, [load]);

  const retry = async (id: string) => {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/api/admin/jobs/${id}/retry`);
      setNotice("Job requeued for rendering.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Retry failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Operations"
        title="Jobs, usage & logs"
        subtitle="Retry setup-blocked or failed jobs, and inspect quota and provider activity. Provider logs never contain key values."
        right={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => void load()}>Refresh</Button>}
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {statusFilters.map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${
              filter === s
                ? "border-saffron-500/50 bg-saffron-500/10 text-saffron-200"
                : "border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            {s === "all" ? "All jobs" : statusLabel[s as keyof typeof statusLabel]}
          </button>
        ))}
      </div>

      {!jobs ? (
        <LoadingPage label="Loading jobs" />
      ) : jobs.length === 0 ? (
        <Card><p className="text-sm text-slate-400">No jobs in this view.</p></Card>
      ) : (
        <div className="space-y-2">
          {jobs.map((job) => (
            <Card key={job.id} className="p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-white">{job.original_name}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] ${statusTone[job.status]}`}>
                      {statusLabel[job.status]}
                    </span>
                    {job.provider ? <Badge>provider: {job.provider}</Badge> : null}
                    <Badge tone={job.credit_source === "plan" ? "info" : job.credit_source === "free" ? "success" : "neutral"}>
                      credit: {job.credit_source}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {job.email} · {job.category} · {job.aspect_ratio} · {job.requested_versions} versions ·{" "}
                    {formatDate(job.created_at)}
                  </p>
                  {job.setup_requirement ? (
                    <p className="mt-1 text-xs text-orange-300">{job.setup_requirement}</p>
                  ) : null}
                  {job.error_message ? (
                    <p className="mt-1 text-xs text-rose-300">{job.error_message}</p>
                  ) : null}
                </div>
                {["failed", "awaiting_setup", "queued"].includes(job.status) ? (
                  <Button size="sm" variant="secondary" loading={busy === job.id} onClick={() => void retry(job.id)}>
                    Retry
                  </Button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <div className="mb-3 flex flex-wrap gap-2">
          {(["usage", "providers", "audit"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-full border px-3 py-1.5 text-xs capitalize transition ${
                tab === t
                  ? "border-saffron-500/50 bg-saffron-500/10 text-saffron-200"
                  : "border-white/10 text-slate-400 hover:text-white"
              }`}
            >
              {t === "usage" ? "Usage ledger" : t === "providers" ? "Provider logs" : "Audit log"}
            </button>
          ))}
        </div>

        {!logs ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : tab === "usage" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">User</th>
                  <th className="pb-2 font-medium">Type</th>
                  <th className="pb-2 font-medium">Delta</th>
                  <th className="pb-2 font-medium">IST date</th>
                  <th className="pb-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {logs.usage.length === 0 ? (
                  <tr><td colSpan={5} className="py-4 text-slate-500">No usage yet.</td></tr>
                ) : (
                  logs.usage.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2 pr-3 text-slate-300">{u.email ?? "—"}</td>
                      <td className="py-2 pr-3 font-mono text-slate-400">{u.entry_type}</td>
                      <td className={`py-2 pr-3 font-mono ${u.credits_delta < 0 ? "text-rose-300" : "text-emerald-300"}`}>
                        {u.credits_delta > 0 ? `+${u.credits_delta}` : u.credits_delta}
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-500">{u.ist_date}</td>
                      <td className="py-2 text-slate-500">{u.note ?? "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : tab === "providers" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">When</th>
                  <th className="pb-2 font-medium">Provider</th>
                  <th className="pb-2 font-medium">Operation</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Latency</th>
                  <th className="pb-2 font-medium">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {logs.provider_logs.length === 0 ? (
                  <tr><td colSpan={6} className="py-4 text-slate-500">No provider calls yet.</td></tr>
                ) : (
                  logs.provider_logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3 text-slate-500">{formatDate(l.created_at)}</td>
                      <td className="py-2 pr-3 text-slate-300">{l.provider}</td>
                      <td className="py-2 pr-3 font-mono text-slate-400">{l.operation}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={l.status === "success" ? "success" : l.status === "fallback" ? "warning" : "danger"}>
                          {l.status}
                        </Badge>
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-500">{l.latency_ms ? `${l.latency_ms}ms` : "—"}</td>
                      <td className="max-w-[280px] truncate py-2 text-slate-500" title={l.error_message ?? undefined}>
                        {l.error_message ?? "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="space-y-2 text-xs">
            {logs.audit.length === 0 ? (
              <li className="text-slate-500">No audit entries yet.</li>
            ) : (
              logs.audit.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 border-b border-white/5 pb-2 last:border-0">
                  <div>
                    <p className="font-mono text-slate-300">{a.action}</p>
                    <p className="text-slate-500">{a.admin_email ?? "system"} · {a.target_type}</p>
                  </div>
                  <span className="text-slate-600">{formatDate(a.created_at)}</span>
                </li>
              ))
            )}
          </ul>
        )}
      </Card>
    </div>
  );
}
