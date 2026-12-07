/**
 * Pre-installed style packs, effects and caption animations (CapCut-style).
 * Metadata is served to the UI; the FFmpeg builders are server-only.
 */

export type EffectGroup = "Grade" | "Motion" | "Texture" | "Frame" | "Caption";

export type EffectContext = {
  w: number;
  h: number;
  duration: number;
  variationIndex: number;
};

export type EffectDefinition = {
  id: string;
  label: string;
  group: EffectGroup;
  description: string;
  build?: (ctx: EffectContext) => string[];
};

export type StylePreset = {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accent: string;
  emoji: string;
  suggested_effects: string[];
  caption: {
    animation: CaptionAnimationId;
    position: "top" | "middle" | "bottom";
    font: string;
    size: number;
    text_color: string;
    highlight_color: string;
    bold: boolean;
  };
  grade: { contrast: number; saturation: number; brightness: number; warmth: number };
  intensity: "Simple" | "Modern" | "Professional" | "Cinematic";
};

export type CaptionAnimationId = "karaoke" | "pop" | "slide" | "fade" | "box" | "none";

export const CAPTION_ANIMATIONS: { id: CaptionAnimationId; label: string; description: string }[] = [
  { id: "karaoke", label: "Karaoke sweep", description: "Words light up in the highlight colour as they are spoken." },
  { id: "pop", label: "Pop", description: "Each line scales in with a quick punch." },
  { id: "slide", label: "Slide up", description: "Lines rise into place from below." },
  { id: "fade", label: "Soft fade", description: "Calm fade in/out, best for cinematic edits." },
  { id: "box", label: "Bold box", description: "Solid caption plate for busy footage." },
  { id: "none", label: "Static", description: "No animation — maximum readability." },
];

/** Effect library. Every filter here is verified against common FFmpeg builds. */
export const EFFECTS: EffectDefinition[] = [
  {
    id: "warm_grade",
    label: "Warm Indian sun",
    group: "Grade",
    description: "Golden warmth with gentle contrast — flattering on skin tones.",
    build: () => [
      "colorbalance=rs=0.06:gs=0.02:bs=-0.05",
      "eq=contrast=1.05:saturation=1.08:brightness=0.02",
    ],
  },
  {
    id: "teal_orange",
    label: "Teal & orange",
    group: "Grade",
    description: "The blockbuster split-tone look.",
    build: () => ["colorbalance=rs=0.05:bs=0.08", "eq=contrast=1.10:saturation=1.12"],
  },
  {
    id: "saturation_pop",
    label: "Colour pop",
    group: "Grade",
    description: "Punchy saturation for Reels and gaming.",
    build: () => ["eq=saturation=1.32:contrast=1.06"],
  },
  {
    id: "high_contrast",
    label: "High contrast",
    group: "Grade",
    description: "Deep shadows and bright highlights for bold edits.",
    build: () => ["eq=contrast=1.24:brightness=-0.01:saturation=1.05"],
  },
  {
    id: "bw",
    label: "Mono drama",
    group: "Grade",
    description: "High-contrast black and white.",
    build: () => ["hue=s=0", "eq=contrast=1.18:brightness=0.02"],
  },
  {
    id: "cool_teal",
    label: "Cool teal",
    group: "Grade",
    description: "Clean, techy cool cast for business and education.",
    build: () => ["colorbalance=bs=0.07:rs=-0.03", "eq=contrast=1.04"],
  },
  {
    id: "zoom_in",
    label: "Slow push-in",
    group: "Motion",
    description: "Cinematic 10% zoom across the clip.",
    build: ({ w, h }) => [
      `zoompan=z='min(zoom+0.0006,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=30`,
    ],
  },
  {
    id: "zoom_out",
    label: "Reveal pull-back",
    group: "Motion",
    description: "Starts tight, pulls back to reveal the frame.",
    build: ({ w, h }) => [
      `zoompan=z='max(1.0,1.10-0.0007*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=30`,
    ],
  },
  {
    id: "punch_pulse",
    label: "Beat pulse",
    group: "Motion",
    description: "Subtle rhythmic zoom that follows a beat feel.",
    build: ({ w, h }) => [
      `zoompan=z='1.035+0.02*sin(on/7)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=30`,
    ],
  },
  {
    id: "micro_shake",
    label: "Handheld life",
    group: "Motion",
    description: "Tiny camera drift so static shots feel alive.",
    build: ({ w, h }) => [`crop=iw-12:ih-12:6+4*sin(n*1.7):6+4*cos(n*2.3)`, `scale=${w}:${h}`],
  },
  {
    id: "film_grain",
    label: "Film grain",
    group: "Texture",
    description: "Fine 35mm-style grain.",
    build: () => ["noise=alls=7:allf=t+u"],
  },
  {
    id: "vignette",
    label: "Vignette",
    group: "Texture",
    description: "Darkened corners for focus.",
    build: () => ["vignette=PI/4.6"],
  },
  {
    id: "dreamy",
    label: "Dreamy bloom",
    group: "Texture",
    description: "Soft diffusion with lifted highlights.",
    build: () => ["gblur=sigma=1.1", "eq=brightness=0.03:contrast=0.98:saturation=1.05"],
  },
  {
    id: "sharpen",
    label: "Crisp detail",
    group: "Texture",
    description: "Sharpen faces and text-heavy footage.",
    build: () => ["unsharp=5:5:0.7:5:5:0"],
  },
  {
    id: "flash_in",
    label: "White flash intro",
    group: "Frame",
    description: "A quick flash on the first frame for scroll-stopping.",
    build: () => ["fade=t=in:st=0:d=0.28:color=white"],
  },
  {
    id: "fade_out",
    label: "Fade to black",
    group: "Frame",
    description: "Soft close for cinematic edits.",
    build: ({ duration }) => [`fade=t=out:st=${Math.max(0, duration - 0.5).toFixed(2)}:d=0.5`],
  },
  {
    id: "cinema_bars",
    label: "Cinema bars",
    group: "Frame",
    description: "2.39:1 letterbox bars on the vertical frame.",
    build: ({ h }) => [
      `drawbox=x=0:y=0:w=iw:h=${Math.round(h * 0.085)}:color=black:t=fill`,
      `drawbox=x=0:y=${Math.round(h * 0.915)}:w=iw:h=${Math.round(h * 0.085)}:color=black:t=fill`,
    ],
  },
  {
    id: "mirror",
    label: "Mirror flip",
    group: "Frame",
    description: "Horizontal flip (fix reversed phone footage).",
    build: () => ["hflip"],
  },
];

export const EFFECT_IDS = new Set(EFFECTS.map((e) => e.id));

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "auto",
    name: "Auto (studio pick)",
    tagline: "Let the planner choose",
    description: "Uses the category playbook and detected speech to pick the safest, highest-retention look.",
    accent: "#ff9f1c",
    emoji: "✨",
    suggested_effects: [],
    caption: { animation: "karaoke", position: "bottom", font: "Poppins", size: 72, text_color: "#FFFFFF", highlight_color: "#FF9F1C", bold: true },
    grade: { contrast: 0.08, saturation: 1.1, brightness: 0.02, warmth: 0.1 },
    intensity: "Modern",
  },
  {
    id: "reel_banger",
    name: "Reel Banger",
    tagline: "Fast, loud, scroll-stopping",
    description: "Warm punch, colour pop, flash intro and karaoke captions built for 1.5s hooks.",
    accent: "#f43f5e",
    emoji: "⚡",
    suggested_effects: ["warm_grade", "saturation_pop", "flash_in", "sharpen"],
    caption: { animation: "karaoke", position: "bottom", font: "Poppins", size: 80, text_color: "#FFFFFF", highlight_color: "#FF3D71", bold: true },
    grade: { contrast: 0.14, saturation: 1.18, brightness: 0.03, warmth: 0.2 },
    intensity: "Modern",
  },
  {
    id: "telugu_talkies",
    name: "Telugu Talkies",
    tagline: "తెలుగు podcast & vlog cuts",
    description: "Telugu-first captions with the bundled Noto Sans Telugu, warm skin tones and a gentle push-in.",
    accent: "#ffb340",
    emoji: "🪔",
    suggested_effects: ["warm_grade", "zoom_in", "sharpen"],
    caption: { animation: "karaoke", position: "bottom", font: "Noto Sans Telugu", size: 76, text_color: "#FFFFFF", highlight_color: "#FFB340", bold: true },
    grade: { contrast: 0.08, saturation: 1.08, brightness: 0.03, warmth: 0.18 },
    intensity: "Professional",
  },
  {
    id: "cinematic_vlog",
    name: "Cinematic Vlog",
    tagline: "Film-print travel & story",
    description: "Teal-orange grade, film grain, slow push-in and restrained lower-third captions.",
    accent: "#38bdf8",
    emoji: "🎬",
    suggested_effects: ["teal_orange", "film_grain", "vignette", "zoom_in"],
    caption: { animation: "fade", position: "bottom", font: "Montserrat", size: 60, text_color: "#FFFFFF", highlight_color: "#38BDF8", bold: false },
    grade: { contrast: 0.12, saturation: 0.98, brightness: -0.01, warmth: 0.05 },
    intensity: "Cinematic",
  },
  {
    id: "podcast_pro",
    name: "Podcast Pro",
    tagline: "Clean, readable, quote-first",
    description: "Neutral grade, crisp detail and two-line captions that never cover the mic.",
    accent: "#34d399",
    emoji: "🎙️",
    suggested_effects: ["sharpen", "zoom_in"],
    caption: { animation: "box", position: "bottom", font: "Roboto", size: 62, text_color: "#FFFFFF", highlight_color: "#34D399", bold: false },
    grade: { contrast: 0.06, saturation: 1.02, brightness: 0.02, warmth: 0 },
    intensity: "Professional",
  },
  {
    id: "motivational_fire",
    name: "Motivational Fire",
    tagline: "Big lines, rising energy",
    description: "High contrast, slow push-in and bold two-line captions for quote clips.",
    accent: "#fb7185",
    emoji: "🔥",
    suggested_effects: ["high_contrast", "vignette", "zoom_in", "fade_out"],
    caption: { animation: "pop", position: "middle", font: "Montserrat", size: 86, text_color: "#FFFFFF", highlight_color: "#FB7185", bold: true },
    grade: { contrast: 0.18, saturation: 1.05, brightness: -0.02, warmth: 0.08 },
    intensity: "Modern",
  },
  {
    id: "education_clean",
    name: "Education Clean",
    tagline: "Explain clearly, step by step",
    description: "Cool neutral grade, crisp text and boxed captions that stay readable on slides.",
    accent: "#60a5fa",
    emoji: "📚",
    suggested_effects: ["cool_teal", "sharpen"],
    caption: { animation: "slide", position: "bottom", font: "Poppins", size: 64, text_color: "#FFFFFF", highlight_color: "#60A5FA", bold: false },
    grade: { contrast: 0.05, saturation: 1.0, brightness: 0.03, warmth: -0.05 },
    intensity: "Simple",
  },
  {
    id: "gaming_hype",
    name: "Gaming Hype",
    tagline: "Clutch plays, loud captions",
    description: "Colour pop, beat pulse and punchy pop captions for gameplay.",
    accent: "#a855f7",
    emoji: "🎮",
    suggested_effects: ["saturation_pop", "punch_pulse", "sharpen"],
    caption: { animation: "pop", position: "bottom", font: "Bebas Neue", size: 88, text_color: "#FFFFFF", highlight_color: "#A855F7", bold: true },
    grade: { contrast: 0.16, saturation: 1.25, brightness: 0.02, warmth: 0.02 },
    intensity: "Modern",
  },
  {
    id: "travel_postcard",
    name: "Travel Postcard",
    tagline: "Colourful, dreamy, wide",
    description: "Warm grade, dreamy bloom and fade captions for destination clips.",
    accent: "#fbbf24",
    emoji: "🌏",
    suggested_effects: ["warm_grade", "dreamy", "zoom_out"],
    caption: { animation: "fade", position: "bottom", font: "Poppins", size: 66, text_color: "#FFFFFF", highlight_color: "#FBBF24", bold: false },
    grade: { contrast: 0.06, saturation: 1.15, brightness: 0.04, warmth: 0.2 },
    intensity: "Cinematic",
  },
  {
    id: "documentary_calm",
    name: "Documentary Calm",
    tagline: "Quiet, observational",
    description: "Restrained grade, film grain and static lower-third captions.",
    accent: "#94a3b8",
    emoji: "🎥",
    suggested_effects: ["film_grain", "cinema_bars"],
    caption: { animation: "none", position: "bottom", font: "Roboto", size: 56, text_color: "#FFFFFF", highlight_color: "#94A3B8", bold: false },
    grade: { contrast: 0.1, saturation: 0.9, brightness: -0.01, warmth: 0.02 },
    intensity: "Cinematic",
  },
];

export const PRESET_IDS = new Set(STYLE_PRESETS.map((p) => p.id));

export function getPreset(id: string | null | undefined) {
  return STYLE_PRESETS.find((p) => p.id === id) ?? STYLE_PRESETS[0];
}

/** Builds the FFmpeg filter chain for the selected preset + extra effects. */
export function buildEffectFilters(opts: {
  presetId: string;
  effectIds: string[];
  w: number;
  h: number;
  duration: number;
  variationIndex: number;
}) {
  const preset = getPreset(opts.presetId);
  const ids = Array.from(new Set([...preset.suggested_effects, ...opts.effectIds])).filter((id) =>
    EFFECT_IDS.has(id),
  );
  const ctx: EffectContext = {
    w: opts.w,
    h: opts.h,
    duration: opts.duration,
    variationIndex: opts.variationIndex,
  };
  const filters: string[] = [];
  for (const id of ids) {
    const effect = EFFECTS.find((e) => e.id === id);
    if (!effect?.build) continue;
    filters.push(...effect.build(ctx));
  }
  return { filters, preset };
}

/** Metadata payload for the UI (never includes server-only builders). */
export function effectCatalog() {
  return EFFECTS.map(({ id, label, group, description }) => ({ id, label, group, description }));
}

export function presetCatalog() {
  return STYLE_PRESETS.map((p) => ({
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    accent: p.accent,
    emoji: p.emoji,
    suggested_effects: p.suggested_effects.filter((id) => EFFECT_IDS.has(id)),
    caption: p.caption,
    intensity: p.intensity,
  }));
}
