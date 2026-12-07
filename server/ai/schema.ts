import { z } from "zod";

export const CATEGORIES = [
  "Reels",
  "YouTube Shorts",
  "Cinematic",
  "Podcast",
  "Gaming",
  "Education",
  "Business",
  "Travel",
  "Motivational",
  "Documentary",
  "Storytelling",
  "Custom",
] as const;

export const INTENSITIES = ["Simple", "Modern", "Professional", "Cinematic"] as const;

export const ASPECT_RATIOS = ["9:16", "16:9", "1:1"] as const;

export const SUBTITLE_FONTS = [
  "Poppins",
  "Montserrat",
  "Roboto",
  "Bebas Neue",
  "Noto Sans Telugu",
  "Noto Sans Devanagari",
] as const;

export const SUBTITLE_POSITIONS = ["top", "middle", "bottom"] as const;

const captionSchema = z.object({
  text: z.string().min(1).max(160),
  start: z.number().min(0),
  end: z.number().min(0),
});

const cutSchema = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  label: z.string().max(80).default("Highlight"),
});

const overlaySchema = z.object({
  text: z.string().min(1).max(90),
  position: z.enum(["top", "middle", "bottom"]).default("top"),
  start: z.number().min(0).default(0),
  end: z.number().min(0).default(3),
});

export const editingPlanSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(600),
  hook: z.string().min(1).max(200),
  target_audience: z.string().max(200).default("Short-form viewers"),
  pacing: z.enum(["fast", "medium", "slow"]).default("medium"),
  color_grade: z
    .object({
      contrast: z.number().min(-1).max(1).default(0.08),
      saturation: z.number().min(0).max(2).default(1.08),
      brightness: z.number().min(-0.5).max(0.5).default(0.02),
      warmth: z.number().min(-1).max(1).default(0),
    })
    .default({ contrast: 0.08, saturation: 1.08, brightness: 0.02, warmth: 0 }),
  captions: z.array(captionSchema).max(60).default([]),
  cuts: z.array(cutSchema).max(8).default([]),
  text_overlays: z.array(overlaySchema).max(6).default([]),
  variations: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        description: z.string().min(1).max(240),
      }),
    )
    .max(4)
    .default([]),
  notes: z.array(z.string().max(240)).max(8).default([]),
});

export type EditingPlan = z.infer<typeof editingPlanSchema>;

/**
 * Accepts loosely-shaped model output, validates it against the single editing
 * plan schema, and clamps any numbers into ranges the renderer can trust.
 */
export function parseEditingPlan(raw: unknown, durationSeconds: number, variations: number) {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw.replace(/^```json\s*|```$/g, "").trim());
    } catch {
      return { ok: false as const, error: "Model returned non-JSON output" };
    }
  }
  if (value && typeof value === "object" && "plan" in (value as any)) {
    value = (value as any).plan;
  }
  const parsed = editingPlanSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: `Editing plan failed validation: ${parsed.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join(".") || "root"} ${i.message}`)
        .join("; ")}`,
    };
  }
  const plan = parsed.data;
  const max = Math.max(0.5, durationSeconds || 1);
  const clampTime = (n: number) => Math.min(max, Math.max(0, Number.isFinite(n) ? n : 0));

  plan.cuts = plan.cuts
    .map((c) => ({ ...c, start: clampTime(c.start), end: clampTime(c.end) }))
    .filter((c) => c.end - c.start >= 1)
    .sort((a, b) => a.start - b.start)
    .slice(0, 8);

  plan.captions = plan.captions
    .map((c) => ({ ...c, start: clampTime(c.start), end: clampTime(c.end) }))
    .filter((c) => c.end - c.start >= 0.2)
    .sort((a, b) => a.start - b.start)
    .slice(0, 60);

  plan.text_overlays = plan.text_overlays
    .map((o) => ({ ...o, start: clampTime(o.start), end: clampTime(o.end) }))
    .filter((o) => o.end - o.start >= 0.2)
    .slice(0, 6);

  if (!plan.variations.length) {
    plan.variations = Array.from({ length: variations }, (_, i) => ({
      name: `Cut ${i + 1}`,
      description: "Auto-generated variation",
    }));
  }

  return { ok: true as const, plan };
}

/** Deterministic fallback plan used only when an AI-derived plan is unavailable. */
export function fallbackPlan(durationSeconds: number, variations: number): EditingPlan {
  const dur = Math.max(1, durationSeconds || 30);
  const segEnd = Math.min(dur, Math.max(6, dur * 0.6));
  return {
    title: "Auto highlight cut",
    summary:
      "Built-in planner: highlight segment cropped to the selected aspect ratio with a clean grade.",
    hook: "Watch till the end",
    target_audience: "Short-form viewers",
    pacing: "medium",
    color_grade: { contrast: 0.06, saturation: 1.05, brightness: 0.01, warmth: 0 },
    captions: [],
    cuts: [{ start: 0, end: segEnd, label: "Highlight" }],
    text_overlays: [],
    variations: Array.from({ length: variations }, (_, i) => ({
      name: `Cut ${i + 1}`,
      description: "Built-in variation",
    })),
    notes: ["Generated by the built-in planner (AI plan was unavailable)."],
  };
}
