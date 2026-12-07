import express from "express";
import path from "node:path";
import fs from "node:fs";
import cookieParser from "cookie-parser";
import { sessionMiddleware, sameOriginGuard } from "./auth";
import { env } from "./env";
import { requireSessionSecret } from "./env";
import { migrate } from "./db";
import { seedPlans, seedSettings } from "./seed";
import { authRouter } from "./routes/auth";
import { userRouter } from "./routes/user";
import { adminRouter } from "./routes/admin";
import { publicRouter } from "./routes/public";
import { resumePendingJobs } from "./worker/queue";

migrate();
seedPlans();
seedSettings();
requireSessionSecret();

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(cookieParser());
app.use("/api", sameOriginGuard);
app.use("/api", sessionMiddleware);
app.use("/api", (req, res, next) => {
  if (req.path.startsWith("/media")) return next();
  res.setHeader("Cache-Control", "no-store");
  next();
});

app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api", userRouter);
app.use("/api", publicRouter);

// Serve the built SPA in production.
const distDir = path.join(process.cwd(), "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false, maxAge: "1h" }));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(distDir, "index.html"));
  });
}

app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

// multer and validation errors -> clean JSON
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message =
    err?.code === "LIMIT_FILE_SIZE"
      ? `File is too large. Max ${env.maxVideoSizeMb}MB.`
      : err?.message ?? "Unexpected server error";
  const status = err?.code === "LIMIT_FILE_SIZE" ? 413 : 400;
  if (env.nodeEnv !== "test") console.error("[api-error]", message);
  if (res.headersSent) return;
  res.status(status).json({ error: message });
});

app.listen(env.apiPort, "0.0.0.0", () => {
  const resumed = resumePendingJobs();
  console.log(`[api] listening on http://0.0.0.0:${env.apiPort}`);
  console.log(`[api] sqlite: ${env.sqlitePath}`);
  console.log(`[api] storage: ${env.storageDir}`);
  console.log(`[api] resumed jobs: ${resumed.requeued} (interrupted: ${resumed.interrupted})`);
  if (!env.isProd) {
    console.log("[api] dev mode — set OPENAI_API_KEY / GEMINI_API_KEY and FFMPEG_PATH to enable full processing");
  }
});
