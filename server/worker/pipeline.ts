import fs from "node:fs";
import path from "node:path";
import { get, newId, notify, nowIso, run } from "../db";
import { env, storagePaths } from "../env";
import { getSetting } from "../settings";
import { refundJobCharge } from "../entitlements";
import { fallbackPlan, parseEditingPlan, type EditingPlan } from "../ai/schema";
import { logProvider, requestPlanText, sanitize } from "../ai/providers";
import { checkFfmpeg, extractFrames, probeMedia } from "./media";
import { renderVariation, type RenderSettings } from "./render";
import { extractAudio, transcribeAudio, type Transcript } from "../ai/transcribe";
import { buildCaptions, normaliseLanguageCode } from "../ai/captions";
import { buildEditingDoctrine } from "../editing/knowledge";
import { EFFECT_IDS, getPreset, type CaptionAnimationId } from "../editing/presets";
import { captionLanguageSummary } from "../ai/captions";

type JobRow = {
  id: string;
  user_id: string;
  uploaded_video_id: string;
  category: string;
  aspect_ratio: string;
  subtitle_font: string;
  font_size: number;
  text_color: string;
  highlight_color: string;
  subtitle_position: "top" | "middle" | "bottom";
  word_highlight: number;
  intensity: string;
  requested_versions: number;
  prompt: string;
  status: string;
  preset: string;
  effects_json: string;
  caption_language: string;
  caption_enabled: number;
  caption_animation: string;
};

function setJob(jobId: string, fields: Record<string, string | number | null>) {
  const keys = Object.keys(fields);
  const assignments = keys.map((k) => `${k} = ?`).join(", ");
  run(`UPDATE editing_jobs SET ${assignments}, updated_at = ? WHERE id = ?`, [
    ...keys.map((k) => fields[k] as any),
    nowIso(),
    jobId,
  ]);
}

function setupRequired(jobId: string, userId: string, requirement: string) {
  setJob(jobId, {
    status: "awaiting_setup",
    setup_requirement: requirement,
    progress: 0,
    error_message: null,
  });
  refundJobCharge(jobId);
  notify(
    userId,
    "Processing setup required",
    `Your edit was saved but cannot render yet: ${requirement}. Your credit was returned automatically and the job will resume once an admin finishes setup.`,
    "warning",
  );
}

function parseEffectIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && EFFECT_IDS.has(id)).slice(0, 8);
  } catch {
    return [];
  }
}

export async function processJob(jobId: string) {
  const job = get<JobRow>("SELECT * FROM editing_jobs WHERE id = ?", [jobId]);
  if (!job) return;
  if (["completed", "failed"].includes(job.status)) return;

  const video = get<any>("SELECT * FROM uploaded_videos WHERE id = ?", [job.uploaded_video_id]);
  if (!video) throw new Error("Source video missing for this job");

  const inputPath = path.resolve(process.cwd(), video.storage_path);
  if (!fs.existsSync(inputPath)) {
    setJob(jobId, {
      status: "failed",
      error_message: "Source video file is no longer available. Please upload it again.",
    });
    refundJobCharge(jobId);
    return;
  }

  const ffmpeg = await checkFfmpeg();
  if (!ffmpeg.available) {
    setupRequired(
      jobId,
      job.user_id,
      `FFmpeg worker not available on the server (${ffmpeg.error ?? "binary missing"}). An admin must install FFmpeg or set FFMPEG_PATH.`,
    );
    return;
  }

  const policy = {
    maxVariations: getSetting("max_variations_per_job"),
    aiPlanRequired: getSetting("ai_plan_required"),
    workerPaused: getSetting("worker_paused"),
  };
  if (policy.workerPaused) {
    setJob(jobId, { status: "queued", progress: 0 });
    return;
  }

  const versions = Math.min(Math.max(1, job.requested_versions), policy.maxVariations);
  setJob(jobId, { status: "analyzing", progress: 4, started_at: nowIso(), error_message: null });

  // 1) Real media analysis
  const info = await probeMedia(inputPath);
  if (!info.duration_seconds) {
    setJob(jobId, {
      status: "failed",
      error_message: "Could not read this video file. Try exporting it again as MP4 (H.264).",
    });
    refundJobCharge(jobId);
    return;
  }
  const duration = info.duration_seconds;
  if (duration > env.maxVideoDurationSeconds + 1) {
    setJob(jobId, {
      status: "failed",
      error_message: `Source is ${Math.round(duration)}s; the current limit is ${env.maxVideoDurationSeconds}s.`,
    });
    refundJobCharge(jobId);
    return;
  }
  run(
    "UPDATE uploaded_videos SET duration_seconds = ?, width = ?, height = ?, status = 'analyzed' WHERE id = ?",
    [duration, info.width, info.height, video.id],
  );

  const workDir = path.join(storagePaths.root, "tmp", jobId);
  fs.mkdirSync(workDir, { recursive: true });

  const anyProviderConfigured = Boolean(env.openaiKey || env.geminiKey);
  if (!anyProviderConfigured && policy.aiPlanRequired) {
    setJob(jobId, {
      status: "awaiting_setup",
      setup_requirement:
        "AI provider keys are not configured on the server (OPENAI_API_KEY primary, GEMINI_API_KEY fallback).",
      progress: 0,
    });
    refundJobCharge(jobId);
    notify(
      job.user_id,
      "AI setup required",
      "Your edit was saved but the AI planner is not configured yet. No credit was used and the job will resume after setup.",
      "warning",
    );
    return;
  }

  // 2) Real speech-to-text, so captions are what was actually said
  let transcript: Transcript | null = null;
  let transcriptProblem: string | null = null;
  if (job.caption_enabled) {
    setJob(jobId, { progress: 8 });
    const audioPath = path.join(workDir, "audio.m4a");
    if (await extractAudio(inputPath, audioPath)) {
      const result = await transcribeAudio({
        audioPath,
        duration,
        jobId: job.id,
        userId: job.user_id,
      });
      if (result.ok) {
        transcript = result.transcript;
        run(
          "UPDATE editing_jobs SET transcript_json = ?, detected_language = ? WHERE id = ?",
          [
            JSON.stringify(result.transcript),
            normaliseLanguageCode(result.transcript.language),
            job.id,
          ],
        );
      } else {
        transcriptProblem = result.error;
        logProvider({
          jobId: job.id,
          userId: job.user_id,
          provider: "transcription",
          operation: "transcribe",
          status: "error",
          errorMessage: result.error,
        });
      }
    } else {
      transcriptProblem = "Could not extract audio from the source video";
    }
  }

  // 3) AI editing plan (OpenAI primary, Gemini fallback) with the editing doctrine
  setJob(jobId, { status: "planning", progress: 15 });
  const frames = await extractFrames(inputPath, duration, workDir, 3);
  const preset = getPreset(job.preset);
  const doctrine = buildEditingDoctrine({
    category: job.category,
    aspectRatio: job.aspect_ratio,
    captionLanguage: job.caption_language,
    presetLabel: preset.id === "auto" ? undefined : preset.name,
  });

  const providerResult = await requestPlanText(
    {
      category: job.category,
      aspect_ratio: job.aspect_ratio,
      intensity: job.intensity,
      requested_versions: versions,
      prompt: job.prompt,
      duration_seconds: duration,
      width: info.width,
      height: info.height,
      file_name: video.original_name,
      frames,
      doctrine,
      transcript: transcript ? transcript.text.slice(0, 1800) : undefined,
      preset_label: preset.id === "auto" ? "Auto (studio pick)" : preset.name,
      caption_language_label: captionLanguageSummary(job.caption_language),
    },
    { jobId: job.id, userId: job.user_id },
  );

  let plan: EditingPlan;
  let providerLabel: string;
  let planNote: string | null = null;

  if (providerResult.ok && providerResult.text) {
    const parsed = parseEditingPlan(providerResult.text, duration, versions);
    if (parsed.ok) {
      plan = parsed.plan;
      providerLabel = providerResult.provider ?? "openai";
    } else {
      plan = fallbackPlan(duration, versions);
      providerLabel = `fallback:${providerResult.provider ?? "none"}`;
      planNote = parsed.error;
    }
  } else {
    plan = fallbackPlan(duration, versions);
    providerLabel = "fallback:none";
    planNote =
      providerResult.failures.map((f) => `${f.provider}: ${f.code}`).join(" | ") ||
      "AI providers unavailable";
  }

  // 4) Captions from the real transcript in the requested language
  if (transcript && job.caption_enabled) {
    const built = await buildCaptions(transcript, job.caption_language, {
      jobId: job.id,
      userId: job.user_id,
    });
    if (built.captions.length) {
      plan.captions = built.captions;
      plan.notes.push(
        `Captions transcribed with ${transcript.provider} and set to ${captionLanguageSummary(built.language_used)}.`,
      );
      built.notes.forEach((n) => plan.notes.push(n));
    } else {
      plan.notes.push("No caption lines could be derived from the transcript.");
    }
  } else if (!job.caption_enabled) {
    plan.captions = [];
    plan.notes.push("Captions were disabled for this job.");
  } else if (transcriptProblem) {
    plan.notes.push(`Captions unavailable: ${transcriptProblem}`);
  }

  if (planNote) {
    plan.notes = [...plan.notes, `AI plan fallback: ${planNote}`];
    logProvider({
      jobId: job.id,
      userId: job.user_id,
      provider: providerLabel,
      operation: "plan_fallback",
      status: "fallback",
      errorMessage: planNote,
    });
  }

  const effectIds = parseEffectIds(job.effects_json);
  const captionAnimation = (
    ["karaoke", "pop", "slide", "fade", "box", "none"].includes(job.caption_animation)
      ? job.caption_animation
      : preset.caption.animation
  ) as CaptionAnimationId;

  setJob(jobId, {
    status: "rendering",
    progress: 25,
    plan_json: JSON.stringify(plan),
    provider: providerLabel,
  });

  // 5) Real FFmpeg rendering per variation
  const renderSettings: RenderSettings = {
    aspect_ratio: job.aspect_ratio,
    subtitle_font: job.subtitle_font,
    font_size: job.font_size,
    text_color: job.text_color,
    highlight_color: job.highlight_color,
    subtitle_position: job.subtitle_position,
    word_highlight: Boolean(job.word_highlight),
    intensity: job.intensity,
    preset: preset.id,
    effectIds,
    captionAnimation,
  };

  const outDir = path.join(storagePaths.outputs, job.user_id, job.id);
  fs.mkdirSync(outDir, { recursive: true });
  const produced: string[] = [];
  let subtitlesSkipped = false;

  try {
    for (let i = 0; i < versions; i++) {
      const outputPath = path.join(outDir, `variation-${i + 1}.mp4`);
      const variation = plan.variations[i];
      const result = await renderVariation({
        inputPath,
        outputPath,
        settings: renderSettings,
        plan,
        variationIndex: i,
        durationSeconds: duration,
        workDir,
        onProgress: (ratio) => {
          const span = 70 / versions;
          const pct = Math.round(25 + i * span + ratio * span);
          setJob(jobId, { progress: Math.max(25, Math.min(95, pct)) });
        },
      });

      run(
        `INSERT INTO editing_outputs
           (id, job_id, user_id, storage_path, mime_type, size_bytes, duration_seconds, variation_index, label)
         VALUES (?, ?, ?, ?, 'video/mp4', ?, ?, ?, ?)`,
        [
          newId(),
          job.id,
          job.user_id,
          path.relative(process.cwd(), result.path),
          result.size_bytes,
          result.segment_duration,
          i,
          variation?.name ?? `Edit ${i + 1}`,
        ],
      );
      if (!result.subtitles_burned && plan.captions.length) subtitlesSkipped = true;
      produced.push(result.path);
    }
  } catch (err: any) {
    for (const file of produced) {
      try {
        fs.rmSync(file, { force: true });
      } catch {
        /* ignore */
      }
    }
    run("DELETE FROM editing_outputs WHERE job_id = ?", [jobId]);
    setJob(jobId, {
      status: "failed",
      error_message: sanitize(err?.message ?? "Render failed"),
      progress: 0,
    });
    refundJobCharge(jobId);
    notify(
      job.user_id,
      "Edit could not be rendered",
      `Rendering failed: ${sanitize(err?.message ?? "unknown error")}. Your credit has been returned.`,
      "error",
    );
    return;
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }

  if (subtitlesSkipped) {
    plan.notes = [
      ...plan.notes,
      "Subtitle burn-in was skipped: this FFmpeg build could not load a usable subtitle font.",
    ];
    setJob(jobId, { plan_json: JSON.stringify(plan) });
    logProvider({
      jobId: job.id,
      userId: job.user_id,
      provider: "worker",
      operation: "subtitle_burn_in",
      status: "skipped",
      errorMessage: "libass could not resolve subtitle fonts",
    });
  }

  setJob(jobId, { status: "completed", progress: 100, completed_at: nowIso(), error_message: null });
  notify(
    job.user_id,
    "Your edit is ready",
    `${produced.length} version${produced.length === 1 ? "" : "s"} of “${plan.title}” finished rendering${
      plan.captions.length ? " with captions" : ""
    }.`,
    "success",
  );
}
