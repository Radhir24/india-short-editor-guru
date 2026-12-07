import { ArrowRight, Film, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Badge,
  EmptyState,
  LinkButton,
  LoadingPage,
  ProgressBar,
  SectionTitle,
} from "../components/ui";
import { api, type JobSummary, type JobStatus } from "../lib/api";
import { formatDate, statusLabel, statusTone } from "../lib/format";

const filters: { key: string; label: string; statuses?: JobStatus[] }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "In progress", statuses: ["queued", "analyzing", "planning", "rendering"] },
  { key: "completed", label: "Ready", statuses: ["completed"] },
  { key: "attention", label: "Needs attention", statuses: ["failed", "awaiting_setup"] },
];

export default function Jobs() {
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ jobs: JobSummary[] }>("/api/jobs")
      .then((r) => setJobs(r.jobs))
      .catch((e) => setError(e?.message ?? "Failed to load jobs"));
  }, []);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!jobs) return <LoadingPage label="Loading your edits" />;

  const active = filters.find((f) => f.key === filter);
  const visible = active?.statuses ? jobs.filter((j) => active.statuses!.includes(j.status)) : jobs;

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Library"
        title="My edits"
        subtitle="One row per submitted source video. Open a job to watch progress or download outputs."
        right={<LinkButton to="/app/new" size="sm" icon={Plus}>New edit</LinkButton>}
      />

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${
              filter === f.key
                ? "border-saffron-500/50 bg-saffron-500/10 text-saffron-200"
                : "border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            {f.label}
            {f.statuses ? (
              <span className="ml-1.5 text-slate-500">
                {jobs.filter((j) => f.statuses!.includes(j.status)).length}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Film}
          title={jobs.length ? "Nothing in this filter" : "No edits yet"}
          description={
            jobs.length
              ? "Try another filter, or start a new edit."
              : "Upload a video and the studio will plan, cut and caption it."
          }
          action={<LinkButton to="/app/new" size="sm">Upload a video</LinkButton>}
        />
      ) : (
        <div className="space-y-2">
          {visible.map((job) => (
            <Link
              key={job.id}
              to={`/app/jobs/${job.id}`}
              className="card block p-4 transition hover:border-saffron-500/25"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-saffron-400">
                  <Film className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-white">{job.original_name}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusTone[job.status]}`}>
                      {statusLabel[job.status]}
                    </span>
                    {job.outputs > 0 ? <Badge tone="success">{job.outputs} file{job.outputs === 1 ? "" : "s"}</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {job.category} · {job.aspect_ratio} · {job.requested_versions} version
                    {job.requested_versions === 1 ? "" : "s"} · created {formatDate(job.created_at)}
                  </p>
                  {job.error_message ? (
                    <p className="mt-1 line-clamp-1 text-xs text-rose-300">{job.error_message}</p>
                  ) : null}
                  {job.setup_requirement ? (
                    <p className="mt-1 line-clamp-1 text-xs text-orange-300">{job.setup_requirement}</p>
                  ) : null}
                  {["queued", "analyzing", "planning", "rendering"].includes(job.status) ? (
                    <ProgressBar value={job.progress} className="mt-2 h-1" />
                  ) : null}
                </div>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-600" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
