import { ArrowRight, FileVideo, Info, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  Field,
  LinkButton,
  ProgressBar,
  SectionTitle,
} from "../components/ui";
import { ApiError, api, uploadWithProgress, type Entitlement } from "../lib/api";
import { formatBytes } from "../lib/format";

type Limits = { max_video_size_mb: number; max_video_duration_seconds: number };
const ACCEPTED = ["video/mp4", "video/quicktime", "video/webm", "video/x-m4v"];

export default function NewEdit() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [limits, setLimits] = useState<Limits>({ max_video_size_mb: 200, max_video_duration_seconds: 180 });

  useEffect(() => {
    api
      .get<{ entitlement: Entitlement }>("/api/dashboard")
      .then((d) => setEntitlement(d.entitlement))
      .catch(() => undefined);
    api
      .get<{ max_video_size_mb: number; max_video_duration_seconds: number }>("/api/public/settings")
      .then((s) =>
        setLimits({
          max_video_size_mb: s.max_video_size_mb,
          max_video_duration_seconds: s.max_video_duration_seconds,
        }),
      )
      .catch(() => undefined);
  }, []);

  const pick = async (selected: File | null) => {
    setError(null);
    setUploadedId(null);
    setProgress(0);
    if (!selected) return;
    if (!ACCEPTED.includes(selected.type)) {
      setError("Choose an MP4, MOV or WebM video. Other containers may not decode reliably.");
      return;
    }
    if (selected.size > limits.max_video_size_mb * 1024 * 1024) {
      setError(`That file is ${formatBytes(selected.size)}. The limit is ${limits.max_video_size_mb}MB.`);
      return;
    }
    setFile(selected);

    // Local duration sanity check before spending bandwidth.
    const url = URL.createObjectURL(selected);
    setPreviewUrl(url);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = url;
    video.onloadedmetadata = () => {
      const duration = video.duration;
      URL.revokeObjectURL(video.src);
      if (Number.isFinite(duration) && duration > limits.max_video_duration_seconds + 1) {
        setError(
          `This video is ${Math.round(duration)}s. The studio currently accepts up to ${limits.max_video_duration_seconds}s per source job.`,
        );
      }
    };

    if (entitlement && !entitlement.allowed) {
      setError(entitlement.reason ?? "No credits available");
    }
  };

  const upload = async () => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("video", file);
      const res = await uploadWithProgress<{ video: { id: string } }>(
        "/api/uploads",
        form,
        setProgress,
      );
      setUploadedId(res.video.id);
      setProgress(100);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setUploadedId(null);
    setProgress(0);
    setError(null);
  };

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Step 1 of 2"
        title="Upload your source video"
        subtitle={`MP4, MOV or WebM up to ${limits.max_video_size_mb}MB and ${limits.max_video_duration_seconds}s. Phone footage is fine.`}
        right={<LinkButton to="/app" variant="ghost" size="sm">Cancel</LinkButton>}
      />

      {entitlement && !entitlement.allowed ? (
        <Alert tone="warning" title={entitlement.reason ?? "No credits available"}>
          You can upload and preview a file, but a job cannot be submitted until you have an active plan.
          <div className="mt-2"><LinkButton to="/app/payments" size="sm" variant="outline">View plans</LinkButton></div>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void pick(e.dataTransfer.files?.[0] ?? null);
            }}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-10 text-center transition ${
              dragOver ? "border-saffron-500/60 bg-saffron-500/[0.06]" : "border-white/10 bg-white/[0.015]"
            }`}
          >
            <span className="mb-3 rounded-2xl bg-saffron-500/10 p-3 text-saffron-400">
              <Upload className="h-6 w-6" />
            </span>
            <p className="text-sm font-medium text-white">Drag a video here</p>
            <p className="mt-1 text-xs text-slate-400">or choose from your phone or computer</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => inputRef.current?.click()}
            >
              Choose file
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="hidden"
              onChange={(e) => void pick(e.target.files?.[0] ?? null)}
            />
            <p className="mt-4 text-[11px] text-slate-600">
              Uploads are private to your account and never listed publicly.
            </p>
          </div>

          {error ? <Alert tone="danger" className="mt-4">{error}</Alert> : null}

          {file ? (
            <div className="mt-4 rounded-xl border border-white/10 bg-ink-850 p-3">
              <div className="flex items-start gap-3">
                <FileVideo className="mt-0.5 h-5 w-5 shrink-0 text-saffron-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{file.name}</p>
                  <p className="text-xs text-slate-500">
                    {formatBytes(file.size)} · {file.type || "video"}
                  </p>
                </div>
                <button onClick={reset} className="rounded-lg p-1 text-slate-500 hover:bg-white/10 hover:text-white" aria-label="Remove file">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {uploading || progress > 0 ? (
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>{uploadedId ? "Upload complete" : "Uploading…"}</span>
                    <span>{progress}%</span>
                  </div>
                  <ProgressBar value={progress} />
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap gap-2">
                {!uploadedId ? (
                  <Button onClick={() => void upload()} loading={uploading} size="sm">
                    Upload video
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    icon={ArrowRight}
                    onClick={() => navigate(`/app/edit/${uploadedId}`)}
                  >
                    Continue to edit settings
                  </Button>
                )}
              </div>
            </div>
          ) : null}
        </Card>

        <div className="space-y-4">
          <Card>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Preview</h3>
            {previewUrl ? (
              <video
                src={previewUrl}
                controls
                playsInline
                className="mt-3 max-h-72 w-full rounded-xl border border-white/10 bg-black object-contain"
              />
            ) : (
              <div className="mt-3 flex h-44 items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-slate-500">
                Your video preview appears here
              </div>
            )}
          </Card>

          <Card>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Info className="h-4 w-4 text-saffron-400" /> Better results
            </h3>
            <ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-400">
              <li>• Upload a clean clip — single topic, clear audio, good light.</li>
              <li>• The AI planner sees sampled frames and metadata; write the intent in your prompt.</li>
              <li>• Subtitle burn-in uses captions from the editing plan, not a speech transcript.</li>
              <li>• Credits are charged per submitted source job, not per downloaded file.</li>
            </ul>
          </Card>

          <Field
            label="Need the source trimmed first?"
            hint="Use your phone's editor or any tool to cut a ≤3 minute section, then upload that."
          >
            <div className="rounded-xl border border-white/10 bg-ink-850 p-3 text-xs text-slate-500">
              The studio crops, grades, captions and encodes. It does not transcribe long podcasts yet.
            </div>
          </Field>
        </div>
      </div>
    </div>
  );
}
