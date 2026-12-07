import fs from "node:fs";
import path from "node:path";

/** Minimal .env loader (no dependency). Existing process env wins. */
function loadEnvFile(file = path.join(process.cwd(), ".env")) {
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile();

/**
 * Public origin used for verification links and the same-origin guard.
 * APP_ORIGIN wins; otherwise use the URL the host injects for this service so a
 * fresh Fly/Render deploy works before anyone types the domain by hand
 * (Render sets RENDER_EXTERNAL_URL, Fly exposes FLY_APP_NAME).
 */
function resolveAppOrigin(): string {
  const explicit = process.env.APP_ORIGIN?.trim();
  if (explicit) return explicit;
  const renderUrl = process.env.RENDER_EXTERNAL_URL?.trim();
  if (renderUrl) return renderUrl;
  const flyApp = process.env.FLY_APP_NAME?.trim();
  if (flyApp) return `https://${flyApp}.fly.dev`;
  return "http://localhost:3001";
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  // Render (and most container hosts) inject PORT; Fly uses API_PORT/internal_port.
  apiPort: Number(process.env.PORT ?? process.env.API_PORT ?? 8787),
  appOrigin: resolveAppOrigin().replace(/\/$/, ""),
  sessionSecret:
    process.env.SESSION_SECRET ??
    (process.env.NODE_ENV === "production" ? "" : "dev-only-insecure-session-secret"),
  sqlitePath: path.resolve(process.cwd(), process.env.SQLITE_PATH ?? "./data/app.sqlite"),
  storageDir: path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage"),
  ffmpegPath: process.env.FFMPEG_PATH ?? "ffmpeg",
  renderConcurrency: Math.max(1, Number(process.env.RENDER_CONCURRENCY ?? 1)),
  maxVideoDurationSeconds: Number(process.env.MAX_VIDEO_DURATION_SECONDS ?? 180),
  maxVideoSizeMb: Number(process.env.MAX_VIDEO_SIZE_MB ?? 200),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 45000),
  aiMaxAttempts: Math.max(1, Number(process.env.AI_MAX_ATTEMPTS ?? 2)),
  openaiKey: process.env.OPENAI_API_KEY ?? "",
  openaiModel: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
  geminiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-2.0-flash",
  intendedAdminEmail: (process.env.INTENDED_ADMIN_EMAIL ?? "radhirkamala@gmail.com")
    .trim()
    .toLowerCase(),
  smtpUrl: process.env.SMTP_URL ?? "",
  mailFrom: process.env.MAIL_FROM ?? "",
};

export const storagePaths = {
  root: env.storageDir,
  uploads: path.join(env.storageDir, "uploads"),
  outputs: path.join(env.storageDir, "outputs"),
  receipts: path.join(env.storageDir, "receipts"),
  settings: path.join(env.storageDir, "settings"),
};

export function ensureStorageDirs() {
  for (const dir of Object.values(storagePaths)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function requireSessionSecret() {
  if (!env.sessionSecret) {
    throw new Error(
      "SESSION_SECRET is not set. Add SESSION_SECRET to .env (generate with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\").",
    );
  }
  return env.sessionSecret;
}
