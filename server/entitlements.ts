import { all, get, istDate, newId, nextIstMidnight, nowIso, run, tx } from "./db";
import { getSetting } from "./settings";

export type PlanRow = {
  code: string;
  name: string;
  tagline: string | null;
  description: string | null;
  price_inr: number;
  duration_hours: number;
  quota_total: number | null;
  daily_limit: number | null;
  unlimited: number;
  is_active: number;
  sort_order: number;
};

export type SubscriptionRow = {
  id: string;
  user_id: string;
  plan_code: string;
  status: "active" | "expired" | "cancelled";
  started_at: string;
  expires_at: string;
  credits_total: number | null;
  credits_used: number;
  source: string;
  created_at: string;
};

export type Entitlement = {
  allowed: boolean;
  source: "free" | "plan" | "none";
  reason: string | null;
  subscription: (SubscriptionRow & { plan: PlanRow }) | null;
  remaining: number | null; // null = unlimited
  daily_remaining: number | null;
  free_credit_available: boolean;
  expires_at: string | null;
  resets_at: string | null; // next IST midnight when a daily window applies
};

export function getActivePlan(): PlanRow[] {
  return all<PlanRow>("SELECT * FROM plans WHERE is_active = 1 ORDER BY sort_order ASC");
}

export function getPlan(code: string) {
  return get<PlanRow>("SELECT * FROM plans WHERE code = ?", [code]);
}

/** Lazily expires subscriptions whose validity window has passed. */
export function expireStaleSubscriptions(userId?: string) {
  const sql = `UPDATE subscriptions SET status = 'expired'
               WHERE status = 'active' AND expires_at <= ? ${userId ? "AND user_id = ?" : ""}`;
  run(sql, userId ? [nowIso(), userId] : [nowIso()]);
}

export function activeSubscription(userId: string) {
  expireStaleSubscriptions(userId);
  const sub = get<SubscriptionRow>(
    `SELECT * FROM subscriptions
     WHERE user_id = ? AND status = 'active' AND expires_at > ?
     ORDER BY started_at DESC LIMIT 1`,
    [userId, nowIso()],
  );
  if (!sub) return null;
  const plan = getPlan(sub.plan_code);
  if (!plan) return null;
  return { ...sub, plan };
}

function chargedToday(subscriptionId: string) {
  const row = get<{ n: number }>(
    `SELECT COALESCE(SUM(ABS(credits_delta)), 0) AS n FROM usage_ledger
     WHERE subscription_id = ? AND entry_type = 'job_charge' AND ist_date = ?`,
    [subscriptionId, istDate()],
  );
  return row?.n ?? 0;
}

function dailyLimitFor(sub: SubscriptionRow & { plan: PlanRow }) {
  if (sub.plan.unlimited) return getSetting("fair_use_daily_limit");
  return sub.plan.daily_limit;
}

/** Read-only entitlement snapshot used by the dashboard and pre-flight checks. */
export function getEntitlement(userId: string): Entitlement {
  const user = get<{ free_credit_used: number }>(
    "SELECT free_credit_used FROM users WHERE id = ?",
    [userId],
  );
  const freeAvailable = !user || Number(user.free_credit_used) === 0;
  const sub = activeSubscription(userId);

  if (sub) {
    const unlimited = Boolean(sub.plan.unlimited);
    const remaining = unlimited ? null : Math.max(0, (sub.credits_total ?? 0) - sub.credits_used);
    const limit = dailyLimitFor(sub);
    const usedToday = chargedToday(sub.id);
    const dailyRemaining = limit === null ? null : Math.max(0, limit - usedToday);

    let reason: string | null = null;
    if (!unlimited && (remaining ?? 0) <= 0) reason = "Your plan's video credits are used up";
    else if (dailyRemaining !== null && dailyRemaining <= 0)
      reason = unlimited
        ? "Daily fair-use limit reached — resets at midnight IST"
        : "Daily limit reached — resets at midnight IST";

    return {
      allowed: !reason,
      source: reason ? "none" : "plan",
      reason,
      subscription: sub,
      remaining,
      daily_remaining: dailyRemaining,
      free_credit_available: freeAvailable,
      expires_at: sub.expires_at,
      resets_at: sub.plan.daily_limit || unlimited ? nextIstMidnight() : null,
    };
  }

  return {
    allowed: freeAvailable,
    source: freeAvailable ? "free" : "none",
    reason: freeAvailable
      ? null
      : "Your free edit has been used. Choose a plan to keep editing.",
    subscription: null,
    remaining: freeAvailable ? 1 : 0,
    daily_remaining: null,
    free_credit_available: freeAvailable,
    expires_at: null,
    resets_at: null,
  };
}

export type ChargeResult = {
  charged: boolean;
  source: "free" | "plan" | "none";
  subscriptionId: string | null;
  credits: number;
  reason: string | null;
  entitlement: Entitlement;
};

/**
 * Atomically consumes one credit for a newly submitted editing job.
 * The client never supplies credit counters — this is the only path that spends quota.
 */
export function chargeForJob(userId: string, jobId: string): ChargeResult {
  const credits = Math.max(1, getSetting("credits_per_source_job"));
  return tx(() => {
    expireStaleSubscriptions(userId);
    const ent = getEntitlement(userId);

    if (ent.subscription && !ent.reason) {
      const sub = ent.subscription;
      const unlimited = Boolean(sub.plan.unlimited);
      if (!unlimited) {
        const remaining = (sub.credits_total ?? 0) - sub.credits_used;
        if (remaining < credits) {
          return {
            charged: false,
            source: "none",
            subscriptionId: null,
            credits: 0,
            reason: "Not enough video credits left on this plan",
            entitlement: ent,
          } as ChargeResult;
        }
        run(
          "UPDATE subscriptions SET credits_used = credits_used + ? WHERE id = ? AND credits_used = ?",
          [credits, sub.id, sub.credits_used],
        );
      }
      run(
        `INSERT INTO usage_ledger
           (id, user_id, subscription_id, job_id, entry_type, credits_delta, ist_date, note)
         VALUES (?, ?, ?, ?, 'job_charge', ?, ?, ?)`,
        [newId(), userId, sub.id, jobId, -credits, istDate(), `Job charge (${sub.plan.name})`],
      );
      return {
        charged: true,
        source: "plan",
        subscriptionId: sub.id,
        credits,
        reason: null,
        entitlement: ent,
      } as ChargeResult;
    }

    if (ent.free_credit_available) {
      const updated = run(
        "UPDATE users SET free_credit_used = 1, updated_at = ? WHERE id = ? AND free_credit_used = 0",
        [nowIso(), userId],
      );
      if (Number(updated.changes) === 0) {
        return {
          charged: false,
          source: "none",
          subscriptionId: null,
          credits: 0,
          reason: "Free credit already used",
          entitlement: ent,
        } as ChargeResult;
      }
      run(
        `INSERT INTO usage_ledger
           (id, user_id, subscription_id, job_id, entry_type, credits_delta, ist_date, note)
         VALUES (?, ?, NULL, ?, 'free_grant', -1, ?, 'One-time free edit')`,
        [newId(), userId, jobId, istDate()],
      );
      return {
        charged: true,
        source: "free",
        subscriptionId: null,
        credits: 1,
        reason: null,
        entitlement: ent,
      } as ChargeResult;
    }

    return {
      charged: false,
      source: "none",
      subscriptionId: null,
      credits: 0,
      reason: ent.reason ?? "No credits available",
      entitlement: ent,
    } as ChargeResult;
  });
}

/** Returns a charge when a job never produced output (failed / setup required). Idempotent. */
export function refundJobCharge(jobId: string) {
  tx(() => {
    const job = get<{
      id: string;
      user_id: string;
      credit_source: string;
      subscription_id: string | null;
      credits_charged: number;
    }>("SELECT * FROM editing_jobs WHERE id = ?", [jobId]);
    if (!job || job.credit_source === "none") return;
    const existing = get<{ id: string }>(
      "SELECT id FROM usage_ledger WHERE job_id = ? AND entry_type = 'refund'",
      [jobId],
    );
    if (existing) return;

    if (job.credit_source === "plan" && job.subscription_id) {
      run(
        "UPDATE subscriptions SET credits_used = MAX(0, credits_used - ?) WHERE id = ?",
        [job.credits_charged, job.subscription_id],
      );
    } else if (job.credit_source === "free") {
      // The one-time free credit is restored only if no other job consumed it.
      const other = get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM editing_jobs
         WHERE user_id = ? AND credit_source = 'free' AND id != ?`,
        [job.user_id, jobId],
      );
      if ((other?.n ?? 0) === 0) {
        run("UPDATE users SET free_credit_used = 0 WHERE id = ?", [job.user_id]);
      }
    }
    run(
      `INSERT INTO usage_ledger
         (id, user_id, subscription_id, job_id, entry_type, credits_delta, ist_date, note)
       VALUES (?, ?, ?, ?, 'refund', ?, ?, 'Refund: job produced no output')`,
      [
        newId(),
        job.user_id,
        job.subscription_id,
        jobId,
        job.credits_charged,
        istDate(),
      ],
    );
    run("UPDATE editing_jobs SET credit_source = 'none', credits_charged = 0 WHERE id = ?", [jobId]);
  });
}

export function createSubscriptionFromPlan(
  userId: string,
  plan: PlanRow,
  source: "payment" | "manual_grant",
  paymentRequestId: string | null,
  startAt = new Date(),
) {
  const id = newId();
  const expires = new Date(startAt.getTime() + plan.duration_hours * 3600 * 1000);
  run(
    `INSERT INTO subscriptions
       (id, user_id, plan_code, status, started_at, expires_at, credits_total, credits_used, source,
        payment_request_id)
     VALUES (?, ?, ?, 'active', ?, ?, ?, 0, ?, ?)`,
    [
      id,
      userId,
      plan.code,
      startAt.toISOString(),
      expires.toISOString(),
      plan.unlimited ? null : plan.quota_total,
      source,
      paymentRequestId,
    ],
  );
  if (plan.quota_total) {
    run(
      `INSERT INTO usage_ledger
         (id, user_id, subscription_id, job_id, entry_type, credits_delta, ist_date, note)
       VALUES (?, ?, ?, NULL, 'plan_grant', ?, ?, ?)`,
      [newId(), userId, id, plan.quota_total, istDate(startAt), `Plan activated: ${plan.name}`],
    );
  }
  return id;
}

export function listPurchases(userId: string) {
  expireStaleSubscriptions(userId);
  return all(
    `SELECT s.*, p.name AS plan_name, p.unlimited AS plan_unlimited, pr.utr, pr.status AS payment_status
     FROM subscriptions s
     JOIN plans p ON p.code = s.plan_code
     LEFT JOIN payment_requests pr ON pr.id = s.payment_request_id
     WHERE s.user_id = ?
     ORDER BY s.created_at DESC`,
    [userId],
  );
}
