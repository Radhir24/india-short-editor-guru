import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { env } from "../env";

let ffmpegAvailable: { at: number; available: boolean; version?: string; error?: string } | null = null;

/** Absolute path of the bundled subtitle fonts (OFL licensed). */
export const bundledFontsDir = path.join(__dirname, "..", "assets", "fonts");

let fontEnv: NodeJS.ProcessEnv | null = null;

/**
 * Minimal FFmpeg containers often ship libass without fontconfig config or any
 * system fonts, which makes caption burn-in silently draw nothing. We generate a
 * fontconfig pointing at the bundled brand fonts so Poppins/Montserrat/Roboto/
 * Bebas Neue always resolve, on any host.
 */
export function ensureFontconfig(): NodeJS.ProcessEnv {
  if (fontEnv) return fontEnv;
  try {
    if (fs.existsSync(bundledFontsDir)) {
      const confDir = path.join(env.storageDir, "fontconfig");
      const cacheDir = path.join(confDir, "cache");
      fs.mkdirSync(cacheDir, { recursive: true });
      const confPath = path.join(confDir, "fonts.conf");
      const xml = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir>${bundledFontsDir}</dir>
  <cachedir>${cacheDir}</cachedir>
  <match target="pattern">
    <edit name="hint" mode="assign"><bool>true</bool></edit>
  </match>
</fontconfig>
`;
      fs.writeFileSync(confPath, xml, "utf8");
      fontEnv = { FONTCONFIG_FILE: confPath, FONTCONFIG_PATH: confDir };
      return fontEnv;
    }
  } catch {
    /* fall back to system fontconfig */
  }
  fontEnv = {};
  return fontEnv;
}

export function runProcess(
  bin: string,
  args: string[],
  opts: { onStdout?: (chunk: string) => void; timeoutMs?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...ensureFontconfig(), ...(opts.env ?? {}) },
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          child.kill("SIGKILL");
        }, opts.timeoutMs)
      : null;

    child.stdout.on("data", (d) => {
      const text = d.toString();
      stdout += text;
      if (stdout.length > 200_000) stdout = stdout.slice(-100_000);
      opts.onStdout?.(text);
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    child.on("error", (err: any) => {
      if (timer) clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err?.message ?? String(err), timedOut });
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut });
    });
  });
}

/** Cached FFmpeg availability probe (server-side, no secrets involved). */
export async function checkFfmpeg(force = false) {
  if (!force && ffmpegAvailable && Date.now() - ffmpegAvailable.at < 30_000) return ffmpegAvailable;
  const res = await runProcess(env.ffmpegPath, ["-hide_banner", "-version"], { timeoutMs: 8000 });
  if (res.code === 0) {
    const version = res.stdout.split("\n")[0]?.trim() ?? "ffmpeg";
    ffmpegAvailable = { at: Date.now(), available: true, version };
  } else {
    ffmpegAvailable = {
      at: Date.now(),
      available: false,
      error:
        res.stderr.includes("ENOENT") || res.code === -1
          ? `FFmpeg binary not found at "${env.ffmpegPath}"`
          : `FFmpeg failed: ${res.stderr.slice(0, 300)}`,
    };
  }
  return ffmpegAvailable;
}

export type MediaInfo = {
  duration_seconds: number;
  width: number | null;
  height: number | null;
  has_audio: boolean;
  bitrate: number | null;
};

const parseDuration = (text: string) => {
  const m = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
};

/** Duration/resolution probe via ffmpeg (no ffprobe dependency). */
export async function probeMedia(file: string): Promise<MediaInfo> {
  const res = await runProcess(env.ffmpegPath, ["-hide_banner", "-i", file], { timeoutMs: 20000 });
  const text = `${res.stderr}\n${res.stdout}`;
  const duration = parseDuration(text);
  const videoLine = text.split("\n").find((l) => l.includes("Video:")) ?? "";
  const dim = videoLine.match(/(\d{2,5})x(\d{2,5})/);
  return {
    duration_seconds: Number.isFinite(duration) && duration > 0 ? duration : 0,
    width: dim ? Number(dim[1]) : null,
    height: dim ? Number(dim[2]) : null,
    has_audio: text.includes("Audio:"),
    bitrate: Number(text.match(/bitrate:\s*(\d+)\s*kb\/s/)?.[1] ?? 0) || null,
  };
}

/** Extracts evenly spaced JPEG frames (used for real AI visual analysis). */
export async function extractFrames(
  file: string,
  durationSeconds: number,
  outDir: string,
  count = 3,
): Promise<{ dataUrl: string; atSeconds: number }[]> {
  if (!durationSeconds || durationSeconds < 1) return [];
  fs.mkdirSync(outDir, { recursive: true });
  const frames: { dataUrl: string; atSeconds: number }[] = [];
  for (let i = 0; i < count; i++) {
    const at = Math.max(0.2, (durationSeconds * (i + 0.5)) / count);
    const target = path.join(outDir, `frame-${i}.jpg`);
    const res = await runProcess(
      env.ffmpegPath,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-ss",
        at.toFixed(2),
        "-i",
        file,
        "-frames:v",
        "1",
        "-vf",
        "scale=480:-2",
        "-q:v",
        "6",
        target,
      ],
      { timeoutMs: 25000 },
    );
    if (res.code === 0 && fs.existsSync(target)) {
      const buf = fs.readFileSync(target);
      if (buf.length > 0 && buf.length < 900_000) {
        frames.push({ dataUrl: `data:image/jpeg;base64,${buf.toString("base64")}`, atSeconds: at });
      }
    }
  }
  return frames;
}

export function ffmpegStatusSummary(info: Awaited<ReturnType<typeof checkFfmpeg>>) {
  return {
    available: info.available,
    version: info.version ?? null,
    error: info.error ?? null,
    binary: env.ffmpegPath,
  };
}
