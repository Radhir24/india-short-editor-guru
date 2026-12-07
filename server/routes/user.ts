import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { hashPassword, rateLimit, requireAuth, verifyPassword } from "../auth";
import { all, get, newId, notify, nowIso, run, tx } from "../db";
import { env, storagePaths } from "../env";
import { chargeForJob, getEntitlement, listPurchases, refundJobCharge } from "../entitlements";
import { getSetting, publicQrUrl, publicSettings } from "../settings";
import { signMediaPath } from "../storage";
import { checkFfmpeg } from "../worker/media";
import { enqueueJob } from "../worker/queue";
import { ASPECT_RATIOS, CATEGORIES, INTENSITIES, SUBTITLE_FONTS, SUBTITLE_POSITIONS } from "../ai/schema";
import { EFFECT_IDS, PRESET_IDS } from "../editing/presets";
import { LANGUAGE_CODES } from "../ai/languages";

export const userRouter = Router();

const VIDEO_MIME = new Set(["video/mp4", "video/quicktime", "video/webm", "video/x-m4v"]);
const IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = path.join(storagePaths.uploads, req.user!.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().slice(0, 8) || ".mp4";
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: env.maxVideoSizeMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!VIDEO_MIME.has(file.mimetype)) {
      return cb(new Error("Upload an MP4, MOV or WebM video"));
    }
    cb(null, true);
  },
});

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const dir = path.join(storagePaths.receipts, req.user!.id);
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIME.has(file.mimetype)) return cb(new Error("Upload a PNG, JPG or WebP screenshot"));
    cb(null, true);
  },
});

function ownedJob(jobId: string, userId: string) {
  return get<any>("SELECT * FROM editing_jobs WHERE id = ? AND user_id = ?", [jobId, userId]);
}

/* ------------------------------- dashboard ------------------------------- */

userRouter.get("/dashboard", requireAuth, (req, res) => {
  const user = req.user!;
  const entitlement = getEntitlement(user.id);
  const jobs = all<any>(
    `SELECT j.id, j.status, j.progress, j.category, j.aspect_ratio, j.created_at, j.error_message,
            j.setup_requirement, j.requested_versions, v.original_name,
            (SELECT COUNT(*) FROM editing_outputs o WHERE o.job_id = j.id) AS outputs
     FROM editing_jobs j JOIN uploaded_videos v ON v.id = j.uploaded_video_id
     WHERE j.user_id = ? ORDER BY j.created_at DESC LIMIT 6`,
    [user.id],
  );
  const unread = get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL",
    [user.id],
  );
  const payments = all<any>(
    `SELECT id, plan_code, amount_inr, utr, status, admin_note, created_at
     FROM payment_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`,
    [user.id],
  );
  res.json({
    user,
    entitlement,
    jobs,
    purchases: listPurchases(user.id).slice(0, 5),
    payments,
    unread_notifications: unread?.n ?? 0,
  });
});

/* --------------------------------- uploads -------------------------------- */

userRouter.post("/uploads", requireAuth, videoUpload.single("video"), async (req, res) => {
  const user = req.user!;
  if (!req.file) return res.status(400).json({ error: "Choose a video file to upload" });
  if (!rateLimit(`upload:${user.id}`, 20, 60 * 60 * 1000)) {
    fs.rmSync(req.file.path, { force: true });
    return res.status(429).json({ error: "Too many uploads. Try again later." });
  }
  const id = newId();
  const relative = path.relative(process.cwd(), req.file.path);
  run(
    `INSERT INTO uploaded_videos
       (id, user_id, original_name, storage_path, mime_type, size_bytes, status)
     VALUES (?, ?, ?, ?, ?, ?, 'uploaded')`,
    [id, user.id, req.file.originalname.slice(0, 200), relative, req.file.mimetype, req.file.size],
  );
  const video = get<any>("SELECT * FROM uploaded_videos WHERE id = ?", [id]);
  res.status(201).json({
    video: {
      id,
      original_name: video.original_name,
      size_bytes: video.size_bytes,
      mime_type: video.mime_type,
      preview_url: signMediaPath(relative, user.id, 3600),
    },
    limits: {
      max_size_mb: env.maxVideoSizeMb,
      max_duration_seconds: env.maxVideoDurationSeconds,
    },
  });
});

/* ----------------------------------- jobs --------------------------------- */

const jobSchema = z.object({
  uploaded_video_id: z.string().uuid(),
  project_title: z.string().trim().min(1).max(120).optional(),
  category: z.enum(CATEGORIES),
  aspect_ratio: z.enum(ASPECT_RATIOS),
  subtitle_font: z.enum(SUBTITLE_FONTS),
  font_size: z.number().int().min(24).max(120),
  text_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  highlight_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  subtitle_position: z.enum(SUBTITLE_POSITIONS),
  word_highlight: z.boolean(),
  intensity: z.enum(INTENSITIES),
  requested_versions: z.number().int().min(1).max(4),
  prompt: z.string().max(1200).default(""),
  /** Style pack (CapCut-style preset), validated against the server catalogue. */
  preset: z.string().refine((v) => PRESET_IDS.has(v), "Unknown style pack").default("auto"),
  effects: z
    .array(z.string().refine((v) => EFFECT_IDS.has(v), "Unknown effect"))
    .max(8)
    .default([]),
  caption_language: z
    .string()
    .refine((v) => LANGUAGE_CODES.has(v), "Unsupported caption language")
    .default("auto"),
  caption_enabled: z.boolean().default(true),
  caption_animation: z
    .enum(["karaoke", "pop", "slide", "fade", "box", "none"])
    .default("karaoke"),
});

userRouter.post("/jobs", requireAuth, (req, res) => {
  const user = req.user!;
  if (!rateLimit(`job:${user.id}`, 40, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many jobs created. Please wait an hour." });
  }
  const parsed = jobSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message ?? "Invalid editing settings" });
  }
  const data = parsed.data;
  const maxVariations = getSetting("max_variations_per_job");
  if (data.requested_versions > maxVariations) {
    return res.status(400).json({ error: `This studio allows up to ${maxVariations} versions per job` });
  }
  const video = get<any>("SELECT * FROM uploaded_videos WHERE id = ? AND user_id = ?", [
    data.uploaded_video_id,
    user.id,
  ]);
  if (!video) return res.status(404).json({ error: "Upload not found" });

  const entitlement = getEntitlement(user.id);
  if (!entitlement.allowed) {
    return res.status(402).json({
      error: entitlement.reason ?? "No editing credits available",
      entitlement,
    });
  }

  const projectTitle = data.project_title?.trim() || video.original_name.replace(/\.[^.]+$/, "");
  const jobId = newId();

  try {
    tx(() => {
      const projectId = newId();
      run("INSERT INTO projects (id, user_id, title) VALUES (?, ?, ?)", [
        projectId,
        user.id,
        projectTitle.slice(0, 120),
      ]);
      run("UPDATE uploaded_videos SET project_id = ? WHERE id = ?", [projectId, video.id]);
      run(
        `INSERT INTO editing_jobs
           (id, user_id, project_id, uploaded_video_id, category, aspect_ratio, subtitle_font,
            font_size, text_color, highlight_color, subtitle_position, word_highlight, intensity,
            requested_versions, prompt, preset, effects_json, caption_language, caption_enabled,
            caption_animation, status, progress)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0)`,
        [
          jobId,
          user.id,
          projectId,
          video.id,
          data.category,
          data.aspect_ratio,
          data.subtitle_font,
          data.font_size,
          data.text_color,
          data.highlight_color,
          data.subtitle_position,
          data.word_highlight ? 1 : 0,
          data.intensity,
          data.requested_versions,
          data.prompt.trim(),
          data.preset,
          JSON.stringify(data.effects),
          data.caption_language,
          data.caption_enabled ? 1 : 0,
          data.caption_animation,
        ],
      );
    });

    // Server-side entitlement enforcement — the only place a credit is spent.
    const charge = chargeForJob(user.id, jobId);
    if (!charge.charged) {
      run("DELETE FROM editing_jobs WHERE id = ?", [jobId]);
      return res.status(402).json({ error: charge.reason ?? "No credits available", entitlement: charge.entitlement });
    }
    run(
      "UPDATE editing_jobs SET credits_charged = ?, credit_source = ?, subscription_id = ? WHERE id = ?",
      [charge.credits, charge.source, charge.subscriptionId, jobId],
    );
    enqueueJob(jobId);
    res.status(201).json({
      job: { id: jobId },
      charged: { credits: charge.credits, source: charge.source },
      entitlement: getEntitlement(user.id),
    });
  } catch (err: any) {
    refundJobCharge(jobId);
    res.status(500).json({ error: "Could not create the job. Nothing was charged." });
  }
});

userRouter.get("/jobs", requireAuth, (req, res) => {
  const user = req.user!;
  const rows = all<any>(
    `SELECT j.*, v.original_name,
       (SELECT COUNT(*) FROM editing_outputs o WHERE o.job_id = j.id) AS outputs
     FROM editing_jobs j JOIN uploaded_videos v ON v.id = j.uploaded_video_id
     WHERE j.user_id = ? ORDER BY j.created_at DESC LIMIT 100`,
    [user.id],
  );
  res.json({
    jobs: rows.map((j) => ({
      ...j,
      plan_json: undefined,
      transcript_json: undefined,
    })),
  });
});

function jobPayload(job: any) {
  const video = get<any>("SELECT * FROM uploaded_videos WHERE id = ?", [job.uploaded_video_id]);
  const outputs = all<any>(
    "SELECT * FROM editing_outputs WHERE job_id = ? ORDER BY variation_index ASC",
    [job.id],
  );
  const entitlement = getEntitlement(job.user_id);
  let effects: string[] = [];
  try {
    const parsed = JSON.parse(job.effects_json ?? "[]");
    if (Array.isArray(parsed)) effects = parsed.filter((v: unknown) => typeof v === "string");
  } catch {
    effects = [];
  }
  let transcriptSummary: { segments: number; language: string; provider: string } | null = null;
  if (job.transcript_json) {
    try {
      const t = JSON.parse(job.transcript_json);
      transcriptSummary = {
        segments: Array.isArray(t.segments) ? t.segments.length : 0,
        language: String(t.language ?? "unknown"),
        provider: String(t.provider ?? "unknown"),
      };
    } catch {
      transcriptSummary = null;
    }
  }
  return {
    job: {
      ...job,
      plan: job.plan_json ? JSON.parse(job.plan_json) : null,
      plan_json: undefined,
      transcript_json: undefined,
      effects,
      transcript: transcriptSummary,
    },
    video: video
      ? {
          id: video.id,
          original_name: video.original_name,
          duration_seconds: video.duration_seconds,
          width: video.width,
          height: video.height,
          size_bytes: video.size_bytes,
          mime_type: video.mime_type,
          preview_url: signMediaPath(video.storage_path, job.user_id, 3600),
        }
      : null,
    outputs: outputs.map((o) => ({
      id: o.id,
      label: o.label,
      variation_index: o.variation_index,
      size_bytes: o.size_bytes,
      duration_seconds: o.duration_seconds,
      mime_type: o.mime_type,
      url: signMediaPath(o.storage_path, job.user_id, 1800),
      download_url: signMediaPath(o.storage_path, job.user_id, 1800),
    })),
    entitlement,
  };
}

userRouter.get("/jobs/:id", requireAuth, (req, res) => {
  const job = ownedJob(req.params.id, req.user!.id);
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(jobPayload(job));
});

userRouter.get("/jobs/:id/status", requireAuth, (req, res) => {
  const job = ownedJob(req.params.id, req.user!.id);
  if (!job) return res.status(404).json({ error: "Job not found" });
  const outputs = get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM editing_outputs WHERE job_id = ?",
    [job.id],
  );
  res.json({
    id: job.id,
    status: job.status,
    progress: job.progress,
    error_message: job.error_message,
    setup_requirement: job.setup_requirement,
    outputs: outputs?.n ?? 0,
    updated_at: job.updated_at,
  });
});

userRouter.post("/jobs/:id/retry", requireAuth, (req, res) => {
  const job = ownedJob(req.params.id, req.user!.id);
  if (!job) return res.status(404).json({ error: "Job not found" });
  if (!["failed", "awaiting_setup"].includes(job.status)) {
    return res.status(400).json({ error: "This job cannot be retried" });
  }
  const entitlement = getEntitlement(req.user!.id);
  if (!entitlement.allowed) {
    return res.status(402).json({ error: entitlement.reason, entitlement });
  }
  const charge = chargeForJob(req.user!.id, job.id);
  if (!charge.charged) return res.status(402).json({ error: charge.reason, entitlement: charge.entitlement });
  run(
    `UPDATE editing_jobs SET credits_charged = ?, credit_source = ?, subscription_id = ?,
       status = 'queued', progress = 0, error_message = NULL, setup_requirement = NULL, updated_at = ?
     WHERE id = ?`,
    [charge.credits, charge.source, charge.subscriptionId, nowIso(), job.id],
  );
  enqueueJob(job.id);
  res.json({ ok: true, entitlement: getEntitlement(req.user!.id) });
});

/* ------------------------------- notifications ---------------------------- */

userRouter.get("/notifications", requireAuth, (req, res) => {
  const rows = all(
    "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
    [req.user!.id],
  );
  res.json({ notifications: rows });
});

userRouter.post("/notifications/:id/read", requireAuth, (req, res) => {
  run("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?", [
    nowIso(),
    req.params.id,
    req.user!.id,
  ]);
  res.json({ ok: true });
});

userRouter.post("/notifications/read-all", requireAuth, (req, res) => {
  run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [
    nowIso(),
    req.user!.id,
  ]);
  res.json({ ok: true });
});

/* --------------------------------- payments ------------------------------- */

userRouter.get("/payments", requireAuth, (req, res) => {
  const rows = all<any>(
    `SELECT pr.*, p.name AS plan_name
     FROM payment_requests pr JOIN plans p ON p.code = pr.plan_code
     WHERE pr.user_id = ? ORDER BY pr.created_at DESC`,
    [req.user!.id],
  );
  const upi = getSetting("upi");
  res.json({
    payments: rows.map((p) => ({
      ...p,
      screenshot_url: p.screenshot_path ? signMediaPath(p.screenshot_path, p.user_id, 1800) : null,
    })),
    purchases: listPurchases(req.user!.id),
    upi: {
      ...publicSettings().upi,
      qr_url: publicQrUrl(req.user!.id),
    },
  });
});

userRouter.post(
  "/payments",
  requireAuth,
  imageUpload.single("screenshot"),
  (req, res) => {
    const user = req.user!;
    if (!rateLimit(`pay:${user.id}`, 10, 60 * 60 * 1000)) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(429).json({ error: "Too many payment submissions. Try again later." });
    }
    const body = z
      .object({
        plan_code: z.string().min(2).max(40),
        utr: z.string().trim().regex(/^\d{12}$/, "UTR must be exactly 12 digits"),
        amount_inr: z.coerce.number().int().positive(),
      })
      .safeParse(req.body);
    if (!body.success) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ error: body.error.issues[0]?.message ?? "Invalid payment details" });
    }
    const plan = get<any>("SELECT * FROM plans WHERE code = ? AND is_active = 1", [body.data.plan_code]);
    if (!plan) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(404).json({ error: "Plan not available" });
    }
    if (body.data.amount_inr !== plan.price_inr) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({
        error: `Amount must match the plan price of ₹${plan.price_inr}`,
      });
    }
    const upi = getSetting("upi");
    if (!upi.upi_id) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(409).json({
        error:
          "UPI details are not configured yet. The admin must add the payment QR/UPI ID before requests can be submitted.",
      });
    }
    const duplicate = get("SELECT id FROM payment_requests WHERE utr = ?", [body.data.utr]);
    if (duplicate) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      return res.status(409).json({ error: "This UTR/reference number has already been submitted." });
    }

    const id = newId();
    const relative = req.file ? path.relative(process.cwd(), req.file.path) : null;
    try {
      tx(() => {
        run(
          `INSERT INTO payment_requests
             (id, user_id, plan_code, amount_inr, utr, screenshot_path, status)
           VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
          [id, user.id, plan.code, body.data.amount_inr, body.data.utr, relative],
        );
        if (relative) {
          run(
            `INSERT INTO payment_receipts (id, payment_request_id, storage_path, mime_type, size_bytes)
             VALUES (?, ?, ?, ?, ?)`,
            [newId(), id, relative, req.file!.mimetype, req.file!.size],
          );
        }
      });
    } catch (err: any) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      if (String(err?.message).includes("UNIQUE")) {
        return res.status(409).json({ error: "This UTR/reference number has already been submitted." });
      }
      return res.status(500).json({ error: "Could not submit the payment request" });
    }

    res.status(201).json({
      payment: { id, status: "pending", utr: body.data.utr, amount_inr: body.data.amount_inr },
      message: "Payment submitted — waiting for admin approval.",
    });
  },
);

/* --------------------------------- profile -------------------------------- */

userRouter.get("/profile", requireAuth, (req, res) => {
  const user = req.user!;
  const stats = get<any>(
    `SELECT
       (SELECT COUNT(*) FROM editing_jobs WHERE user_id = ?) AS jobs,
       (SELECT COUNT(*) FROM editing_outputs WHERE user_id = ?) AS outputs,
       (SELECT COUNT(*) FROM payment_requests WHERE user_id = ?) AS payments`,
    [user.id, user.id, user.id],
  );
  res.json({ user, stats, entitlement: getEntitlement(user.id), purchases: listPurchases(user.id) });
});

userRouter.patch("/profile", requireAuth, (req, res) => {
  const parsed = z
    .object({ full_name: z.string().trim().min(1).max(120) })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter your name" });
  run("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?", [
    parsed.data.full_name,
    nowIso(),
    req.user!.id,
  ]);
  const user = get<any>("SELECT * FROM users WHERE id = ?", [req.user!.id]);
  res.json({
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      email_verified: Boolean(user.email_verified_at),
    },
  });
});

userRouter.post("/profile/password", requireAuth, async (req, res) => {
  const parsed = z
    .object({ current_password: z.string().min(1), new_password: z.string().min(8).max(200) })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "New password must be at least 8 characters" });
  }
  const row = get<any>("SELECT password_hash FROM users WHERE id = ?", [req.user!.id]);
  if (!row || !(await verifyPassword(parsed.data.current_password, row.password_hash))) {
    return res.status(401).json({ error: "Current password is incorrect" });
  }
  run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", [
    await hashPassword(parsed.data.new_password),
    nowIso(),
    req.user!.id,
  ]);
  res.json({ ok: true });
});

/* ------------------------------ capabilities ------------------------------ */

userRouter.get("/capabilities", requireAuth, async (_req, res) => {
  const ffmpeg = await checkFfmpeg();
  res.json({
    rendering: {
      ready: ffmpeg.available,
      detail: ffmpeg.available
        ? ffmpeg.version
        : "FFmpeg worker not installed on the server — jobs are saved and queued until setup completes.",
    },
    ai: {
      primary_configured: Boolean(env.openaiKey),
      fallback_configured: Boolean(env.geminiKey),
      detail:
        env.openaiKey || env.geminiKey
          ? "AI planner connected."
          : "AI provider keys are not configured — the admin must add server-side secrets.",
    },
  });
});
