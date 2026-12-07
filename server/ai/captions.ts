import { z } from "zod";
import type { Transcript } from "./transcribe";
import { requestTextJson } from "./providers";
import {
  isTeluguScript,
  languageByCode,
  transliterateTelugu,
  translationTargetLabel,
} from "./languages";

export type CaptionLine = { text: string; start: number; end: number };

const LANGUAGE_NAME_TO_CODE: Record<string, string> = {
  telugu: "te",
  english: "en",
  hindi: "hi",
  tamil: "ta",
  kannada: "kn",
  malayalam: "ml",
  marathi: "mr",
  bengali: "bn",
  gujarati: "gu",
  punjabi: "pa",
  urdu: "ur",
  odia: "or",
  assamese: "as",
  nepali: "ne",
  spanish: "es",
  french: "fr",
  german: "de",
  portuguese: "pt",
  russian: "ru",
  japanese: "ja",
  korean: "ko",
  chinese: "zh",
  arabic: "ar",
  turkish: "tr",
  indonesian: "id",
  thai: "th",
  vietnamese: "vi",
};

export function normaliseLanguageCode(value: string) {
  const clean = value.trim().toLowerCase();
  if (LANGUAGE_NAME_TO_CODE[clean]) return LANGUAGE_NAME_TO_CODE[clean];
  if (clean.length >= 2) return clean.slice(0, 2);
  return "en";
}

/** Split a long spoken segment into short, readable caption lines. */
function splitLine(text: string, start: number, end: number, maxWords = 8, maxChars = 46): CaptionLine[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  if (clean.length <= maxChars && words.length <= maxWords) return [{ text: clean, start, end }];

  const chunks: string[] = [];
  let current: string[] = [];
  for (const word of words) {
    const candidate = [...current, word].join(" ");
    if (current.length && (candidate.length > maxChars || current.length >= maxWords)) {
      chunks.push(current.join(" "));
      current = [word];
    } else {
      current.push(word);
    }
  }
  if (current.length) chunks.push(current.join(" "));

  const totalChars = chunks.reduce((n, c) => n + c.length, 0) || 1;
  let cursor = start;
  const duration = Math.max(0.6, end - start);
  return chunks.map((chunk) => {
    const span = Math.max(0.5, (duration * chunk.length) / totalChars);
    const line = { text: chunk, start: cursor, end: Math.min(end, cursor + span) };
    cursor += span;
    return line;
  });
}

function segmentsToLines(segments: Transcript["segments"]): CaptionLine[] {
  return segments.flatMap((s) => splitLine(s.text, s.start, s.end));
}

async function translateLines(
  lines: CaptionLine[],
  targetCode: string,
  ctx: { jobId?: string | null; userId?: string | null },
): Promise<{ ok: boolean; lines?: CaptionLine[]; note?: string }> {
  const target = translationTargetLabel(targetCode);
  const payload = lines.map((l) => l.text);
  const system = `You are a professional subtitle translator for Indian short-form video.
Translate each line into ${target}. Keep the SAME number of lines, same order, same meaning, spoken/casual register.
Do not add explanations, speaker labels or quotes. Keep names, brands, numbers and English technical terms unchanged when natural.
Return JSON only: {"lines":["translated line 1","translated line 2"]}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await requestTextJson(system, JSON.stringify({ lines: payload }), {
      jobId: ctx.jobId,
      userId: ctx.userId,
      operation: "translate_captions",
    });
    const parsed = z.object({ lines: z.array(z.string()).min(1) }).safeParse(res.data);
    if (res.ok && parsed.success) {
      if (parsed.data.lines.length !== lines.length) {
        // best-effort pairing when the model merges/splits lines
        const joined = parsed.data.lines.join(" ");
        return {
          ok: true,
          lines: segmentsToLines([{ start: lines[0].start, end: lines[lines.length - 1].end, text: joined }]),
          note: "Translation returned a different line count; captions were re-flowed.",
        };
      }
      return {
        ok: true,
        lines: lines.map((line, i) => ({ ...line, text: parsed.data.lines[i].trim() })),
        note: res.provider === "gemini" ? "Captions translated via Gemini fallback." : undefined,
      };
    }
  }
  return { ok: false, note: "Caption translation failed; original transcript language was used." };
}

/**
 * Turns a real transcript into styled caption lines in the requested language.
 * - auto: keep the spoken language
 * - te / te-Latn: Telugu script or phonetic Teluguish
 * - any other code: translate with the same AI provider chain
 */
export async function buildCaptions(
  transcript: Transcript,
  targetCode: string,
  ctx: { jobId?: string | null; userId?: string | null },
): Promise<{ captions: CaptionLine[]; language_used: string; notes: string[] }> {
  const spoken = normaliseLanguageCode(transcript.language);
  const base = segmentsToLines(transcript.segments);
  const notes: string[] = [];
  const target = targetCode === "auto" ? spoken : targetCode;
  const wantsLatin = target.endsWith("-Latn");
  const baseCode = wantsLatin ? target.replace("-Latn", "") : target;

  let lines = base;
  let languageUsed = spoken;

  const needsTranslation = baseCode !== spoken;
  if (needsTranslation && (transcript.provider === "openai" || transcript.provider === "gemini")) {
    const translated = await translateLines(base, target, ctx);
    if (translated.ok && translated.lines?.length) {
      lines = translated.lines;
      languageUsed = baseCode;
      if (translated.note) notes.push(translated.note);
    } else {
      notes.push(translated.note ?? "Caption translation failed; original language kept.");
    }
  }

  // Teluguish / Hinglish: phonetic Latin script
  if (wantsLatin) {
    lines = lines.map((line) =>
      isTeluguScript(line.text) ? { ...line, text: transliterateTelugu(line.text) } : line,
    );
    languageUsed = target;
  } else if (baseCode === "te") {
    languageUsed = "te";
  }

  // Final readability pass: keep lines inside platform limits.
  const reflowed = lines.flatMap((line) => splitLine(line.text, line.start, line.end));
  return {
    captions: reflowed,
    language_used: languageUsed,
    notes,
  };
}

export function captionLanguageSummary(code: string) {
  if (code === "te-Latn") return "Teluguish (Telugu in English letters)";
  if (code === "hi-Latn") return "Hinglish";
  const lang = languageByCode(code);
  return `${lang.label} — ${lang.native}`;
}
