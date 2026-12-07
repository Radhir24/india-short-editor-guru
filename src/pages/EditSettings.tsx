import { ArrowLeft, Captions, Layers, Languages, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LoadingPage,
  Select,
  Textarea,
  Toggle,
} from "../components/ui";
import { ApiError, api, type Entitlement } from "../lib/api";
import { ASPECTS, CATEGORIES, countLabel, FONTS, INTENSITIES, POSITIONS } from "../lib/format";

type Capabilities = {
  rendering: { ready: boolean; detail: string };
  ai: { primary_configured: boolean; fallback_configured: boolean };
};

type PresetOption = {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accent: string;
  emoji: string;
  suggested_effects: string[];
  caption: {
    animation: string;
    position: string;
    font: string;
    size: number;
    text_color: string;
    highlight_color: string;
    bold: boolean;
  };
  intensity: string;
};

type EffectOption = {
  id: string;
  label: string;
  group: "Grade" | "Motion" | "Texture" | "Frame" | "Caption";
  description: string;
};

type LanguageOption = {
  code: string;
  label: string;
  native: string;
  group: "Featured" | "India" | "World";
};

type Catalogue = {
  presets: PresetOption[];
  effects: EffectOption[];
  caption_animations: { id: string; label: string; description: string }[];
  languages: LanguageOption[];
  fonts: string[];
  transcription_configured: boolean;
};

const SAMPLE: Record<string, string> = {
  te: "ఇది నిజంగా సూపర్ ఐడియా",
  "te-Latn": "idhi nijamga super idea",
  en: "This is actually a great idea",
  hi: "ये सच में शानदार आइडिया है",
  "hi-Latn": "ye sach mein shandar idea hai",
  ta: "இது உண்மையில் ஒரு அருமையான யோசனை",
  kn: "ಇದು ನಿಜವಾಗಿಯೂ ಒಂದು ಒಳ್ಳೆಯ ಐಡಿಯಾ",
  ml: "ഇത് ശരിക്കും ഒരു നല്ല ആശയമാണ്",
  auto: "Captions match the spoken language",
};

/** Short caption used inside the tiny style-pack preview frame (it is only 40px wide). */
const SAMPLE_THUMB: Record<string, string> = {
  te: "సూపర్ ఐడియా",
  "te-Latn": "super idea",
  en: "great idea",
  hi: "शानदार आइडिया",
  "hi-Latn": "shandar idea",
  ta: "அருமையானது",
  kn: "ಒಳ್ಳೆಯದು",
  ml: "നല്ല ആശയം",
  auto: "spoken words",
};

const aspectCopy: Record<string, string> = {
  "9:16": "Reels & Shorts",
  "16:9": "YouTube / landscape",
  "1:1": "Feed square",
};

export default function EditSettings() {
  const { videoId } = useParams();
  const navigate = useNavigate();
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maxVariations, setMaxVariations] = useState(4);

  const [form, setForm] = useState({
    project_title: "",
    category: "Reels" as (typeof CATEGORIES)[number],
    aspect_ratio: "9:16" as (typeof ASPECTS)[number],
    subtitle_font: "Poppins" as string,
    font_size: 72,
    text_color: "#FFFFFF",
    highlight_color: "#FF9F1C",
    subtitle_position: "bottom" as (typeof POSITIONS)[number],
    word_highlight: true,
    intensity: "Modern" as (typeof INTENSITIES)[number],
    requested_versions: 1,
    prompt: "",
    preset: "auto",
    effects: [] as string[],
    caption_language: "auto",
    caption_enabled: true,
    caption_animation: "karaoke",
  });

  useEffect(() => {
    Promise.all([
      api.get<{ entitlement: Entitlement }>("/api/dashboard"),
      api.get<Capabilities>("/api/capabilities").catch(() => null),
      api.get<Catalogue>("/api/presets"),
      api.get<{ max_variations_per_job: number }>("/api/public/settings").catch(() => null),
    ])
      .then(([d, c, cat, s]) => {
        setEntitlement(d.entitlement);
        setCaps(c);
        setCatalogue(cat);
        if (s?.max_variations_per_job) setMaxVariations(Math.min(4, s.max_variations_per_job));
      })
      .catch((e) => setError(e?.message ?? "Could not load your session"))
      .finally(() => setLoading(false));
  }, []);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const applyPreset = (preset: PresetOption) => {
    setForm((f) => ({
      ...f,
      preset: preset.id,
      effects: Array.from(new Set([...preset.suggested_effects])),
      subtitle_font: preset.caption.font,
      font_size: preset.caption.size,
      text_color: preset.caption.text_color,
      highlight_color: preset.caption.highlight_color,
      subtitle_position: preset.caption.position as (typeof POSITIONS)[number],
      caption_animation: preset.caption.animation,
      intensity: preset.intensity as (typeof INTENSITIES)[number],
      word_highlight: preset.caption.bold,
    }));
  };

  const toggleEffect = (id: string) => {
    setForm((f) => {
      const active = f.effects.includes(id);
      if (active) return { ...f, effects: f.effects.filter((e) => e !== id) };
      if (f.effects.length >= 8) return f;
      return { ...f, effects: [...f.effects, id] };
    });
  };

  const submit = async () => {
    setError(null);
    if (!videoId) return;
    setSubmitting(true);
    try {
      const res = await api.post<{ job: { id: string }; charged: { credits: number; source: string } }>(
        "/api/jobs",
        {
          uploaded_video_id: videoId,
          project_title: form.project_title.trim() || undefined,
          category: form.category,
          aspect_ratio: form.aspect_ratio,
          subtitle_font: form.subtitle_font,
          font_size: Number(form.font_size),
          text_color: form.text_color,
          highlight_color: form.highlight_color,
          subtitle_position: form.subtitle_position,
          word_highlight: form.word_highlight,
          intensity: form.intensity,
          requested_versions: Number(form.requested_versions),
          prompt: form.prompt,
          preset: form.preset,
          effects: form.effects,
          caption_language: form.caption_language,
          caption_enabled: form.caption_enabled,
          caption_animation: form.caption_animation,
        },
      );
      navigate(`/app/jobs/${res.job.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setError(err.message);
        if (err.data?.entitlement) setEntitlement(err.data.entitlement);
      } else {
        setError(err instanceof ApiError ? err.message : "Could not create the job");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingPage label="Loading the studio brain" />;

  const activePreset = catalogue?.presets.find((p) => p.id === form.preset);
  const sample = SAMPLE[form.caption_language] ?? SAMPLE.en;
  const isTeluguish = form.caption_language === "te-Latn";
  const groupedEffects = (catalogue?.effects ?? []).reduce<Record<string, EffectOption[]>>((acc, effect) => {
    acc[effect.group] = [...(acc[effect.group] ?? []), effect];
    return acc;
  }, {});
  const featuredLanguages = catalogue?.languages.filter((l) => l.group === "Featured") ?? [];
  const indiaLanguages = catalogue?.languages.filter((l) => l.group === "India") ?? [];
  const worldLanguages = catalogue?.languages.filter((l) => l.group === "World") ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/app/new" className="mb-2 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Change upload
          </Link>
          <h1 className="text-2xl font-semibold md:text-3xl">Style your edit</h1>
          <p className="mt-1 text-sm text-slate-400">
            Step 2 of 2 — style pack, effects and caption language are passed to the AI planner and the FFmpeg
            renderer.
          </p>
        </div>
        {entitlement ? (
          <Badge tone={entitlement.allowed ? "success" : "warning"}>
            {entitlement.subscription?.plan.unlimited
              ? "Unlimited plan"
              : entitlement.subscription
                ? `${countLabel(entitlement.remaining ?? 0, "credit")} left`
                : entitlement.free_credit_available
                  ? "Free edit available"
                  : "No credits"}
          </Badge>
        ) : null}
      </div>

      {error ? (
        <Alert tone={error.toLowerCase().includes("credit") || error.toLowerCase().includes("plan") ? "warning" : "danger"}>
          {error}
          {entitlement && !entitlement.allowed ? (
            <div className="mt-2"><Link to="/app/payments" className="link">Choose a plan →</Link></div>
          ) : null}
        </Alert>
      ) : null}

      {caps && !caps.rendering.ready ? (
        <Alert tone="warning" title="Rendering is not set up yet">
          {caps.rendering.detail} You can still submit; the job is retained and the credit refunded until the
          worker is available.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-4">
          {/* Style packs */}
          <Card>
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <Layers className="h-4 w-4" /> Style packs
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              Pre-installed editing recipes: grade, motion, texture and caption timing. Picking one fills the
              controls below — tweak anything afterwards.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(catalogue?.presets ?? []).map((preset) => {
                const active = form.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`group relative overflow-hidden rounded-xl border p-3 text-left transition ${
                      active ? "border-white/30 bg-white/[0.06]" : "border-white/10 hover:border-white/25"
                    }`}
                  >
                    <div
                      className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-30 blur-2xl transition group-hover:opacity-50"
                      style={{ background: preset.accent }}
                    />
                    <div className="relative flex items-center gap-2">
                      <span className="text-base">{preset.emoji}</span>
                      <p className="text-sm font-medium text-white">{preset.name}</p>
                      {active ? <Badge tone="success" className="ml-auto">Selected</Badge> : null}
                    </div>
                    <p className="relative mt-0.5 break-words text-[11px] leading-relaxed text-slate-400">{preset.tagline}</p>
                    <div className="relative mt-2 flex gap-2">
                      <div
                        className="relative h-16 w-10 shrink-0 overflow-hidden rounded-md border border-white/10"
                        style={{
                          background: `linear-gradient(160deg, ${preset.accent}55, #0b0b12 70%)`,
                        }}
                      >
                        <span
                          className="absolute inset-x-0.5 bottom-1 block break-words px-0.5 text-center text-[6px] font-bold leading-[1.35]"
                          style={{ color: preset.caption.text_color }}
                        >
                          {SAMPLE_THUMB[form.caption_language] ?? SAMPLE_THUMB.en}
                        </span>
                        <span className="absolute inset-x-0 top-0 h-1/3 bg-black/20" />
                      </div>
                      <p className="text-[11px] leading-snug text-slate-400">{preset.description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Format */}
          <Card>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-400">Format</h2>
            <div className="space-y-4">
              <Field label="Project name" hint="Used to find this edit later">
                <Input
                  value={form.project_title}
                  onChange={(e) => set("project_title", e.target.value)}
                  placeholder="e.g. Podcast clip — money mindset"
                  maxLength={120}
                />
              </Field>

              <div>
                <span className="label">Category</span>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => set("category", c)}
                      className={`rounded-full border px-3 py-1.5 text-xs transition ${
                        form.category === c
                          ? "border-saffron-500/60 bg-saffron-500/15 text-saffron-200"
                          : "border-white/10 text-slate-300 hover:border-white/25"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="label">Aspect ratio</span>
                <div className="grid grid-cols-3 gap-2">
                  {ASPECTS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => set("aspect_ratio", a)}
                      className={`rounded-xl border p-3 text-center transition ${
                        form.aspect_ratio === a
                          ? "border-saffron-500/60 bg-saffron-500/10"
                          : "border-white/10 hover:border-white/25"
                      }`}
                    >
                      <span className="block font-mono text-sm text-white">{a}</span>
                      <span className="mt-0.5 block text-[10px] text-slate-500">{aspectCopy[a]}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          {/* Captions & language */}
          <Card>
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <Languages className="h-4 w-4" /> Captions & language
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              Speech is transcribed first (Whisper, Gemini fallback), so captions are the actual words spoken —
              not invented text.
            </p>

            <div className="mb-3">
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                {featuredLanguages.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => set("caption_language", lang.code)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      form.caption_language === lang.code
                        ? "border-saffron-500/60 bg-saffron-500/15 text-saffron-200"
                        : "border-white/10 text-slate-300 hover:border-white/25"
                    }`}
                  >
                    {lang.code === "te" ? "తెలుగు · Telugu" : lang.label}
                  </button>
                ))}
              </div>
              <Field label="Or choose any supported language" hint={`${(catalogue?.languages.length ?? 0)} languages available`}>
                <Select
                  value={form.caption_language}
                  onChange={(e) => set("caption_language", e.target.value)}
                >
                  <optgroup label="Featured">
                    {featuredLanguages.map((l) => (
                      <option key={l.code} value={l.code}>{l.label} — {l.native}</option>
                    ))}
                  </optgroup>
                  <optgroup label="India">
                    {indiaLanguages.map((l) => (
                      <option key={l.code} value={l.code}>{l.label} — {l.native}</option>
                    ))}
                  </optgroup>
                  <optgroup label="World">
                    {worldLanguages.map((l) => (
                      <option key={l.code} value={l.code}>{l.label} — {l.native}</option>
                    ))}
                  </optgroup>
                </Select>
              </Field>
              {isTeluguish ? (
                <p className="mt-1.5 text-[11px] text-saffron-300">
                  Teluguish writes Telugu speech in English letters (em cheptunnav, chala bagundi) using built-in
                  phonetic transliteration — perfect for urban Telugu audiences.
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Caption font" hint="Telugu lines automatically use Noto Sans Telugu">
                <Select value={form.subtitle_font} onChange={(e) => set("subtitle_font", e.target.value)}>
                  {(catalogue?.fonts ?? FONTS).map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Caption animation">
                <Select
                  value={form.caption_animation}
                  onChange={(e) => set("caption_animation", e.target.value)}
                >
                  {(catalogue?.caption_animations ?? []).map((a) => (
                    <option key={a.id} value={a.id}>{a.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label={`Font size — ${form.font_size}px`} hint="Actual pixels on the rendered frame">
                <input
                  type="range"
                  min={36}
                  max={120}
                  step={2}
                  value={form.font_size}
                  onChange={(e) => set("font_size", Number(e.target.value))}
                  className="mt-2 w-full accent-[#ff9f1c]"
                />
              </Field>
              <Field label="Position">
                <Select
                  value={form.subtitle_position}
                  onChange={(e) => set("subtitle_position", e.target.value as (typeof POSITIONS)[number])}
                >
                  {POSITIONS.map((p) => (
                    <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Text colour">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.text_color}
                    onChange={(e) => set("text_color", e.target.value.toUpperCase())}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-white/10 bg-ink-850"
                  />
                  <Input
                    value={form.text_color}
                    onChange={(e) => set("text_color", e.target.value.toUpperCase())}
                    className="font-mono text-xs"
                  />
                </div>
              </Field>
              <Field label="Highlight colour">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.highlight_color}
                    onChange={(e) => set("highlight_color", e.target.value.toUpperCase())}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-white/10 bg-ink-850"
                  />
                  <Input
                    value={form.highlight_color}
                    onChange={(e) => set("highlight_color", e.target.value.toUpperCase())}
                    className="font-mono text-xs"
                  />
                </div>
              </Field>
              <div className="sm:col-span-2">
                <Toggle
                  checked={form.caption_enabled}
                  onChange={(v) => set("caption_enabled", v)}
                  label="Burn captions into the video"
                  description="Turn off for a clean grade-only cut (no transcription cost)."
                />
              </div>
              <div className="sm:col-span-2">
                <Toggle
                  checked={form.word_highlight}
                  onChange={(v) => set("word_highlight", v)}
                  label="Word highlighting"
                  description="Karaoke-style emphasis of each word as it is spoken."
                />
              </div>
            </div>
          </Card>

          {/* Effects */}
          <Card>
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <Wand2 className="h-4 w-4" /> Effects & animations
            </h2>
            <p className="mb-3 text-xs text-slate-500">
              {form.effects.length}/8 selected. Preset effects are already included — these are extras applied by
              FFmpeg.
            </p>
            <div className="space-y-3">
              {Object.entries(groupedEffects).map(([group, effects]) => (
                <div key={group}>
                  <p className="mb-1.5 text-[11px] uppercase tracking-wide text-slate-500">{group}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {effects.map((effect) => {
                      const active = form.effects.includes(effect.id);
                      return (
                        <button
                          key={effect.id}
                          type="button"
                          title={effect.description}
                          onClick={() => toggleEffect(effect.id)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
                            active
                              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                              : "border-white/10 text-slate-300 hover:border-white/25"
                          }`}
                        >
                          {effect.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Direction */}
          <Card>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-400">Edit direction</h2>
            <div className="space-y-4">
              <div>
                <span className="label">Editing intensity</span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {INTENSITIES.map((i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => set("intensity", i)}
                      className={`rounded-xl border px-2 py-2.5 text-xs transition ${
                        form.intensity === i
                          ? "border-saffron-500/60 bg-saffron-500/10 text-white"
                          : "border-white/10 text-slate-300 hover:border-white/25"
                      }`}
                    >
                      {i}
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Output versions" hint={`Each version is a separate FFmpeg render. Max ${maxVariations}.`}>
                <Select
                  value={form.requested_versions}
                  onChange={(e) => set("requested_versions", Number(e.target.value))}
                >
                  {Array.from({ length: maxVariations }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n} version{n === 1 ? "" : "s"}</option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Editing prompt"
                hint="Tell the AI the intent: hook, tone, language, what to cut around."
              >
                <Textarea
                  rows={5}
                  maxLength={1200}
                  value={form.prompt}
                  onChange={(e) => set("prompt", e.target.value)}
                  placeholder="తెలుగు పాడ్కాస్ట్ క్లిప్ — మొదటి లైన్ హుక్గా వాడండి, టెలుగీష్ సబ్టైటిల్స్, 3 స్టెప్ యాక్షన్ ప్లాన్ హైలైట్ చేయండి."
                />
                <p className="mt-1 text-right text-[11px] text-slate-600">{form.prompt.length}/1200</p>
              </Field>
            </div>
          </Card>
        </div>

        {/* Live preview + summary */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card>
            <h3 className="mb-2 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-slate-400">
              Preview
              <span className="text-[10px] font-normal normal-case text-slate-500">approximate</span>
            </h3>
            <div className="mx-auto w-full max-w-[220px]">
              <div className="relative aspect-[9/16] overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-ink-800 to-ink-950">
                <div
                  className="absolute inset-0 opacity-70"
                  style={{
                    background: `radial-gradient(circle at 30% 20%, ${activePreset?.accent ?? "#ff9f1c"}55, transparent 60%), linear-gradient(160deg, rgba(255,255,255,0.06), transparent)`,
                  }}
                />
                <div className="absolute inset-x-3 top-3 flex justify-between text-[8px] text-slate-400">
                  <span>{form.aspect_ratio}</span>
                  <span>{form.category}</span>
                </div>
                <p
                  className="absolute inset-x-2 text-center leading-tight"
                  style={{
                    top: form.subtitle_position === "top" ? "14%" : form.subtitle_position === "middle" ? "46%" : undefined,
                    bottom: form.subtitle_position === "bottom" ? "16%" : undefined,
                    color: form.text_color,
                    fontFamily: `"${form.subtitle_font}", Inter, sans-serif`,
                    fontSize: `${Math.max(9, form.font_size / 6)}px`,
                    fontWeight: 700,
                    textShadow: `0 0 6px ${form.highlight_color}, 0 2px 2px rgba(0,0,0,0.8)`,
                  }}
                >
                  {sample}
                </p>
                <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
                  <div className="h-full w-2/3" style={{ background: form.highlight_color }} />
                </div>
              </div>
            </div>
            <p className="mt-2 text-center text-[11px] text-slate-500">
              {activePreset?.name ?? "Auto"} · {form.caption_animation} · {form.effects.length + (activePreset?.suggested_effects.length ?? 0)} effects
            </p>
          </Card>

          <Card>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Job summary</h3>
            <dl className="mt-3 space-y-2 text-sm">
              {[
                ["Category", form.category],
                ["Aspect", `${form.aspect_ratio} · ${aspectCopy[form.aspect_ratio]}`],
                ["Caption language", form.caption_language === "auto" ? "Auto detect" : form.caption_language],
                ["Font", `${form.subtitle_font} · ${form.font_size}px`],
                ["Animation", form.caption_animation],
                ["Intensity", form.intensity],
                ["Versions", `${form.requested_versions}`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-slate-400">{k}</dt>
                  <dd className="text-right text-slate-200">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-400">
              {entitlement?.subscription
                ? `Charging 1 credit from ${entitlement.subscription.plan.name}.`
                : "Charging your one-time free credit."}{" "}
              Failed or setup-blocked jobs are refunded automatically.
            </div>
            <Button
              className="mt-4 w-full"
              size="lg"
              icon={Sparkles}
              loading={submitting}
              disabled={!entitlement?.allowed}
              onClick={() => void submit()}
            >
              {entitlement?.allowed ? "Start AI edit" : "No credits available"}
            </Button>
            {!entitlement?.allowed ? (
              <Link to="/app/payments" className="mt-2 block text-center text-xs text-saffron-400 hover:underline">
                Choose a plan →
              </Link>
            ) : null}
          </Card>

          <Card>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Captions className="h-4 w-4 text-saffron-400" /> How captions are made
            </h3>
            <ol className="mt-2 space-y-2 text-xs leading-relaxed text-slate-400">
              <li><span className="text-slate-200">1.</span> Audio is extracted at 16kHz mono.</li>
              <li><span className="text-slate-200">2.</span> Whisper transcribes with timestamps (Gemini fallback).</li>
              <li><span className="text-slate-200">3.</span> Lines are re-flowed to short caption chunks.</li>
              <li><span className="text-slate-200">4.</span> Telugu → Telugu script or phonetic Teluguish; other languages translated.</li>
              <li><span className="text-slate-200">5.</span> ASS captions are burned with your style.</li>
            </ol>
            {catalogue && !catalogue.transcription_configured ? (
              <p className="mt-2 text-[11px] text-amber-300">
                Provider keys are not configured yet, so transcription cannot run on this deployment.
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}
