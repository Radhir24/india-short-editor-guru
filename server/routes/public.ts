import { Router } from "express";
import { all, get } from "../db";
import { env } from "../env";
import path from "node:path";
import { DEFAULT_UPI_QR, publicSettings } from "../settings";
import { verifyMediaSig, sendMedia } from "../storage";
import { CAPTION_ANIMATIONS, effectCatalog, presetCatalog } from "../editing/presets";
import { CAPTION_LANGUAGES } from "../ai/languages";
import { SUBTITLE_FONTS } from "../ai/schema";

export const publicRouter = Router();

publicRouter.get("/plans", (_req, res) => {
  const plans = all(
    "SELECT code, name, tagline, description, price_inr, duration_hours, quota_total, daily_limit, unlimited FROM plans WHERE is_active = 1 ORDER BY sort_order ASC",
  );
  res.json({ plans });
});

publicRouter.get("/public/settings", (_req, res) => {
  res.json(publicSettings());
});

/** Style packs, effects, caption animations, languages and fonts (UI catalogue). */
publicRouter.get("/presets", (_req, res) => {
  res.json({
    presets: presetCatalog(),
    effects: effectCatalog(),
    caption_animations: CAPTION_ANIMATIONS,
    languages: CAPTION_LANGUAGES,
    fonts: SUBTITLE_FONTS,
    transcription_configured: Boolean(env.openaiKey || env.geminiKey),
  });
});

/** Bundled studio UPI QR, used until an admin uploads their own. */
publicRouter.get("/upi-qr", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  res.sendFile(path.resolve(process.cwd(), DEFAULT_UPI_QR));
});

publicRouter.get("/media", (req, res) => {
  const verified = verifyMediaSig(req);
  if (!verified) return res.status(403).json({ error: "This media link expired. Reload the page." });
  sendMedia(res, verified.path);
});

publicRouter.get("/health", (_req, res) => {
  const dbOk = Boolean(get("SELECT 1 AS ok"));
  res.json({
    ok: dbOk,
    service: "india-short-editor-guru",
    time: new Date().toISOString(),
  });
});
