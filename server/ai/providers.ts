import { newId, run } from "../db";
import { env } from "../env";

/**
 * AI provider abstraction.
 *
 * Both providers are asked for the SAME structured editing-plan JSON. Secrets are
 * read from the server environment only, never stored in the database, never sent
 * to the browser, and never written to logs — error text is sanitized first.
 */

export type ProviderName = "openai" | "gemini";

export type PlanPromptInput = {
  category: string;
  aspect_ratio: string;
  intensity: string;
  requested_versions: number;
  prompt: string;
  duration_seconds: number;
  width: number | null;
  height: number | null;
  file_name: string;
  frames: { dataUrl: string; atSeconds: number }[];
  /** Pre-installed editing doctrine (knowledge base text). */
  doctrine?: string;
  /** Verbatim transcript excerpt, when speech-to-text succeeded. */
  transcript?: string;
  preset_label?: string;
  caption_language_label?: string;
};

type LogInput = {
  jobId?: string | null;
  userId?: string | null;
  provider: string;
  operation: string;
  status: "success" | "error" | "skipped" | "fallback";
  httpStatus?: number | null;
  latencyMs?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
};

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9_-]{8,}/g,
  /AIza[0-9A-Za-z_-]{10,}/g,
  /key=[^&\s]+/gi,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
];

export function sanitize(input: unknown): string {
  let text = typeof input === "string" ? input : JSON.stringify(input ?? "");
  for (const p of SECRET_PATTERNS) text = text.replace(p, "[redacted]");
  if (env.openaiKey) text = text.split(env.openaiKey).join("[redacted]");
  if (env.geminiKey) text = text.split(env.geminiKey).join("[redacted]");
  return text.slice(0, 500);
}

export function logProvider(input: LogInput) {
  try {
    run(
      `INSERT INTO provider_logs
        (id, job_id, user_id, provider, operation, status, http_status, latency_ms, error_code, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        input.jobId ?? null,
        input.userId ?? null,
        input.provider,
        input.operation,
        input.status,
        input.httpStatus ?? null,
        input.latencyMs ?? null,
        input.errorCode ?? null,
        input.errorMessage ? sanitize(input.errorMessage) : null,
      ],
    );
  } catch {
    /* logging must never break a job */
  }
}

export function providerConfig() {
  return {
    openai: {
      name: "OpenAI",
      role: "Primary",
      configured: Boolean(env.openaiKey),
      model: env.openaiModel,
      env_var: "OPENAI_API_KEY",
    },
    gemini: {
      name: "Gemini",
      role: "Fallback",
      configured: Boolean(env.geminiKey),
      model: env.geminiModel,
      env_var: "GEMINI_API_KEY",
    },
  };
}

const BASE_OPENAI = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
const BASE_GEMINI = (
  process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta"
).replace(/\/$/, "");

const SYSTEM_PROMPT = `You are a senior short-form video editor for Indian audiences (Instagram Reels, YouTube Shorts).
You do NOT edit video yourself. You return a precise editing plan that a deterministic FFmpeg worker will execute.
Rules:
- Reply with ONE JSON object only, no markdown, matching this shape:
{"title":string,"summary":string,"hook":string,"target_audience":string,"pacing":"fast"|"medium"|"slow",
 "color_grade":{"contrast":number(-1..1),"saturation":number(0..2),"brightness":number(-0.5..0.5),"warmth":number(-1..1)},
 "captions":[{"text":string,"start":number,"end":number}],
 "cuts":[{"start":number,"end":number,"label":string}],
 "text_overlays":[{"text":string,"position":"top"|"middle"|"bottom","start":number,"end":number}],
 "variations":[{"name":string,"description":string}],
 "notes":[string]}
- Every timestamp MUST be within the source duration (seconds).
- Produce between 1 and the requested number of variations, each with a distinct angle.
- Keep captions short (max 7 words), English unless the user's prompt is another language.
- Prefer one strong hook caption in the first 3 seconds.
- You only have metadata and sampled frames, not a transcript: never invent specific spoken quotes.`;

function userPrompt(input: PlanPromptInput) {
  return `${input.doctrine ?? ""}

Create an editing plan.
Category: ${input.category}
Aspect ratio: ${input.aspect_ratio}
Editing intensity: ${input.intensity}
Output versions requested: ${input.requested_versions}
Source duration: ${input.duration_seconds.toFixed(2)}s
Source resolution: ${input.width ?? "?"}x${input.height ?? "?"}
Style pack: ${input.preset_label ?? "Auto"}
Caption language: ${input.caption_language_label ?? "Auto (match spoken language)"}
File: ${input.file_name}
Creator instructions: ${input.prompt || "(none — use best practices for the category)"}
Sampled frames: ${input.frames.length ? input.frames.map((f) => `${f.atSeconds.toFixed(1)}s`).join(", ") : "unavailable"}
${input.transcript ? `\nVERBATIM TRANSCRIPT (use real spoken words for the hook and cuts; do not invent quotes):\n${input.transcript}` : "\nNo transcript available — do not invent spoken quotes."}`;
}

type AttemptOutcome = {
  ok: boolean;
  text?: string;
  httpStatus?: number;
  errorCode?: string;
  errorMessage?: string;
  retryable: boolean;
  latencyMs: number;
};

async function postJson(url: string, body: unknown, headers: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.aiTimeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      text,
      latencyMs: Date.now() - started,
      timedOut: false,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      text: "",
      latencyMs: Date.now() - started,
      timedOut: err?.name === "AbortError",
      networkError: err?.message ?? "network error",
    };
  } finally {
    clearTimeout(timer);
  }
}

const isRetryable = (status: number) => status === 0 || status === 408 || status === 429 || status >= 500;

async function callOpenAI(input: PlanPromptInput): Promise<AttemptOutcome> {
  if (!env.openaiKey) {
    return { ok: false, errorCode: "not_configured", errorMessage: "OPENAI_API_KEY missing", retryable: false, latencyMs: 0 };
  }
  const content: any[] = [{ type: "text", text: userPrompt(input) }];
  for (const frame of input.frames) {
    content.push({ type: "image_url", image_url: { url: frame.dataUrl, detail: "low" } });
  }
  const res = await postJson(
    `${BASE_OPENAI}/chat/completions`,
    {
      model: env.openaiModel,
      temperature: 0.4,
      max_tokens: 1400,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content },
      ],
    },
    { authorization: `Bearer ${env.openaiKey}` },
  );
  if (!res.ok) {
    let code = `http_${res.status}`;
    let message = res.networkError ?? res.text;
    try {
      const parsed = JSON.parse(res.text);
      code = parsed?.error?.code ?? parsed?.error?.type ?? code;
      message = parsed?.error?.message ?? message;
    } catch {
      /* keep raw */
    }
    return {
      ok: false,
      httpStatus: res.status,
      errorCode: code,
      errorMessage: res.timedOut ? "OpenAI request timed out" : message,
      retryable: isRetryable(res.status),
      latencyMs: res.latencyMs,
    };
  }
  try {
    const parsed = JSON.parse(res.text);
    const text = parsed?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      return { ok: false, httpStatus: res.status, errorCode: "empty_response", errorMessage: "OpenAI returned no content", retryable: true, latencyMs: res.latencyMs };
    }
    return { ok: true, text, httpStatus: res.status, retryable: false, latencyMs: res.latencyMs };
  } catch {
    return { ok: false, httpStatus: res.status, errorCode: "bad_json", errorMessage: "Could not parse OpenAI envelope", retryable: true, latencyMs: res.latencyMs };
  }
}

async function callGemini(input: PlanPromptInput): Promise<AttemptOutcome> {
  if (!env.geminiKey) {
    return { ok: false, errorCode: "not_configured", errorMessage: "GEMINI_API_KEY missing", retryable: false, latencyMs: 0 };
  }
  const parts: any[] = [{ text: `${SYSTEM_PROMPT}\n\n${userPrompt(input)}` }];
  for (const frame of input.frames) {
    const [meta, b64] = frame.dataUrl.split(",");
    const mimeType = meta?.match(/data:(.*?);/)?.[1] ?? "image/jpeg";
    parts.push({ inlineData: { mimeType, data: b64 } });
  }
  const res = await postJson(
    `${BASE_GEMINI}/models/${encodeURIComponent(env.geminiModel)}:generateContent`,
    {
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0.4, responseMimeType: "application/json", maxOutputTokens: 1400 },
    },
    { "x-goog-api-key": env.geminiKey },
  );
  if (!res.ok) {
    let code = `http_${res.status}`;
    let message = res.networkError ?? res.text;
    try {
      const parsed = JSON.parse(res.text);
      code = parsed?.error?.status ?? parsed?.error?.code ?? code;
      message = parsed?.error?.message ?? message;
    } catch {
      /* keep raw */
    }
    return {
      ok: false,
      httpStatus: res.status,
      errorCode: String(code),
      errorMessage: res.timedOut ? "Gemini request timed out" : message,
      retryable: isRetryable(res.status),
      latencyMs: res.latencyMs,
    };
  }
  try {
    const parsed = JSON.parse(res.text);
    const text = parsed?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("") ?? "";
    if (!text.trim()) {
      return { ok: false, httpStatus: res.status, errorCode: "empty_response", errorMessage: "Gemini returned no content", retryable: true, latencyMs: res.latencyMs };
    }
    return { ok: true, text, httpStatus: res.status, retryable: false, latencyMs: res.latencyMs };
  } catch {
    return { ok: false, httpStatus: res.status, errorCode: "bad_json", errorMessage: "Could not parse Gemini envelope", retryable: true, latencyMs: res.latencyMs };
  }
}

/**
 * Generic JSON text request (used for caption translation and other language work).
 * Same provider order, retry cap, timeout and secret-redacted logging as planning.
 */
export async function requestTextJson(
  system: string,
  user: string,
  ctx: { jobId?: string | null; userId?: string | null; operation?: string } = {},
): Promise<{ ok: boolean; data: any; provider: ProviderName | null; error?: string; attempts: number }> {
  const operation = ctx.operation ?? "text_json";
  const chain: { name: ProviderName; url: string; headers: Record<string, string>; body: unknown }[] = [];

  if (env.openaiKey) {
    chain.push({
      name: "openai",
      url: `${BASE_OPENAI}/chat/completions`,
      headers: { authorization: `Bearer ${env.openaiKey}` },
      body: {
        model: env.openaiModel,
        temperature: 0.2,
        max_tokens: 1600,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      },
    });
  }
  if (env.geminiKey) {
    chain.push({
      name: "gemini",
      url: `${BASE_GEMINI}/models/${encodeURIComponent(env.geminiModel)}:generateContent`,
      headers: { "x-goog-api-key": env.geminiKey },
      body: {
        contents: [{ role: "user", parts: [{ text: `${system}\n\n${user}` }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json", maxOutputTokens: 1600 },
      },
    });
  }

  let attempts = 0;
  const errors: string[] = [];
  for (const provider of chain) {
    for (let attempt = 1; attempt <= Math.min(2, env.aiMaxAttempts); attempt++) {
      attempts++;
      const res = await postJson(provider.url, provider.body, provider.headers);
      if (!res.ok) {
        errors.push(`${provider.name}: ${res.status || "network"}`);
        logProvider({
          jobId: ctx.jobId,
          userId: ctx.userId,
          provider: provider.name,
          operation,
          status: "error",
          httpStatus: res.status,
          latencyMs: res.latencyMs,
          errorMessage: res.networkError ?? res.text,
        });
        if (!isRetryable(res.status)) break;
        await new Promise((r) => setTimeout(r, 400 * attempt));
        continue;
      }
      try {
        const envelope = JSON.parse(res.text);
        const content =
          provider.name === "openai"
            ? envelope?.choices?.[0]?.message?.content
            : envelope?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("");
        const data = JSON.parse(String(content).replace(/^```json\s*|```$/g, "").trim());
        logProvider({
          jobId: ctx.jobId,
          userId: ctx.userId,
          provider: provider.name,
          operation,
          status: "success",
          httpStatus: res.status,
          latencyMs: res.latencyMs,
        });
        return { ok: true, data, provider: provider.name, attempts };
      } catch (err: any) {
        errors.push(`${provider.name}: unparseable output`);
        logProvider({
          jobId: ctx.jobId,
          userId: ctx.userId,
          provider: provider.name,
          operation,
          status: "error",
          httpStatus: res.status,
          latencyMs: res.latencyMs,
          errorMessage: err?.message ?? "unparseable output",
        });
      }
    }
  }
  return { ok: false, data: null, provider: null, error: errors.join(" | ") || "No AI provider configured", attempts };
}

export type ProviderResult = {
  ok: boolean;
  text: string | null;
  provider: ProviderName | null;
  attempts: number;
  failures: { provider: ProviderName; code: string; message: string }[];
};

/** Calls OpenAI first, then Gemini for transient failures. Retries are capped. */
export async function requestPlanText(
  input: PlanPromptInput,
  ctx: { jobId?: string | null; userId?: string | null } = {},
): Promise<ProviderResult> {
  const failures: { provider: ProviderName; code: string; message: string }[] = [];
  const chain: { name: ProviderName; call: (i: PlanPromptInput) => Promise<AttemptOutcome> }[] = [
    { name: "openai", call: callOpenAI },
    { name: "gemini", call: callGemini },
  ];
  let attempts = 0;

  for (const provider of chain) {
    for (let attempt = 1; attempt <= env.aiMaxAttempts; attempt++) {
      attempts++;
      const outcome = await provider.call(input);
      logProvider({
        jobId: ctx.jobId,
        userId: ctx.userId,
        provider: provider.name,
        operation: "generate_editing_plan",
        status: outcome.ok ? "success" : "error",
        httpStatus: outcome.httpStatus ?? null,
        latencyMs: outcome.latencyMs,
        errorCode: outcome.errorCode ?? null,
        errorMessage: outcome.errorMessage ?? null,
      });
      if (outcome.ok && outcome.text) {
        if (provider.name === "gemini" && failures.length) {
          logProvider({
            jobId: ctx.jobId,
            userId: ctx.userId,
            provider: "gemini",
            operation: "fallback_used",
            status: "fallback",
            errorMessage: `Fell back from OpenAI after: ${failures[0]?.code ?? "error"}`,
          });
        }
        return { ok: true, text: outcome.text, provider: provider.name, attempts, failures };
      }
      failures.push({
        provider: provider.name,
        code: outcome.errorCode ?? "unknown",
        message: outcome.errorMessage ?? "Unknown provider error",
      });
      if (!outcome.retryable) break;
      if (attempt < env.aiMaxAttempts) await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  return { ok: false, text: null, provider: null, attempts, failures };
}

export type HealthStatus = {
  provider: ProviderName;
  name: string;
  role: string;
  configured: boolean;
  model: string;
  status: "ok" | "error" | "not_configured" | "unchecked";
  checked_at: string | null;
  latency_ms: number | null;
  error: string | null;
  env_var: string;
};

let healthCache: Record<string, HealthStatus> = {};

/** Admin-only provider status: presence of keys + optional live probe. Never returns key values. */
export async function checkProviderHealth(probe: boolean): Promise<HealthStatus[]> {
  const cfg = providerConfig();
  const result: HealthStatus[] = [];

  for (const name of ["openai", "gemini"] as ProviderName[]) {
    const c = cfg[name];
    const cached = healthCache[name];
    if (!c.configured) {
      result.push({
        provider: name,
        name: c.name,
        role: c.role,
        configured: false,
        model: c.model,
        status: "not_configured",
        checked_at: null,
        latency_ms: null,
        error: `${c.env_var} is not set on the server`,
        env_var: c.env_var,
      });
      continue;
    }
    if (!probe) {
      result.push(
        cached ?? {
          provider: name,
          name: c.name,
          role: c.role,
          configured: true,
          model: c.model,
          status: "unchecked",
          checked_at: null,
          latency_ms: null,
          error: null,
          env_var: c.env_var,
        },
      );
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const started = Date.now();
    try {
      const url =
        name === "openai"
          ? `${BASE_OPENAI}/models`
          : `${BASE_GEMINI}/models?pageSize=1`;
      const headers: Record<string, string> =
        name === "openai"
          ? { authorization: `Bearer ${env.openaiKey}` }
          : { "x-goog-api-key": env.geminiKey };
      const res = await fetch(url, { headers, signal: controller.signal });
      const latency = Date.now() - started;
      let error: string | null = null;
      if (!res.ok) {
        const body = await res.text();
        error = sanitize(body) || `HTTP ${res.status}`;
      }
      const entry: HealthStatus = {
        provider: name,
        name: c.name,
        role: c.role,
        configured: true,
        model: c.model,
        status: res.ok ? "ok" : "error",
        checked_at: new Date().toISOString(),
        latency_ms: latency,
        error,
        env_var: c.env_var,
      };
      healthCache[name] = entry;
      result.push(entry);
      logProvider({
        provider: name,
        operation: "health_probe",
        status: res.ok ? "success" : "error",
        httpStatus: res.status,
        latencyMs: latency,
        errorMessage: error,
      });
    } catch (err: any) {
      const entry: HealthStatus = {
        provider: name,
        name: c.name,
        role: c.role,
        configured: true,
        model: c.model,
        status: "error",
        checked_at: new Date().toISOString(),
        latency_ms: Date.now() - started,
        error: err?.name === "AbortError" ? "Probe timed out after 8s" : sanitize(err?.message ?? "probe failed"),
        env_var: c.env_var,
      };
      healthCache[name] = entry;
      result.push(entry);
    } finally {
      clearTimeout(timer);
    }
  }
  return result;
}

export function resetHealthCache() {
  healthCache = {};
}
