import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { env } from "../env";
import { logProvider, sanitize } from "./providers";
import { runProcess } from "../worker/media";
import { languageByCode } from "./languages";

/**
 * Real speech-to-text for captions (not invented caption text).
 * Primary: OpenAI audio transcription (word/segment timestamps).
 * Fallback: Gemini audio understanding returning timed segments.
 */

const segmentSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().min(1).max(400),
});

const transcriptSchema = z.object({
  language: z.string().min(2).max(12).default("en"),
  segments: z.array(segmentSchema).min(1).max(400),
});

export type Transcript = z.infer<typeof transcriptSchema> & {
  provider: "openai" | "gemini";
  text: string;
  duration: number;
};

export type TranscriptionResult =
  | { ok: true; transcript: Transcript }
  | { ok: false; setup_required: boolean; error: string };

const BASE_OPENAI = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
const BASE_GEMINI = (
  process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta"
).replace(/\/$/, "");
const TRANSCRIBE_MODEL = process.env.OPENAI_TRANSCRIBE_MODEL ?? "whisper-1";

/** Extracts a small mono audio track so transcription is fast and cheap. */
export async function extractAudio(inputPath: string, outPath: string): Promise<boolean> {
  const res = await runProcess(
    env.ffmpegPath,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      inputPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "aac",
      "-b:a",
      "48k",
      outPath,
    ],
    { timeoutMs: 120_000 },
  );
  return res.code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 1024;
}

function normalise(data: unknown, duration: number): { ok: true; transcript: Transcript } | { ok: false; error: string } {
  const parsed = transcriptSchema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Transcript failed validation: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")} ${i.message}`)
        .join("; ")}`,
    };
  }
  const segments = parsed.data.segments
    .map((s) => ({
      start: Math.max(0, Math.min(duration || s.end, s.start)),
      end: Math.max(0, Math.min(duration || s.end, s.end)),
      text: s.text.replace(/\s+/g, " ").trim(),
    }))
    .filter((s) => s.end > s.start && s.text.length > 0)
    .sort((a, b) => a.start - b.start);

  if (!segments.length) return { ok: false, error: "No speech detected in the transcription" };
  return {
    ok: true,
    transcript: {
      language: parsed.data.language.toLowerCase(),
      segments,
      provider: "openai",
      text: segments.map((s) => s.text).join(" "),
      duration,
    },
  };
}

async function openaiTranscribe(audioPath: string, duration: number, ctx: { jobId?: string; userId?: string }) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(env.aiTimeoutMs, 90_000));
  try {
    const buf = fs.readFileSync(audioPath);
    const form = new FormData();
    form.append("file", new Blob([buf], { type: "audio/mp4" }), path.basename(audioPath));
    form.append("model", TRANSCRIBE_MODEL);
    form.append("response_format", "verbose_json");
    form.append("temperature", "0");
    const res = await fetch(`${BASE_OPENAI}/audio/transcriptions`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.openaiKey}` },
      body: form,
      signal: controller.signal,
    });
    const text = await res.text();
    const latency = Date.now() - started;
    if (!res.ok) {
      let message = text;
      try {
        message = JSON.parse(text)?.error?.message ?? message;
      } catch {
        /* raw */
      }
      logProvider({
        jobId: ctx.jobId,
        userId: ctx.userId,
        provider: "openai",
        operation: "transcribe",
        status: "error",
        httpStatus: res.status,
        latencyMs: latency,
        errorMessage: message,
      });
      return { ok: false as const, retryable: res.status === 429 || res.status >= 500, error: sanitize(message) };
    }
    let payload: any;
    try {
      payload = JSON.parse(text);
    } catch {
      return { ok: false as const, retryable: true, error: "Unparseable transcription response" };
    }
    const rawSegments: any[] = Array.isArray(payload.segments)
      ? payload.segments
      : (payload.text ?? "")
          .split(/(?<=[.!?।])\s+/)
          .filter(Boolean)
          .map((t: string, i: number, arr: string[]) => ({
            start: (duration * i) / arr.length,
            end: (duration * (i + 1)) / arr.length,
            text: t,
          }));
    const result = normalise({ language: payload.language ?? "en", segments: rawSegments }, duration);
    if (!result.ok) {
      logProvider({
        jobId: ctx.jobId,
        userId: ctx.userId,
        provider: "openai",
        operation: "transcribe",
        status: "error",
        httpStatus: res.status,
        latencyMs: latency,
        errorMessage: result.error,
      });
      return { ok: false as const, retryable: true, error: result.error };
    }
    logProvider({
      jobId: ctx.jobId,
      userId: ctx.userId,
      provider: "openai",
      operation: "transcribe",
      status: "success",
      httpStatus: res.status,
      latencyMs: latency,
    });
    return { ok: true as const, transcript: { ...result.transcript, provider: "openai" as const } };
  } catch (err: any) {
    logProvider({
      jobId: ctx.jobId,
      userId: ctx.userId,
      provider: "openai",
      operation: "transcribe",
      status: "error",
      latencyMs: Date.now() - started,
      errorMessage: err?.message ?? "transcription failed",
    });
    return {
      ok: false as const,
      retryable: true,
      error: err?.name === "AbortError" ? "Transcription timed out" : sanitize(err?.message ?? "failed"),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function geminiTranscribe(audioPath: string, duration: number, ctx: { jobId?: string; userId?: string }) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(env.aiTimeoutMs, 90_000));
  try {
    const buf = fs.readFileSync(audioPath);
    const res = await fetch(
      `${BASE_GEMINI}/models/${encodeURIComponent(env.geminiModel)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": env.geminiKey },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Transcribe this audio verbatim. Reply with JSON only:
{"language":"<ISO-639-1>","segments":[{"start":<seconds>,"end":<seconds>,"text":"<verbatim line, max 12 words>"}]}
Rules: timestamps in seconds within ${duration.toFixed(1)}s; split on natural phrase boundaries; keep code-mixed words exactly as spoken; never summarise; if there is no speech return {"language":"en","segments":[]}.`,
                },
                { inlineData: { mimeType: "audio/mp4", data: buf.toString("base64") } },
              ],
            },
          ],
          generationConfig: { temperature: 0, responseMimeType: "application/json", maxOutputTokens: 2000 },
        }),
        signal: controller.signal,
      },
    );
    const text = await res.text();
    const latency = Date.now() - started;
    if (!res.ok) {
      logProvider({
        jobId: ctx.jobId,
        userId: ctx.userId,
        provider: "gemini",
        operation: "transcribe",
        status: "error",
        httpStatus: res.status,
        latencyMs: latency,
        errorMessage: text,
      });
      return { ok: false as const, error: sanitize(text) };
    }
    const payload = JSON.parse(text);
    const json = payload?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") ?? "";
    let data: unknown;
    try {
      data = JSON.parse(json.replace(/^```json\s*|```$/g, "").trim());
    } catch {
      return { ok: false as const, error: "Gemini returned non-JSON transcription" };
    }
    const result = normalise(data, duration);
    logProvider({
      jobId: ctx.jobId,
      userId: ctx.userId,
      provider: "gemini",
      operation: "transcribe",
      status: result.ok ? "success" : "error",
      httpStatus: res.status,
      latencyMs: latency,
      errorMessage: result.ok ? null : result.error,
    });
    if (!result.ok) return { ok: false as const, error: result.error };
    return { ok: true as const, transcript: { ...result.transcript, provider: "gemini" as const } };
  } catch (err: any) {
    logProvider({
      jobId: ctx.jobId,
      userId: ctx.userId,
      provider: "gemini",
      operation: "transcribe",
      status: "error",
      latencyMs: Date.now() - started,
      errorMessage: err?.message ?? "transcription failed",
    });
    return { ok: false as const, error: sanitize(err?.message ?? "failed") };
  } finally {
    clearTimeout(timer);
  }
}

export async function transcribeAudio(opts: {
  audioPath: string;
  duration: number;
  jobId?: string;
  userId?: string;
}): Promise<TranscriptionResult> {
  if (!env.openaiKey && !env.geminiKey) {
    return {
      ok: false,
      setup_required: true,
      error: "Speech-to-text needs OPENAI_API_KEY (Whisper) or GEMINI_API_KEY on the server.",
    };
  }
  const errors: string[] = [];

  if (env.openaiKey) {
    for (let attempt = 1; attempt <= Math.min(2, env.aiMaxAttempts); attempt++) {
      const res = await openaiTranscribe(opts.audioPath, opts.duration, opts);
      if (res.ok) return { ok: true, transcript: res.transcript };
      errors.push(`openai: ${res.error}`);
      if (!("retryable" in res) || !res.retryable) break;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
  if (env.geminiKey) {
    const res = await geminiTranscribe(opts.audioPath, opts.duration, opts);
    if (res.ok) return { ok: true, transcript: res.transcript };
    errors.push(`gemini: ${res.error}`);
  }
  return { ok: false, setup_required: false, error: errors.join(" | ") || "Transcription failed" };
}

export function detectedLanguageLabel(language: string) {
  const match = languageByCode(language);
  return match.code === language ? `${match.label} (${match.native})` : language;
}
