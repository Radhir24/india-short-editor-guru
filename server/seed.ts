import { get, nowIso, run } from "./db";
import { DEFAULT_SETTINGS, getSetting, setSetting } from "./settings";

export const PLANS = [
  {
    code: "daily",
    name: "Daily ₹1",
    tagline: "Try one edit, today",
    description: "1 video edit for one day. Daily quota resets at midnight IST.",
    price_inr: 1,
    duration_hours: 24,
    quota_total: 1,
    daily_limit: 1,
    unlimited: 0,
    sort_order: 10,
  },
  {
    code: "weekly",
    name: "Weekly ₹7",
    tagline: "A week of consistent shorts",
    description: "9 video edits total, valid for 7 days.",
    price_inr: 7,
    duration_hours: 24 * 7,
    quota_total: 9,
    daily_limit: null,
    unlimited: 0,
    sort_order: 20,
  },
  {
    code: "monthly",
    name: "Monthly ₹27",
    tagline: "Best for daily creators",
    description: "30 video edits total, valid for 30 days.",
    price_inr: 27,
    duration_hours: 24 * 30,
    quota_total: 30,
    daily_limit: null,
    unlimited: 0,
    sort_order: 30,
  },
  {
    code: "unlimited",
    name: "Unlimited ₹199",
    tagline: "For agencies and high-volume channels",
    description:
      "Unlimited video jobs for 30 days, subject to fair-use infrastructure limits.",
    price_inr: 199,
    duration_hours: 24 * 30,
    quota_total: null,
    daily_limit: null,
    unlimited: 1,
    sort_order: 40,
  },
] as const;

export function seedPlans() {
  for (const plan of PLANS) {
    const existing = get("SELECT code FROM plans WHERE code = ?", [plan.code]);
    if (existing) continue;
    run(
      `INSERT INTO plans
         (code, name, tagline, description, price_inr, duration_hours, quota_total, daily_limit,
          unlimited, is_active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        plan.code,
        plan.name,
        plan.tagline,
        plan.description,
        plan.price_inr,
        plan.duration_hours,
        plan.quota_total,
        plan.daily_limit,
        plan.unlimited,
        plan.sort_order,
      ],
    );
  }
}

export function seedSettings() {
  const row = get("SELECT key FROM app_settings WHERE key = 'intended_admin_email'");
  if (!row) {
    setSetting("intended_admin_email", DEFAULT_SETTINGS.intended_admin_email, null);
  }
  const upiRow = get("SELECT key FROM app_settings WHERE key = 'upi'");
  if (!upiRow) setSetting("upi", DEFAULT_SETTINGS.upi, null);
  if (!get("SELECT key FROM app_settings WHERE key = 'credits_per_source_job'")) {
    setSetting("credits_per_source_job", DEFAULT_SETTINGS.credits_per_source_job, null);
  }
  if (!get("SELECT key FROM app_settings WHERE key = 'max_variations_per_job'")) {
    setSetting("max_variations_per_job", DEFAULT_SETTINGS.max_variations_per_job, null);
  }
  if (!get("SELECT key FROM app_settings WHERE key = 'fair_use_daily_limit'")) {
    setSetting("fair_use_daily_limit", DEFAULT_SETTINGS.fair_use_daily_limit, null);
  }
  if (!get("SELECT key FROM app_settings WHERE key = 'ai_plan_required'")) {
    setSetting("ai_plan_required", DEFAULT_SETTINGS.ai_plan_required, null);
  }
  if (!get("SELECT key FROM app_settings WHERE key = 'worker_paused'")) {
    setSetting("worker_paused", DEFAULT_SETTINGS.worker_paused, null);
  }
  getSetting("intended_admin_email");
  return nowIso();
}
