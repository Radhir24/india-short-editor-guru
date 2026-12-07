import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Film,
  MessageCircle,
  RefreshCw,
  ServerCog,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LinkButton,
  LoadingPage,
  ProgressBar,
} from "../components/ui";
import { ApiError, api, type EditingPlan, type Entitlement, type JobOutput } from "../lib/api";
import { useAuth } from "../lib/auth";
import { countLabel, formatBytes, formatDate, formatDuration, statusLabel, statusTone } from "../lib/format";
import { reportMessage, whatsappLink } from "../lib/support";

type JobResponse = {
  job: {
    id: string;
    status: keyof typeof statusLabel;
    progress: number;
    category: string;
    aspect_ratio: string;
    subtitle_font: string;
    font_size: number;
    text_color: string;
    highlight_color: string;
    subtitle_position: string;
    word_highlight: number;
    intensity: string;
    requested_versions: number;
    prompt: string;
    preset: string;
    effects: string[];
    caption_language: string;
    caption_enabled: number;
    caption_animation: string;
    detected_language: string | null;
    transcript: { segments: number; language: string; provider: string } | null;
    plan: EditingPlan | null;
    provider: string | null;
    error_message: string | null;
    setup_requirement: string | null;
    credit_source: string;
    credits_charged: number;
    created_at: string;
    completed_at: string | null;
    updated_at: string;
  };
  video: {
    id: string;
    original_name: string;
    duration_seconds: number | null;
    width: number | null;
    height: number | null;
    size_bytes: number;
    preview_url: string;
  } | null;
  outputs: JobOutput[];
  entitlement: Entitlement;
};

const STEPS = [
  { key: "queued", label: "Queued" },
  { key: "analyzing", label: "Analyzing source" },
  { key: "planning", label: "AI planning" },
  { key: "rendering", label: "Rendering" },
  { key: "completed", label: "Ready" },
];

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState<JobResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<JobResponse>(`/api/jobs/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load this job");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = data?.job.status;
  const isActive = status ? ["queued", "analyzing", "planning", "rendering"].includes(status) : false;

  useEffect(() => {
    if (!isActive) return;
    timer.current = window.setInterval(() => {
      api
        .get<{ status: string; progress: number; outputs: number }>(`/api/jobs/${id}/status`)
        .then((s) => {
          setData((prev) => (prev ? { ...prev, job: { ...prev.job, ...s, status: s.status as any } } : prev));
          if (s.status === "completed" || s.outputs !== (data?.outputs.length ?? 0)) void load();
        })
        .catch(() => undefined);
    }, 3500);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [isActive, id, load, data?.outputs.length]);

  const retry = async () => {
    setRetrying(true);
    setError(null);
    try {
      await api.post(`/api/jobs/${id}/retry`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not retry");
    } finally {
      setRetrying(false);
    }
  };

  if (error && !data) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <LoadingPage label="Loading job" />;

  const { job, video, outputs } = data;
  const activeIndex = STEPS.findIndex((s) => s.key === job.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/app/jobs" className="mb-2 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> All edits
          </Link>
          <h1 className="text-xl font-semibold md:text-2xl">{video?.original_name ?? "Editing job"}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className={`rounded-full border px-2 py-0.5 font-medium ${statusTone[job.status]}`}>
              {statusLabel[job.status]}
            </span>
            <span>{job.category}</span>
            <span>{job.aspect_ratio}</span>
            <span>{job.intensity}</span>
            {job.detected_language ? <span>spoken: {job.detected_language}</span> : null}
            {job.caption_enabled ? <span>captions: {job.caption_language}</span> : null}
            <span>{formatDate(job.created_at)}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <Badge tone="neutral">Job {job.id.slice(0, 8)}</Badge>
          <Badge tone={job.credit_source === "plan" ? "info" : job.credit_source === "free" ? "success" : "neutral"}>
            {job.credit_source === "plan"
              ? "Plan credit"
              : job.credit_source === "free"
                ? "Free credit"
                : "Not charged"}
          </Badge>
        </div>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {job.status === "awaiting_setup" ? (
        <Alert tone="warning" title="Processing setup required">
          {job.setup_requirement ??
            "The server is missing a processing dependency (FFmpeg or AI keys). Your job is saved and your credit was returned automatically."}
          <p className="mt-2 text-xs opacity-80">
            An admin must finish setup in Admin → Settings, then retry this job.
          </p>
        </Alert>
      ) : null}

      {job.status === "failed" ? (
        <Alert tone="danger" title="This edit could not be rendered">
          {job.error_message ?? "Unknown render error."}
          <p className="mt-1 text-xs opacity-80">Your credit was refunded automatically. You can retry safely.</p>
        </Alert>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Progress</h2>
          <span className="font-mono text-xs text-slate-400">{job.progress}%</span>
        </div>
        <ProgressBar value={job.progress} className="mt-3" />
        <ol className="mt-5 grid gap-3 sm:grid-cols-5">
          {STEPS.map((step, i) => {
            const done = activeIndex > i || job.status === "completed";
            const current = activeIndex === i;
            return (
              <li key={step.key} className="flex items-center gap-2 text-xs">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] ${
                    done
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : current
                        ? "border-saffron-500/50 bg-saffron-500/15 text-saffron-300"
                        : "border-white/10 text-slate-500"
                  }`}
                >
                  {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className={done || current ? "text-slate-200" : "text-slate-500"}>{step.label}</span>
              </li>
            );
          })}
        </ol>
        {["failed", "awaiting_setup"].includes(job.status) ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={retrying} onClick={() => void retry()}>
              Retry job
            </Button>
            <span className="text-xs text-slate-500">
              Retry re-charges one credit (refunded again if it still cannot render).
            </span>
          </div>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">
              Outputs {outputs.length ? `(${outputs.length})` : ""}
            </h2>
            {outputs.length === 0 ? (
              <EmptyState
                icon={Film}
                title={isActive ? "Rendering in progress" : "No output files yet"}
                description={
                  isActive
                    ? "Outputs appear here as soon as the FFmpeg worker writes a real MP4."
                    : "Completed renders will appear here with preview and download."
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {outputs.map((out) => (
                  <div key={out.id} className="rounded-xl border border-white/10 bg-ink-850 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">{out.label}</p>
                      <Badge tone="success">Ready</Badge>
                    </div>
                    <video
                      src={out.url}
                      controls
                      playsInline
                      preload="metadata"
                      className={`w-full rounded-lg border border-white/5 bg-black object-contain ${
                        job.aspect_ratio === "9:16" ? "max-h-[420px]" : "max-h-[260px]"
                      }`}
                    />
                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {formatBytes(out.size_bytes)} · {formatDuration(out.duration_seconds)}
                      </span>
                      <a
                        href={out.download_url}
                        download
                        className="inline-flex items-center gap-1 font-medium text-saffron-400 hover:text-saffron-300"
                      >
                        <Download className="h-3.5 w-3.5" /> MP4
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {outputs.length > 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Download links are signed for this account and expire; reload the page to refresh them.
              </p>
            ) : null}
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">AI editing plan</h2>
            {job.plan ? (
              <div className="space-y-4 text-sm">
                <div>
                  <p className="font-medium text-white">{job.plan.title}</p>
                  <p className="mt-1 text-slate-400">{job.plan.summary}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge tone="info">Hook: {job.plan.hook}</Badge>
                  <Badge>Pacing: {job.plan.pacing}</Badge>
                  <Badge>Provider: {job.provider ?? "—"}</Badge>
                </div>
                {job.plan.cuts.length ? (
                  <div>
                    <p className="mb-1.5 text-xs uppercase tracking-wide text-slate-500">Cuts</p>
                    <ul className="space-y-1 text-xs text-slate-300">
                      {job.plan.cuts.map((c, i) => (
                        <li key={i} className="flex justify-between rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                          <span>{c.label}</span>
                          <span className="font-mono text-slate-400">
                            {formatDuration(c.start)} – {formatDuration(c.end)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {job.transcript ? (
                  <p className="text-xs text-slate-500">
                    Captions transcribed from {job.transcript.segments} spoken segments via{" "}
                    <span className="text-slate-300">{job.transcript.provider}</span> · language{" "}
                    <span className="text-slate-300">{job.transcript.language}</span>
                  </p>
                ) : null}
                {job.plan.captions.length ? (
                  <div>
                    <p className="mb-1.5 text-xs uppercase tracking-wide text-slate-500">Caption lines</p>
                    <ul className="space-y-1 text-xs text-slate-300">
                      {job.plan.captions.slice(0, 8).map((c, i) => (
                        <li key={i} className="flex justify-between gap-3 rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                          <span className="truncate">{c.text}</span>
                          <span className="shrink-0 font-mono text-slate-500">{formatDuration(c.start)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    No caption lines were produced for this job, so subtitle burn-in was skipped.
                  </p>
                )}
                {job.plan.notes?.length ? (
                  <ul className="space-y-1 text-xs text-slate-500">
                    {job.plan.notes.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-slate-400">
                The editing plan is created during the planning step. Refresh in a few seconds.
              </p>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Source</h2>
            {video ? (
              <>
                <video
                  src={video.preview_url}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-64 w-full rounded-xl border border-white/10 bg-black object-contain"
                />
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between"><dt className="text-slate-500">Duration</dt><dd>{formatDuration(video.duration_seconds)}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Resolution</dt><dd>{video.width && video.height ? `${video.width}×${video.height}` : "—"}</dd></div>
                  <div className="flex justify-between"><dt className="text-slate-500">Size</dt><dd>{formatBytes(video.size_bytes)}</dd></div>
                </dl>
              </>
            ) : (
              <p className="text-sm text-slate-400">Source file unavailable.</p>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-saffron-400" /> Settings used
            </h2>
            <dl className="space-y-1.5 text-xs">
              {[
                ["Aspect", job.aspect_ratio],
                ["Subtitle font", `${job.subtitle_font} · ${job.font_size}px`],
                ["Colours", `${job.text_color} / ${job.highlight_color}`],
                ["Position", job.subtitle_position],
                ["Word highlight", job.word_highlight ? "On" : "Off"],
                ["Intensity", job.intensity],
                ["Style pack", job.preset],
                ["Effects", job.effects?.length ? job.effects.join(", ") : "preset only"],
                ["Caption language", job.caption_enabled ? job.caption_language : "off"],
                ["Versions", String(job.requested_versions)],
                ["Completed", job.completed_at ? formatDate(job.completed_at) : "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right text-slate-300">{v}</dd>
                </div>
              ))}
            </dl>
            {job.prompt ? (
              <div className="mt-3 rounded-xl bg-white/[0.03] p-3 text-xs italic text-slate-400">
                “{job.prompt}”
              </div>
            ) : null}
          </Card>

          {data.entitlement && (
            <Card>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
                <Wand2 className="h-3.5 w-3.5 text-saffron-400" /> Credits
              </h2>
              <p className="text-sm text-slate-300">
                {data.entitlement.subscription
                  ? data.entitlement.remaining == null
                    ? `Unlimited credits left on ${data.entitlement.subscription.plan.name}.`
                    : `${countLabel(data.entitlement.remaining, "credit")} left on ${data.entitlement.subscription.plan.name}.`
                  : data.entitlement.free_credit_available
                    ? "Your free edit is still available."
                    : "No active plan."}
              </p>
              <div className="mt-2 flex gap-2">
                <LinkButton to="/app/new" size="sm" variant="secondary">New edit</LinkButton>
                <LinkButton to="/app/payments" size="sm" variant="ghost">Plans</LinkButton>
              </div>
            </Card>
          )}

          <Card>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <ServerCog className="h-3.5 w-3.5 text-saffron-400" /> Rendering notes
            </h2>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-400">
              <li>• Output: MP4 / H.264 + AAC, faststart.</li>
              <li>• Captions come from the real speech transcript, then translation/transliteration.</li>
              <li>• AI failures fall back to a deterministic built-in plan, clearly labelled in notes.</li>
              <li>• A job is “Ready” only when the file exists on disk.</li>
            </ul>
          </Card>

          <Card>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <MessageCircle className="h-3.5 w-3.5 text-saffron-400" /> Report a problem
            </h2>
            <p className="mb-3 text-xs leading-relaxed text-slate-400">
              Wrong captions, a stuck render or payment trouble? Message the studio on WhatsApp — the job
              reference is filled in for you.
            </p>
            <a
              href={whatsappLink(
                reportMessage(
                  `Job: ${job.id}\nStatus: ${statusLabel[job.status]}\nCreated: ${formatDate(job.created_at)}`,
                ),
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/15"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Report this edit on WhatsApp
            </a>
          </Card>
          {user ? null : null}
        </div>
      </div>
    </div>
  );
}
