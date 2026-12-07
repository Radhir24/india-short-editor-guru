import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAdmin } from "../auth";
import { all, audit, get, newId, notify, nowIso, run, tx } from "../db";
import { env, storagePaths } from "../env";
import {
  createSubscriptionFromPlan,
  expireStaleSubscriptions,
  getEntitlement,
  getPlan,
} from "../entitlements";
import { getSetting, setSetting } from "../settings";
import { signMediaPath } from "../storage";
import { checkFfmpeg, ffmpegStatusSummary } from "../worker/media";
import { queueStats, retryJob } from "../worker/queue";
import { checkProviderHealth, logProvider, providerConfig } from "../ai/providers";

export const adminRouter = Router();
adminRouter.use(requireAdmin);

const qrUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(storagePaths.settings, { recursive: true });
      cb(null, storagePaths.settings);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() === ".png" ? ".png" : ".jpg";
      cb(null, `upi-qr${ext}`);
    },
  }),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Upload a PNG or JPG image"));
    }
    cb(null, true);
  },
});

/* -------------------------------- overview -------------------------------- */

adminRouter.get("/overview", async (_req, res) => {
  expireStaleSubscriptions();
  const counts = get<any>(
    `SELECT
      (SELECT COUNT(*) FROM users) AS users,
      (SELECT COUNT(*) FROM users WHERE email_verified_at IS NOT NULL) AS verified_users,
      (SELECT COUNT(*) FROM users WHERE role = 'admin' AND email_verified_at IS NOT NULL) AS admins,
      (SELECT COUNT(*) FROM subscriptions WHERE status = 'active' AND expires_at > ?) AS active_subs,
      (SELECT COUNT(*) FROM payment_requests WHERE status = 'pending') AS pending_payments,
      (SELECT COUNT(*) FROM payment_requests WHERE status = 'approved') AS approved_payments,
      (SELECT COALESCE(SUM(amount_inr), 0) FROM payment_requests WHERE status = 'approved') AS revenue,
      (SELECT COUNT(*) FROM editing_jobs) AS jobs,
      (SELECT COUNT(*) FROM editing_jobs WHERE status IN ('queued','analyzing','planning','rendering')) AS jobs_running,
      (SELECT COUNT(*) FROM editing_jobs WHERE status = 'completed') AS jobs_completed,
      (SELECT COUNT(*) FROM editing_jobs WHERE status = 'awaiting_setup') AS jobs_awaiting_setup,
      (SELECT COUNT(*) FROM editing_jobs WHERE status = 'failed') AS jobs_failed,
      (SELECT COUNT(*) FROM editing_outputs) AS outputs`,
    [nowIso()],
  );
  const ffmpeg = await checkFfmpeg(true);
  const upi = getSetting("upi");
  const adminRow = get<{ email: string; email_verified_at: string | null }>(
    "SELECT email, email_verified_at FROM users WHERE email = ?",
    [getSetting("intended_admin_email")],
  );
  res.json({
    counts,
    queue: queueStats(),
    setup: {
      upi_configured: Boolean(upi.upi_id),
      upi_qr_uploaded: Boolean(upi.qr_path),
      ffmpeg: ffmpegStatusSummary(ffmpeg),
      ai_primary_configured: Boolean(env.openaiKey),
      ai_fallback_configured: Boolean(env.geminiKey),
      intended_admin_email: getSetting("intended_admin_email"),
      intended_admin_registered: Boolean(adminRow),
      intended_admin_verified: Boolean(adminRow?.email_verified_at),
      worker_paused: getSetting("worker_paused"),
    },
    recent_audit: all(
      `SELECT a.*, u.email AS admin_email FROM admin_audit_log a
       LEFT JOIN users u ON u.id = a.admin_user_id
       ORDER BY a.created_at DESC LIMIT 8`,
    ),
  });
});

/* -------------------------------- payments -------------------------------- */

adminRouter.get("/payments", (req, res) => {
  const status = String(req.query.status ?? "pending");
  const valid = ["pending", "approved", "rejected", "all"];
  const filter = valid.includes(status) ? status : "pending";
  const rows = all<any>(
    `SELECT pr.*, u.email, u.full_name, p.name AS plan_name, p.duration_hours, p.quota_total,
            p.unlimited, reviewer.email AS reviewer_email
     FROM payment_requests pr
     JOIN users u ON u.id = pr.user_id
     JOIN plans p ON p.code = pr.plan_code
     LEFT JOIN users reviewer ON reviewer.id = pr.reviewed_by
     ${filter === "all" ? "" : "WHERE pr.status = ?"}
     ORDER BY pr.created_at DESC LIMIT 200`,
    filter === "all" ? [] : [filter],
  );
  res.json({
    payments: rows.map((p) => ({
      id: p.id,
      user_email: p.email,
      user_name: p.full_name,
      user_id: p.user_id,
      plan_code: p.plan_code,
      plan_name: p.plan_name,
      amount_inr: p.amount_inr,
      utr: p.utr,
      status: p.status,
      admin_note: p.admin_note,
      created_at: p.created_at,
      reviewed_at: p.reviewed_at,
      reviewer_email: p.reviewer_email,
      subscription_id: p.subscription_id,
      screenshot_url: p.screenshot_path ? signMediaPath(p.screenshot_path, p.user_id, 1800) : null,
    })),
    counts: get<any>(
      `SELECT
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected
       FROM payment_requests`,
    ),
  });
});

adminRouter.post("/payments/:id/approve", (req, res) => {
  const admin = req.user!;
  const id = req.params.id;
  const payment = get<any>("SELECT * FROM payment_requests WHERE id = ?", [id]);
  if (!payment) return res.status(404).json({ error: "Payment request not found" });
  if (payment.status !== "pending") {
    return res.status(409).json({ error: `This request is already ${payment.status}` });
  }
  const plan = getPlan(payment.plan_code);
  if (!plan) return res.status(400).json({ error: "Plan no longer exists" });

  const result = tx(() => {
    const subId = createSubscriptionFromPlan(payment.user_id, plan, "payment", payment.id);
    run(
      `UPDATE payment_requests SET status = 'approved', reviewed_by = ?, reviewed_at=?,
         subscription_id = ?, admin_note = ?
       WHERE id = ? AND status = 'pending'`,
      [admin.id, nowIso(), subId, "Approved by admin", id],
    );
    return subId;
  });

  audit(admin.id, "payment.approve", "payment_request", id, {
    user_id: payment.user_id,
    plan_code: plan.code,
    amount_inr: payment.amount_inr,
    utr: payment.utr,
    subscription_id: result,
  });
  notify(
    payment.user_id,
    "Payment approved",
    `${plan.name} is now active. ${plan.unlimited ? "Unlimited jobs" : `${plan.quota_total} video credit${plan.quota_total === 1 ? "" : "s"}`} valid for ${Math.round(plan.duration_hours / 24)} day${Math.round(plan.duration_hours / 24) === 1 ? "" : "s"}.`,
    "success",
  );
  res.json({ ok: true, subscription_id: result });
});

adminRouter.post("/payments/:id/reject", (req, res) => {
  const admin = req.user!;
  const parsed = z
    .object({ reason: z.string().trim().min(3, "Give a short reason").max(400) })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const payment = get<any>("SELECT * FROM payment_requests WHERE id = ?", [req.params.id]);
  if (!payment) return res.status(404).json({ error: "Payment request not found" });
  if (payment.status !== "pending") {
    return res.status(409).json({ error: `This request is already ${payment.status}` });
  }
  run(
    `UPDATE payment_requests SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?
     WHERE id = ? AND status = 'pending'`,
    [parsed.data.reason, admin.id, nowIso(), payment.id],
  );
  audit(admin.id, "payment.reject", "payment_request", payment.id, {
    user_id: payment.user_id,
    utr: payment.utr,
    reason: parsed.data.reason,
  });
  notify(
    payment.user_id,
    "Payment request rejected",
    `Reason: ${parsed.data.reason}. If you believe this is a mistake, contact support with UTR ${payment.utr}.`,
    "error",
  );
  res.json({ ok: true });
});

/* ---------------------------------- users --------------------------------- */

adminRouter.get("/users", (req, res) => {
  const q = String(req.query.q ?? "").trim();
  const rows = all<any>(
    `SELECT u.id, u.email, u.full_name, u.role, u.email_verified_at, u.free_credit_used, u.created_at,
       (SELECT COUNT(*) FROM editing_jobs j WHERE j.user_id = u.id) AS jobs,
       (SELECT COUNT(*) FROM payment_requests p WHERE p.user_id = u.id) AS payments,
       (SELECT COALESCE(SUM(p.amount_inr),0) FROM payment_requests p WHERE p.user_id = u.id AND p.status='approved') AS paid_inr
     FROM users u
     ${q ? "WHERE u.email LIKE ? OR u.full_name LIKE ?" : ""}
     ORDER BY u.created_at DESC LIMIT 200`,
    q ? [`%${q}%`, `%${q}%`] : [],
  );
  res.json({
    users: rows.map((u) => ({
      ...u,
      email_verified: Boolean(u.email_verified_at),
      free_credit_used: Boolean(u.free_credit_used),
      entitlement: getEntitlement(u.id),
    })),
  });
});

adminRouter.post("/users/:id/grant-plan", (req, res) => {
  const admin = req.user!;
  const parsed = z.object({ plan_code: z.string().min(2), note: z.string().max(200).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose a plan" });
  const plan = getPlan(parsed.data.plan_code);
  const user = get<any>("SELECT id, email FROM users WHERE id = ?", [req.params.id]);
  if (!plan) return res.status(404).json({ error: "Plan not found" });
  if (!user) return res.status(404).json({ error: "User not found" });
  const subId = createSubscriptionFromPlan(user.id, plan, "manual_grant", null);
  audit(admin.id, "subscription.grant", "user", user.id, {
    plan_code: plan.code,
    subscription_id: subId,
    note: parsed.data.note ?? null,
  });
  notify(user.id, "Plan added to your account", `${plan.name} was added by the studio team.`, "success");
  res.json({ ok: true, subscription_id: subId });
});

adminRouter.post("/users/:id/cancel-subscription", (req, res) => {
  const admin = req.user!;
  const parsed = z.object({ subscription_id: z.string().min(5) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Subscription required" });
  const sub = get<any>("SELECT * FROM subscriptions WHERE id = ? AND user_id = ?", [
    parsed.data.subscription_id,
    req.params.id,
  ]);
  if (!sub) return res.status(404).json({ error: "Subscription not found" });
  run("UPDATE subscriptions SET status = 'cancelled' WHERE id = ?", [sub.id]);
  audit(admin.id, "subscription.cancel", "subscription", sub.id, {
    user_id: req.params.id,
    plan_code: sub.plan_code,
  });
  notify(req.params.id, "Subscription cancelled", "An admin cancelled one of your plan subscriptions.", "warning");
  res.json({ ok: true });
});

adminRouter.post("/users/:id/role", (req, res) => {
  const admin = req.user!;
  const parsed = z.object({ role: z.enum(["user", "admin"]) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid role" });
  const target = get<any>("SELECT * FROM users WHERE id = ?", [req.params.id]);
  if (!target) return res.status(404).json({ error: "User not found" });
  if (parsed.data.role === "admin" && !target.email_verified_at) {
    return res.status(400).json({ error: "Only verified accounts can be promoted to admin" });
  }
  if (target.id === admin.id && parsed.data.role === "user") {
    return res.status(400).json({ error: "You cannot remove your own admin access" });
  }
  run("UPDATE users SET role = ?, updated_at = ? WHERE id = ?", [parsed.data.role, nowIso(), target.id]);
  audit(admin.id, "user.role_change", "user", target.id, {
    from: target.role,
    to: parsed.data.role,
    email: target.email,
  });
  notify(
    target.id,
    parsed.data.role === "admin" ? "Admin access granted" : "Admin access removed",
    parsed.data.role === "admin"
      ? "You can now open the admin dashboard."
      : "Your account is now a standard creator account.",
    "info",
  );
  res.json({ ok: true });
});

/* ---------------------------------- plans --------------------------------- */

adminRouter.get("/plans", (_req, res) => {
  res.json({ plans: all("SELECT * FROM plans ORDER BY sort_order ASC") });
});

adminRouter.put("/plans/:code", (req, res) => {
  const admin = req.user!;
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      tagline: z.string().trim().max(120).optional(),
      description: z.string().trim().max(400).optional(),
      price_inr: z.number().int().min(0).max(100000).optional(),
      duration_hours: z.number().int().min(1).max(24 * 365).optional(),
      quota_total: z.number().int().min(1).max(10000).nullable().optional(),
      daily_limit: z.number().int().min(1).max(1000).nullable().optional(),
      unlimited: z.boolean().optional(),
      is_active: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const plan = get<any>("SELECT * FROM plans WHERE code = ?", [req.params.code]);
  if (!plan) return res.status(404).json({ error: "Plan not found" });
  const d = parsed.data;
  const unlimited = d.unlimited ?? Boolean(plan.unlimited);
  run(
    `UPDATE plans SET name = ?, tagline = ?, description = ?, price_inr = ?, duration_hours = ?,
       quota_total = ?, daily_limit = ?, unlimited = ?, is_active = ?, updated_at = ?
     WHERE code = ?`,
    [
      d.name ?? plan.name,
      d.tagline ?? plan.tagline,
      d.description ?? plan.description,
      d.price_inr ?? plan.price_inr,
      d.duration_hours ?? plan.duration_hours,
      unlimited ? null : d.quota_total === undefined ? plan.quota_total : d.quota_total,
      d.daily_limit === undefined ? plan.daily_limit : d.daily_limit,
      unlimited ? 1 : 0,
      d.is_active === undefined ? plan.is_active : d.is_active ? 1 : 0,
      nowIso(),
      plan.code,
    ],
  );
  audit(admin.id, "plan.update", "plan", plan.code, { changes: d });
  res.json({ ok: true, plan: get("SELECT * FROM plans WHERE code = ?", [plan.code]) });
});

/* --------------------------------- settings ------------------------------- */

adminRouter.get("/settings", async (_req, res) => {
  const ffmpeg = await checkFfmpeg(true);
  res.json({
    settings: {
      intended_admin_email: getSetting("intended_admin_email"),
      upi: getSetting("upi"),
      credits_per_source_job: getSetting("credits_per_source_job"),
      max_variations_per_job: getSetting("max_variations_per_job"),
      fair_use_daily_limit: getSetting("fair_use_daily_limit"),
      ai_plan_required: getSetting("ai_plan_required"),
      worker_paused: getSetting("worker_paused"),
    },
    plans: all("SELECT * FROM plans ORDER BY sort_order ASC"),
    providers: providerConfig(),
    ffmpeg: ffmpegStatusSummary(ffmpeg),
    limits: {
      max_video_duration_seconds: env.maxVideoDurationSeconds,
      max_video_size_mb: env.maxVideoSizeMb,
      render_concurrency: env.renderConcurrency,
    },
    secrets_notice:
      "API keys are read from server environment variables only. They are never stored in the database, shown in this dashboard, or sent to the browser.",
  });
});

adminRouter.put("/settings", (req, res) => {
  const admin = req.user!;
  const parsed = z
    .object({
      intended_admin_email: z.string().trim().email().max(200).optional(),
      upi_id: z.string().trim().max(120).optional(),
      payee_name: z.string().trim().max(120).optional(),
      note: z.string().trim().max(300).optional(),
      credits_per_source_job: z.number().int().min(1).max(10).optional(),
      max_variations_per_job: z.number().int().min(1).max(4).optional(),
      fair_use_daily_limit: z.number().int().min(1).max(200).optional(),
      ai_plan_required: z.boolean().optional(),
      worker_paused: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;
  const before = {
    intended_admin_email: getSetting("intended_admin_email"),
    credits_per_source_job: getSetting("credits_per_source_job"),
    max_variations_per_job: getSetting("max_variations_per_job"),
    fair_use_daily_limit: getSetting("fair_use_daily_limit"),
    ai_plan_required: getSetting("ai_plan_required"),
    worker_paused: getSetting("worker_paused"),
    upi: getSetting("upi"),
  };

  if (d.intended_admin_email !== undefined) {
    setSetting("intended_admin_email", d.intended_admin_email.toLowerCase(), admin.id);
    // The currently signed-in admin keeps access; the new allowlisted identity
    // only becomes admin after it registers AND verifies its email.
  }
  if (
    d.upi_id !== undefined ||
    d.payee_name !== undefined ||
    d.note !== undefined
  ) {
    const upi = getSetting("upi");
    setSetting(
      "upi",
      {
        ...upi,
        upi_id: d.upi_id ?? upi.upi_id,
        payee_name: d.payee_name ?? upi.payee_name,
        note: d.note ?? upi.note,
        updated_at: nowIso(),
      },
      admin.id,
    );
  }
  if (d.credits_per_source_job !== undefined) setSetting("credits_per_source_job", d.credits_per_source_job, admin.id);
  if (d.max_variations_per_job !== undefined) setSetting("max_variations_per_job", d.max_variations_per_job, admin.id);
  if (d.fair_use_daily_limit !== undefined) setSetting("fair_use_daily_limit", d.fair_use_daily_limit, admin.id);
  if (d.ai_plan_required !== undefined) setSetting("ai_plan_required", d.ai_plan_required, admin.id);
  if (d.worker_paused !== undefined) setSetting("worker_paused", d.worker_paused, admin.id);

  audit(admin.id, "settings.update", "app_settings", "global", { before, after: d });
  res.json({ ok: true });
});

adminRouter.post("/settings/qr", qrUpload.single("qr"), (req, res) => {
  const admin = req.user!;
  if (!req.file) return res.status(400).json({ error: "Choose a QR image to upload" });
  if (!getSetting("upi").upi_id) {
    fs.rmSync(req.file.path, { force: true });
    return res.status(409).json({ error: "Set the UPI ID and payee name before uploading the QR" });
  }
  const upi = getSetting("upi");
  const previous = upi.qr_path;
  const relative = path.relative(process.cwd(), req.file.path);
  setSetting("upi", { ...upi, qr_path: relative, updated_at: nowIso() }, admin.id);
  if (previous && previous !== relative) {
    try {
      fs.rmSync(path.resolve(process.cwd(), previous), { force: true });
    } catch {
      /* ignore */
    }
  }
  audit(admin.id, "settings.upi_qr_upload", "app_settings", "upi", {
    bytes: req.file.size,
    mimetype: req.file.mimetype,
  });
  res.json({ ok: true, qr_url: signMediaPath(relative, admin.id, 600) });
});

adminRouter.delete("/settings/qr", (req, res) => {
  const admin = req.user!;
  const upi = getSetting("upi");
  if (upi.qr_path) {
    try {
      fs.rmSync(path.resolve(process.cwd(), upi.qr_path), { force: true });
    } catch {
      /* ignore */
    }
  }
  setSetting("upi", { ...upi, qr_path: null, updated_at: nowIso() }, admin.id);
  audit(admin.id, "settings.upi_qr_delete", "app_settings", "upi", {});
  res.json({ ok: true });
});

/* -------------------------------- providers ------------------------------- */

adminRouter.get("/providers", async (req, res) => {
  const probe = String(req.query.probe ?? "") === "1";
  const statuses = await checkProviderHealth(probe);
  const logs = all(
    `SELECT id, provider, operation, status, http_status, latency_ms, error_code, error_message, created_at
     FROM provider_logs ORDER BY created_at DESC LIMIT 30`,
  );
  res.json({
    providers: statuses,
    logs,
    config_note:
      "Keys live only in server environment variables (OPENAI_API_KEY, GEMINI_API_KEY). Values are never returned by this API.",
    models: { openai: env.openaiModel, gemini: env.geminiModel },
  });
});

/* ----------------------------------- jobs --------------------------------- */

adminRouter.get("/jobs", (req, res) => {
  const status = String(req.query.status ?? "all");
  const rows = all<any>(
    `SELECT j.id, j.user_id, u.email, j.category, j.aspect_ratio, j.intensity, j.status, j.progress,
            j.requested_versions, j.provider, j.credit_source, j.credits_charged, j.error_message,
            j.setup_requirement, j.created_at, j.completed_at, v.original_name
     FROM editing_jobs j
     JOIN users u ON u.id = j.user_id
     JOIN uploaded_videos v ON v.id = j.uploaded_video_id
     ${status !== "all" ? "WHERE j.status = ?" : ""}
     ORDER BY j.created_at DESC LIMIT 200`,
    status !== "all" ? [status] : [],
  );
  res.json({ jobs: rows });
});

adminRouter.post("/jobs/:id/retry", (req, res) => {
  const admin = req.user!;
  const job = get<any>("SELECT * FROM editing_jobs WHERE id = ?", [req.params.id]);
  if (!job) return res.status(404).json({ error: "Job not found" });
  if (!["failed", "awaiting_setup", "queued"].includes(job.status)) {
    return res.status(400).json({ error: "Only failed or awaiting-setup jobs can be retried" });
  }
  const ok = retryJob(job.id);
  if (!ok) return res.status(400).json({ error: "Could not requeue the job" });
  audit(admin.id, "job.retry", "editing_job", job.id, { user_id: job.user_id, status: job.status });
  logProvider({
    jobId: job.id,
    provider: "worker",
    operation: "admin_retry",
    status: "success",
    errorMessage: `Requeued by ${admin.email}`,
  });
  res.json({ ok: true });
});

/* ----------------------------------- logs --------------------------------- */

adminRouter.get("/logs", (_req, res) => {
  res.json({
    usage: all(
      `SELECT l.*, u.email FROM usage_ledger l LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC LIMIT 100`,
    ),
    provider_logs: all(
      `SELECT p.*, u.email FROM provider_logs p LEFT JOIN users u ON u.id = p.user_id
       ORDER BY p.created_at DESC LIMIT 100`,
    ),
    audit: all(
      `SELECT a.*, u.email AS admin_email FROM admin_audit_log a
       LEFT JOIN users u ON u.id = a.admin_user_id
       ORDER BY a.created_at DESC LIMIT 100`,
    ),
  });
});
