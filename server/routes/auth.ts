import { Router } from "express";
import { z } from "zod";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  destroySession,
  hashPassword,
  issueVerificationToken,
  listSessions,
  rateLimit,
  requireAuth,
  setSessionCookie,
  toPublicUser,
  verifyEmailToken,
  verifyPassword,
} from "../auth";
import { audit, get, newId, notify, nowIso, run } from "../db";
import { env } from "../env";
import { emailConfigured, sendVerificationEmail } from "../mail";
import { getSetting } from "../settings";

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  full_name: z.string().trim().max(120).optional(),
});

function verificationLink(token: string) {
  return `${env.appOrigin}/verify-email?token=${encodeURIComponent(token)}`;
}

/**
 * Issues a verification token and tries to email it. If SMTP is not configured
 * or the send fails, the link is returned so the signed-in account owner can
 * verify immediately — we never report an email that did not go out. The link is
 * only ever returned to the account it belongs to.
 */
async function verifyPayload(userId: string, email: string) {
  const token = issueVerificationToken(userId);
  const link = verificationLink(token);
  const delivery = await sendVerificationEmail(email, link);
  return {
    email_delivery_configured: emailConfigured(),
    email_sent: delivery.sent,
    manual_link: delivery.sent ? null : link,
  };
}

authRouter.post("/signup", async (req, res) => {
  const ip = req.ip ?? "unknown";
  if (!rateLimit(`signup:${ip}`, 8, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many sign-up attempts. Try again later." });
  }
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid details" });
  }
  const email = parsed.data.email.toLowerCase();
  const existing = get("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
  }
  const id = newId();
  const passwordHash = await hashPassword(parsed.data.password);
  run(
    `INSERT INTO users (id, email, password_hash, full_name, role, free_credit_used)
     VALUES (?, ?, ?, ?, 'user', 0)`,
    [id, email, passwordHash, parsed.data.full_name ?? null],
  );
  const verified = await verifyPayload(id, email);
  const session = createSession(id, req.headers["user-agent"] ?? null);
  setSessionCookie(res, session);
  notify(
    id,
    "Welcome to India Short Editor Guru",
    "You have exactly 1 lifetime free video edit. Upload a video to use it whenever you're ready.",
    "info",
  );
  const user = get<any>("SELECT * FROM users WHERE id = ?", [id]);
  res.status(201).json({ user: toPublicUser(user), verification: verified });
});

authRouter.post("/login", async (req, res) => {
  const ip = req.ip ?? "unknown";
  if (!rateLimit(`login:${ip}`, 25, 15 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many attempts. Wait a few minutes." });
  }
  const parsed = z
    .object({ email: z.string().trim().email(), password: z.string().min(1) })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid email and password" });

  const user = get<any>("SELECT * FROM users WHERE email = ?", [
    parsed.data.email.toLowerCase(),
  ]);
  const ok = user ? await verifyPassword(parsed.data.password, user.password_hash) : false;
  if (!user || !ok) {
    return res.status(401).json({ error: "Incorrect email or password" });
  }
  run("UPDATE users SET updated_at = ? WHERE id = ?", [nowIso(), user.id]);
  const session = createSession(user.id, req.headers["user-agent"] ?? null);
  setSessionCookie(res, session);
  res.json({ user: toPublicUser(user) });
});

authRouter.post("/logout", (req, res) => {
  destroySession(req.cookies?.[SESSION_COOKIE]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get("/me", (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  const sessions = req.user ? listSessions(req.user.id) : [];
  if (!req.user) return res.json({ user: null, admin: false });
  const intended = getSetting("intended_admin_email");
  res.json({
    user: req.user,
    admin: req.user.role === "admin" && req.user.email_verified,
    verification_pending: !req.user.email_verified,
    intended_admin_email: req.user.email === intended ? intended : undefined,
    email_delivery_configured: emailConfigured(),
    sessions_count: sessions.length,
    has_session_cookie: Boolean(token),
  });
});

authRouter.post("/verify", (req, res) => {
  const parsed = z.object({ token: z.string().min(10).max(200) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid verification link" });
  const result = verifyEmailToken(parsed.data.token);
  if (!result.ok) {
    return res
      .status(400)
      .json({ error: result.reason === "expired" ? "This link expired. Request a new one." : "This link is no longer valid." });
  }
  if (result.promoted) {
    audit(result.userId, "admin.bootstrap_promotion", "user", result.userId, {
      email_verified: true,
    });
    notify(
      result.userId,
      "Admin access activated",
      "Your verified email matches the allowlisted operator identity, so this account now has admin access.",
      "success",
    );
  }
  res.json({ ok: true, promoted: result.promoted, role: result.role });
});

authRouter.post("/resend-verification", requireAuth, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Sign in required" });
  if (!rateLimit(`verify:${req.user.id}`, 5, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Please wait before requesting another link." });
  }
  if (req.user.email_verified) return res.json({ already_verified: true });
  const payload = await verifyPayload(req.user.id, req.user.email);
  res.json(payload);
});

authRouter.get("/sessions", requireAuth, (req, res) => {
  if (!req.user) return;
  res.json({ sessions: listSessions(req.user.id) });
});
