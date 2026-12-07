import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";
import { env, requireSessionSecret } from "./env";

/**
 * Local signed-media links. In production this is the seam for Supabase Storage
 * signed URLs: swap `signMediaUrl`/`sendMedia` for createSignedUrl + redirect.
 */
export function signMediaPath(relativePath: string, ownerId: string, ttlSeconds = 900) {
  requireSessionSecret();
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${relativePath}:${ownerId}:${expires}`;
  const sig = crypto.createHmac("sha256", env.sessionSecret).update(payload).digest("base64url");
  return `/api/media?p=${encodeURIComponent(relativePath)}&o=${encodeURIComponent(ownerId)}&e=${expires}&s=${sig}`;
}

export function verifyMediaSig(req: Request) {
  requireSessionSecret();
  const p = String(req.query.p ?? "");
  const o = String(req.query.o ?? "");
  const e = String(req.query.e ?? "");
  const s = String(req.query.s ?? "");
  if (!p || !o || !e || !s) return null;
  if (Number(e) < Math.floor(Date.now() / 1000)) return null;
  const expected = crypto
    .createHmac("sha256", env.sessionSecret)
    .update(`${p}:${o}:${e}`)
    .digest("base64url");
  if (expected.length !== s.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(s))) return null;
  return { path: p, ownerId: o };
}

export function sendMedia(res: Response, relativePath: string) {
  const absolute = path.resolve(process.cwd(), relativePath);
  // Media must live inside the app dir or the configured storage root. The
  // production image mounts storage at /data/storage (outside /app), so the
  // storage root has to be allowed as well as process.cwd().
  const roots = [path.resolve(process.cwd()), path.resolve(env.storageDir)];
  const insideRoot = roots.some((root) => absolute === root || absolute.startsWith(root + path.sep));
  if (!insideRoot) {
    res.status(400).json({ error: "Invalid path" });
    return;
  }
  if (!fs.existsSync(absolute)) {
    res.status(404).json({ error: "File not found" });
    return;
  }
  res.setHeader("Cache-Control", "private, max-age=300");
  res.setHeader("Content-Type", guessMime(absolute));
  fs.createReadStream(absolute).pipe(res);
}

export function guessMime(file: string) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}
