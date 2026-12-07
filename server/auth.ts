import crypto from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { all, get, newId, nowIso, run } from "./db";
import { env, requireSessionSecret } from "./env";
import { getSetting } from "./settings";

const scryptAsync = promisify(crypto.scrypt);

export const SESSION_COOKIE = "iseg_session";
const SESSION_TTL_DAYS = 30;

export type PublicUser = {
  id: string;
  email: string;
  full_name: string | null;
  role: "user" | "admin";
  email_verified: boolean;
  created_at: string;
  free_credit_used: boolean;
};

export type AuthedUser = PublicUser;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthedUser;
      sessionId?: string;
    }
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "hex");
  const expected = Buffer.from(parts[2], "hex");
  const actual = (await scryptAsync(password, salt, expected.length)) as Buffer;
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

export function toPublicUser(row: any): PublicUser {
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name ?? null,
    role: row.role,
    email_verified: Boolean(row.email_verified_at),
    created_at: row.created_at,
    free_credit_used: Boolean(row.free_credit_used),
  };
}

export function createSession(userId: string, userAgent: string | null): string {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 864e5).toISOString();
  run(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent)
     VALUES (?, ?, ?, ?, ?)`,
    [newId(), userId, sha256(token), expiresAt, userAgent?.slice(0, 400) ?? null],
  );
  return token;
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProd,
    maxAge: SESSION_TTL_DAYS * 864e5,
    path: "/",
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

export function destroySession(token: string | undefined) {
  if (!token) return;
  run("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
}

/** Resolves the signed cookie to a user. Never trusts client-provided IDs/roles. */
export function loadUser(req: Request) {
  requireSessionSecret();
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token || typeof token !== "string") return;
  const session = get<{ id: string; user_id: string; expires_at: string }>(
    "SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?",
    [sha256(token)],
  );
  if (!session) return;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    run("DELETE FROM sessions WHERE id = ?", [session.id]);
    return;
  }
  const user = get("SELECT * FROM users WHERE id = ?", [session.user_id]);
  if (!user) return;
  req.user = toPublicUser(user);
  req.sessionId = session.id;
}

export function sessionMiddleware(req: Request, _res: Response, next: NextFunction) {
  try {
    loadUser(req);
  } catch (err) {
    return next(err);
  }
  next();
}

/** Basic same-origin enforcement for state-changing requests (CSRF hardening). */
export function sameOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // native clients / server-to-server send no Origin
  const allowed = new Set<string>([env.appOrigin]);
  if (!env.isProd) {
    allowed.add("http://localhost:3001");
    allowed.add("http://127.0.0.1:3001");
    allowed.add("http://localhost:5173");
  }
  try {
    const originHost = new URL(origin).host;
    const reqHost = req.headers.host ?? "";
    const forwarded = String(req.headers["x-forwarded-host"] ?? "").split(",")[0].trim();
    if (
      originHost === reqHost ||
      (forwarded && originHost === forwarded) ||
      allowed.has(origin.replace(/\/$/, ""))
    ) {
      return next();
    }
  } catch {
    /* fall through */
  }
  res.status(403).json({ error: "Cross-origin request blocked" });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Sign in required" });
  next();
}

export function requireVerified(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Sign in required" });
  if (!req.user.email_verified) {
    return res.status(403).json({ error: "Verify your email address to continue" });
  }
  next();
}

/** Admin gate: role is read from the database on every request. */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: "Sign in required" });
  const row = get<{ role: string; email_verified_at: string | null }>(
    "SELECT role, email_verified_at FROM users WHERE id = ?",
    [req.user.id],
  );
  if (!row || row.role !== "admin" || !row.email_verified_at) {
    return res.status(403).json({ error: "Admin access required" });
  }
  next();
}

export function issueVerificationToken(userId: string) {
  const token = crypto.randomBytes(24).toString("base64url");
  run(
    `INSERT INTO email_verifications (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`,
    [newId(), userId, sha256(token), new Date(Date.now() + 24 * 3600 * 1000).toISOString()],
  );
  return token;
}

/**
 * Consumes a verification token and, when the address is the operator-designated
 * admin identity, promotes the account. Promotion is only possible after a
 * successful email verification — never from a client-supplied email string.
 */
export function verifyEmailToken(token: string) {
  const row = get<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
    "SELECT id, user_id, expires_at, used_at FROM email_verifications WHERE token_hash = ?",
    [sha256(token)],
  );
  if (!row || row.used_at) return { ok: false as const, reason: "invalid" };
  if (new Date(row.expires_at).getTime() < Date.now()) return { ok: false as const, reason: "expired" };

  run("UPDATE email_verifications SET used_at = ? WHERE id = ?", [nowIso(), row.id]);
  run("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?", [
    nowIso(),
    nowIso(),
    row.user_id,
  ]);
  const user = get<any>("SELECT * FROM users WHERE id = ?", [row.user_id]);
  if (!user) return { ok: false as const, reason: "invalid" };

  const intended = getSetting("intended_admin_email").trim().toLowerCase();
  let promoted = false;
  if (user.email.toLowerCase() === intended && user.role !== "admin") {
    run("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?", [nowIso(), user.id]);
    promoted = true;
    run(
      `INSERT INTO admin_audit_log (id, admin_user_id, action, target_type, target_id, meta_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        user.id,
        "admin.bootstrap_promotion",
        "user",
        user.id,
        JSON.stringify({ reason: "verified allowlisted intended admin email" }),
      ],
    );
  }
  return { ok: true as const, promoted, userId: user.id, role: promoted ? "admin" : user.role };
}

/** Simple in-memory sliding-window limiter (per process). */
const buckets = new Map<string, number[]>();
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const entries = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (entries.length >= limit) return false;
  entries.push(now);
  buckets.set(key, entries);
  return true;
}

export function listSessions(userId: string) {
  return all<{ id: string; created_at: string; expires_at: string; user_agent: string | null }>(
    "SELECT id, created_at, expires_at, user_agent FROM sessions WHERE user_id = ? ORDER BY created_at DESC",
    [userId],
  );
}
