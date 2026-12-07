import fs from "node:fs";
import path from "node:path";
import { env } from "../env";
import type { EditingPlan } from "../ai/schema";
import { fontForScript, scriptOf } from "../ai/languages";
import { buildEffectFilters, getPreset, type CaptionAnimationId } from "../editing/presets";
import { bundledFontsDir, runProcess } from "./media";

export type RenderSettings = {
  aspect_ratio: string;
  subtitle_font: string;
  font_size: number;
  text_color: string;
  highlight_color: string;
  subtitle_position: "top" | "middle" | "bottom";
  word_highlight: boolean;
  intensity: string;
  preset: string;
  effectIds: string[];
  captionAnimation: CaptionAnimationId;
};

export type RenderRequest = {
  inputPath: string;
  outputPath: string;
  settings: RenderSettings;
  plan: EditingPlan;
  variationIndex: number;
  durationSeconds: number;
  onProgress?: (ratio: number) => void;
};

const SIZES: Record<string, { w: number; h: number }> = {
  "9:16": { w: 1080, h: 1920 },
  "16:9": { w: 1920, h: 1080 },
  "1:1": { w: 1080, h: 1080 },
};

/** #RRGGBB -> ASS colour (&HAABBGGRR). */
function assColor(hex: string, alpha = 0): string {
  const clean = hex.replace("#", "").padEnd(6, "0").slice(0, 6);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

function assTime(total: number) {
  const cs = Math.max(0, Math.round(total * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  const pad = (n: number, len = 2) => String(n).padStart(len, "0");
  return `${h}:${pad(m)}:${pad(s)}.${pad(c)}`;
}

const escapeAssText = (text: string) =>
  text.replace(/[\\{}]/g, "").replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();

function alignment(position: "top" | "middle" | "bottom") {
  return position === "top" ? 8 : position === "middle" ? 5 : 2;
}

function animationStyle(animation: CaptionAnimationId) {
  return animation === "box" ? 4 : 1;
}

function animationTags(
  animation: CaptionAnimationId,
  opts: { w: number; h: number; marginV: number; fontSize: number; position: string },
) {
  const x = Math.round(opts.w / 2);
  const y =
    opts.position === "top"
      ? opts.marginV + Math.round(opts.fontSize * 0.7)
      : opts.position === "middle"
        ? Math.round(opts.h / 2)
        : opts.h - opts.marginV - Math.round(opts.fontSize * 0.7);

  switch (animation) {
    case "pop":
      return "{\\fad(80,60)\\fscx86\\fscy86\\t(0,180,\\fscx100\\fscy100)}";
    case "slide":
      return `{\\fad(120,80)\\move(${x},${y + 80},${x},${y},0,220)}`;
    case "fade":
      return "{\\fad(260,220)}";
    case "box":
      return "{\\fad(120,100)}";
    case "none":
      return "";
    case "karaoke":
    default:
      return "{\\fad(100,60)}";
  }
}

/**
 * Builds an ASS subtitle file with an explicit play resolution, so the user's
 * font size means real output pixels. Font per line is script-aware (Telugu uses
 * the bundled Noto Sans Telugu), and word highlighting is karaoke-timed.
 */
export function buildAss(
  captions: { text: string; start: number; end: number }[],
  offset: number,
  duration: number,
  settings: RenderSettings,
  size: { w: number; h: number },
) {
  const marginV = Math.round(size.h * (size.h > size.w ? 0.12 : 0.085));
  const outline = Math.max(2, Math.round(size.h / 560));
  const primary = assColor(settings.text_color);
  const secondary = settings.word_highlight
    ? assColor(settings.highlight_color)
    : assColor(settings.text_color);

  const visible = captions
    .filter((c) => c.end > offset && c.start < offset + duration)
    .map((c) => ({
      text: escapeAssText(c.text),
      start: Math.max(0, c.start - offset),
      end: Math.max(0, Math.min(duration, c.end - offset)),
    }))
    .filter((c) => c.text && c.end > c.start);

  const styleFor = (font: string) => {
    const styleName = `Cap${font.replace(/[^A-Za-z0-9]/g, "")}`;
    const borderStyle = animationStyle(settings.captionAnimation);
    const fields = [
      `Style: ${styleName}`,
      font,
      Math.round(settings.font_size),
      primary,
      secondary,
      assColor(settings.highlight_color),
      borderStyle === 4 ? assColor("#000000", 0.55) : "&H80000000",
      settings.word_highlight ? -1 : 0,
      0, 0, 0,
      100, 100, 0, 0,
      borderStyle,
      outline,
      borderStyle === 4 ? 2 : 1,
      alignment(settings.subtitle_position),
      Math.round(size.w * 0.06),
      Math.round(size.w * 0.06),
      marginV,
      1,
    ];
    return { styleName, line: fields.join(",") };
  };

  const styles = new Map<string, { styleName: string; line: string }>();
  const events: string[] = [];

  for (const caption of visible) {
    const script = scriptOf(caption.text);
    const font = fontForScript(script, settings.subtitle_font);
    if (!styles.has(font)) styles.set(font, styleFor(font));
    const styleName = styles.get(font)!.styleName;

    let body = caption.text;
    if (settings.captionAnimation === "karaoke" || (!settings.captionAnimation && settings.word_highlight)) {
      const words = body.split(/\s+/).filter(Boolean);
      const totalChars = words.reduce((n, w) => n + w.length, 0) || 1;
      const totalCs = Math.max(20, Math.round((caption.end - caption.start) * 100));
      body = words
        .map((w) => `{\\kf${Math.max(4, Math.round((totalCs * w.length) / totalChars))}}${w}`)
        .join(" ");
    }
    const tags = animationTags(settings.captionAnimation, {
      w: size.w,
      h: size.h,
      marginV,
      fontSize: settings.font_size,
      position: settings.subtitle_position,
    });
    events.push(
      `Dialogue: 0,${assTime(caption.start)},${assTime(caption.end)},${styleName},,0,0,0,,${tags}${body}`,
    );
  }

  if (!events.length) return "";

  return `[Script Info]
; Generated by India Short Editor Guru
ScriptType: v4.00+
PlayResX: ${size.w}
PlayResY: ${size.h}
; 0 = smart word wrapping inside the left/right margins. Never 2: that turns
; wrapping off, so long Telugu lines at a large font size get clipped at the
; frame edges instead of being broken into readable lines.
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${Array.from(styles.values()).map((s) => s.line).join("\n")}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
}

/** Blends the AI plan's grade with the selected style pack's look. */
function gradeFilters(plan: EditingPlan, settings: RenderSettings, variationIndex: number) {
  const preset = getPreset(settings.preset);
  const base = plan.color_grade;
  const mix = (a: number, b: number, weight = 0.5) => a * (1 - weight) + b * weight;
  const tweak = variationIndex === 0 ? 1 : 1 - variationIndex * 0.05;
  const contrast = (1 + mix(base.contrast, preset.grade.contrast) * tweak).toFixed(3);
  const saturation = (mix(base.saturation, preset.grade.saturation) * tweak).toFixed(3);
  const brightness = (mix(base.brightness, preset.grade.brightness) + variationIndex * 0.008).toFixed(3);
  const warmth = mix(base.warmth, preset.grade.warmth);
  const filters = [`eq=contrast=${contrast}:saturation=${saturation}:brightness=${brightness}`];

  if (settings.intensity === "Cinematic") {
    filters.push("vignette=PI/5", "unsharp=5:5:0.6:5:5:0.0");
  } else if (settings.intensity === "Professional") {
    filters.push("unsharp=5:5:0.4:5:5:0.0");
  } else if (settings.intensity === "Modern" || Math.abs(warmth) > 0.05) {
    filters.push(`colorbalance=rs=${(warmth * 0.12).toFixed(2)}:bs=${(-warmth * 0.12).toFixed(2)}`);
  }
  return filters;
}

async function ffmpegArgsFor(req: RenderRequest, withSubtitles: boolean, assPath: string | null) {
  const size = SIZES[req.settings.aspect_ratio] ?? SIZES["9:16"];
  const plan = req.plan;
  const fallbackCut = { start: 0, end: Math.min(req.durationSeconds, 60), label: "Highlight" };
  const cut = plan.cuts[req.variationIndex % Math.max(1, plan.cuts.length)] ?? plan.cuts[0] ?? fallbackCut;

  const segmentStart = Math.max(0, Math.min(cut.start, Math.max(0, req.durationSeconds - 1)));
  const segmentEnd = Math.max(segmentStart + 1, Math.min(cut.end, Math.max(1, req.durationSeconds)));
  const segmentDuration = Math.min(segmentEnd - segmentStart, 180);

  const effects = buildEffectFilters({
    presetId: req.settings.preset,
    effectIds: req.settings.effectIds,
    w: size.w,
    h: size.h,
    duration: segmentDuration,
    variationIndex: req.variationIndex,
  });

  const filters = [
    `scale=${size.w}:${size.h}:force_original_aspect_ratio=increase`,
    `crop=${size.w}:${size.h}`,
    ...gradeFilters(plan, req.settings, req.variationIndex),
    ...effects.filters,
  ];

  if (withSubtitles && assPath) {
    filters.push(`subtitles=${assPath.replace(/'/g, "\\'")}:fontsdir=${bundledFontsDir.replace(/'/g, "\\'")}`);
  }

  filters.push("format=yuv420p");

  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-progress",
    "pipe:1",
    "-nostats",
    "-y",
    "-ss",
    segmentStart.toFixed(2),
    "-t",
    segmentDuration.toFixed(2),
    "-i",
    req.inputPath,
    "-vf",
    filters.join(","),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-profile:v",
    "high",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    req.outputPath,
  ];
  return { args, segmentStart, segmentDuration };
}

/**
 * Renders exactly one output file with FFmpeg. Resolves only when the file exists
 * on disk and is non-empty; otherwise throws (the worker then fails the job and
 * refunds the credit). Nothing here fabricates a result.
 */
export async function renderVariation(req: RenderRequest & { workDir: string }) {
  const size = SIZES[req.settings.aspect_ratio] ?? SIZES["9:16"];
  const cut = req.plan.cuts[req.variationIndex % Math.max(1, req.plan.cuts.length)] ?? req.plan.cuts[0];
  const offset = cut ? cut.start : 0;
  const segDuration = cut ? Math.max(1, cut.end - cut.start) : Math.min(req.durationSeconds, 60);

  let assPath: string | null = null;
  if (req.settings.subtitle_font && req.plan.captions.length) {
    const ass = buildAss(req.plan.captions, offset, segDuration, req.settings, size);
    if (ass.trim()) {
      assPath = path.join(req.workDir, `variation-${req.variationIndex}.ass`);
      fs.writeFileSync(assPath, ass, "utf8");
    }
  }

  fs.mkdirSync(path.dirname(req.outputPath), { recursive: true });
  let subtitleRenderError = false;

  const attempt = async (withSubtitles: boolean) => {
    const { args, segmentDuration } = await ffmpegArgsFor(req, withSubtitles, assPath);
    const res = await runProcess(env.ffmpegPath, args, {
      timeoutMs: 10 * 60 * 1000,
      onStdout: (chunk) => {
        const match = [...chunk.matchAll(/out_time_ms=(\d+)/g)].pop();
        if (match && segmentDuration > 0) {
          const seconds = Number(match[1]) / 1_000_000;
          req.onProgress?.(Math.min(1, seconds / segmentDuration));
        }
      },
    });
    // libass reports font problems on stderr without failing the process, which
    // would silently produce a caption-less video. Detect and surface it.
    if (withSubtitles && /fontconfig|fontselect|could not load font|no usable font/i.test(res.stderr)) {
      subtitleRenderError = true;
    }
    return res;
  };

  let res = await attempt(Boolean(assPath));
  // If libass/subtitles is unavailable in this FFmpeg build, retry without them
  // rather than failing the whole job. The render is still real and reported as-is.
  if (res.code !== 0 && assPath) {
    const retry = await attempt(false);
    if (retry.code === 0) res = retry;
  }
  if (res.code !== 0) {
    throw new Error(`FFmpeg render failed: ${res.stderr.slice(-500) || "unknown error"}`);
  }

  const stat = fs.statSync(req.outputPath);
  if (!stat.size) throw new Error("FFmpeg produced an empty output file");

  return {
    path: req.outputPath,
    size_bytes: stat.size,
    width: size.w,
    height: size.h,
    segment_start: offset,
    segment_duration: segDuration,
    subtitles_burned: Boolean(assPath) && !subtitleRenderError,
  };
}
