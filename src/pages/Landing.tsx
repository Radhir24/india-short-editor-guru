import {
  ArrowRight,
  Captions,
  Check,
  Clapperboard,
  Crop,
  Film,
  Gauge,
  Layers,
  Lock,
  Smartphone,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api as apiClient } from "../lib/api";
import { Brand } from "../components/AppShell";
import { ArrowLink, Badge, LinkButton } from "../components/ui";
import { api, type Plan } from "../lib/api";
import { planDuration } from "../lib/format";

const features = [
  {
    icon: Sparkles,
    title: "AI editing plan, not guesswork",
    body: "OpenAI reads your brief plus sampled frames and returns a structured plan: hook, cuts, captions, grade. Gemini is the automatic fallback.",
  },
  {
    icon: Crop,
    title: "Every format, one upload",
    body: "9:16 Reels and Shorts, 16:9 YouTube, 1:1 feed. Frame-accurate crop and encode on the server.",
  },
  {
    icon: Captions,
    title: "Subtitle styling you control",
    body: "Poppins, Montserrat, Roboto or Bebas Neue — with size, text colour, highlight colour and placement.",
  },
  {
    icon: Layers,
    title: "Multiple versions per job",
    body: "Ask for up to 4 variations. Each one is a separate real render, ready to download.",
  },
  {
    icon: Gauge,
    title: "Honest status, always",
    body: "Queued, analyzing, planning, rendering. You only see “ready” when the MP4 exists on the server.",
  },
  {
    icon: Lock,
    title: "Private by design",
    body: "Ownership checks on every request, signed download links that expire, and admin-only settings.",
  },
];

const categories = [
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
];

type StylePresetPreview = {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  emoji: string;
};

const CAPTION_LANGUAGE_PILLS = [
  "తెలుగు Telugu",
  "Teluguish",
  "English",
  "हिन्दी Hindi",
  "Hinglish",
  "தமிழ் Tamil",
  "ಕನ್ನಡ Kannada",
  "മലയാളം Malayalam",
  "বাংলা Bengali",
  "मराठी Marathi",
  "+30 more",
];

export default function Landing() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [presets, setPresets] = useState<StylePresetPreview[]>([]);

  useEffect(() => {
    apiClient
      .get<{ presets: StylePresetPreview[] }>("/api/presets")
      .then((r) => setPresets(r.presets.filter((p) => p.id !== "auto")))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    api
      .get<{ plans: Plan[] }>("/api/plans")
      .then((res) => setPlans(res.plans))
      .catch(() => setPlans([]));
  }, []);

  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:px-6">
          <Brand />
          <nav className="ml-auto hidden items-center gap-6 text-sm text-slate-400 md:flex">
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#how" className="hover:text-white">How it works</a>
            <Link to="/pricing" className="hover:text-white">Pricing</Link>
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-6">
            <LinkButton to="/login" variant="ghost" size="sm">Sign in</LinkButton>
            <LinkButton to="/signup" size="sm" icon={ArrowRight}>Start free</LinkButton>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-grid-fade" />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 md:px-6 md:pb-24 md:pt-20 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="animate-fade-up">
            <Badge tone="info" className="mb-5">
              <Zap className="h-3 w-3" /> First edit free · No card, UPI only
            </Badge>
            <h1 className="text-4xl font-semibold leading-[1.08] md:text-5xl lg:text-[3.4rem]">
              Long videos in.
              <br />
              <span className="brand-text">Scroll-stopping shorts out.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400 md:text-lg">
              <span className="font-medium text-white">India Short Editor Guru</span> turns podcast clips,
              lectures, gameplay and travel footage into Reels and Shorts. AI writes the edit plan, FFmpeg
              renders the real file — you approve and post.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <LinkButton to="/signup" size="lg" icon={ArrowRight}>
                Claim your 1 free edit
              </LinkButton>
              <LinkButton to="/pricing" size="lg" variant="secondary">
                See plans from ₹1
              </LinkButton>
            </div>
            <ul className="mt-7 grid gap-2 text-sm text-slate-400 sm:grid-cols-2">
              {[
                "Up to 3 min source, phone or desktop",
                "9:16 · 16:9 · 1:1 renders",
                "Subtitle styling with Poppins & more",
                "Server-enforced quotas, IST resets",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Product visual (real UI composition, no fake metrics) */}
          <div className="relative mx-auto w-full max-w-sm animate-fade-up">
            <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-brand-sweep opacity-20 blur-3xl" />
            <div className="rounded-[2rem] border border-white/10 bg-ink-900 p-3 shadow-card">
              <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-white/20" />
              <div className="relative overflow-hidden rounded-[1.6rem] border border-white/10 bg-gradient-to-b from-ink-800 to-ink-950">
                <div className="flex items-center justify-between px-3 py-2 text-[10px] text-slate-400">
                  <span>9:16 · Reels</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">Ready</span>
                </div>
                <div className="relative aspect-[9/16] max-h-[340px] w-full overflow-hidden bg-[radial-gradient(circle_at_30%_20%,rgba(255,159,28,0.35),transparent_60%),radial-gradient(circle_at_70%_80%,rgba(168,85,247,0.35),transparent_55%)]">
                  <div className="absolute inset-x-4 top-4 space-y-2">
                    <div className="h-2 w-2/3 rounded-full bg-white/40" />
                    <div className="h-2 w-1/2 rounded-full bg-white/20" />
                  </div>
                  <div className="absolute inset-x-3 bottom-16 rounded-lg bg-black/40 p-2 backdrop-blur">
                    <p className="text-center font-display text-sm font-semibold text-white">
                      Yeh clip <span className="text-saffron-400">rukkega nahi</span>
                    </p>
                  </div>
                  <div className="absolute inset-x-0 bottom-0 space-y-1.5 p-3">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div className="h-full w-2/3 bg-brand-sweep" />
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>0:42</span>
                      <span>1:00</span>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5 p-2">
                  {["Hook", "Captions", "Grade"].map((t) => (
                    <div key={t} className="rounded-lg border border-white/5 bg-white/[0.03] px-2 py-1.5 text-center text-[9px] text-slate-400">
                      {t}
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2">
                <div className="flex items-center gap-2 text-[11px] text-slate-300">
                  <Wand2 className="h-3.5 w-3.5 text-saffron-400" /> AI plan · 3 variants
                </div>
                <span className="text-[11px] font-medium text-saffron-400">₹1/day</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="border-y border-white/5 bg-white/[0.015] py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2 px-4 md:px-6">
          <span className="mr-2 text-xs uppercase tracking-wider text-slate-500">Built for</span>
          {categories.map((c) => (
            <span key={c} className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300">
              {c}
            </span>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16 md:px-6 md:py-24">
        <div className="mb-10 max-w-2xl">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-saffron-500">
            The studio
          </p>
          <h2 className="text-3xl font-semibold md:text-4xl">A real editing pipeline — not a demo</h2>
          <p className="mt-3 text-slate-400">
            Uploads are validated, jobs are charged against server-side entitlements, and renders run on an
            FFmpeg worker. If the worker or AI keys are not configured, you get a clear setup notice instead
            of a fake success.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="card group p-5 transition hover:border-saffron-500/25">
              <span className="mb-4 inline-flex rounded-xl bg-saffron-500/10 p-2.5 text-saffron-400">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="text-base font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Style packs + languages */}
      <section className="border-y border-white/5 bg-ink-950/60 py-14 md:py-20">
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-xl">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-saffron-500">
                Built-in editor brain
              </p>
              <h2 className="text-3xl font-semibold md:text-4xl">
                Style packs, effects and <span className="brand-text">Telugu-first captions</span>
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Ten editing recipes ship with the studio — grade, motion, grain, caption animation and timing.
                Speech is transcribed first, then rendered in Telugu script, phonetic Teluguish or English.
              </p>
            </div>
            <LinkButton to="/signup" size="sm" variant="secondary">Try a style pack</LinkButton>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {presets.map((preset) => (
              <div key={preset.id} className="card relative overflow-hidden p-3.5">
                <div
                  className="absolute -right-8 -top-8 h-20 w-20 rounded-full opacity-30 blur-2xl"
                  style={{ background: preset.accent }}
                />
                <p className="text-base">{preset.emoji}</p>
                <p className="mt-1 text-sm font-medium text-white">{preset.name}</p>
                <p className="mt-0.5 break-words text-[11px] leading-relaxed text-slate-400">{preset.tagline}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Caption languages — 40+ supported
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {CAPTION_LANGUAGE_PILLS.map((label) => (
                <span key={label} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-slate-300">
                  {label}
                </span>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              Telugu lines automatically render with the bundled Noto Sans Telugu font. Teluguish uses built-in
              phonetic transliteration — no extra service.
            </p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-y border-white/5 bg-ink-900/40 py-16 md:py-24">
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <div className="mb-10 max-w-2xl">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-saffron-500">
              Three steps
            </p>
            <h2 className="text-3xl font-semibold md:text-4xl">From raw footage to ready-to-post</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                icon: Upload,
                step: "01",
                title: "Upload & brief",
                body: "Drop an MP4/MOV/WebM, pick a category, aspect ratio, subtitle style and intensity. Add your own instructions if you have them.",
              },
              {
                icon: Wand2,
                step: "02",
                title: "AI plans, worker renders",
                body: "Your brief plus sampled frames produce one structured editing plan. The FFmpeg worker cuts, crops, grades and burns captions.",
              },
              {
                icon: Smartphone,
                step: "03",
                title: "Preview & download",
                body: "Watch each output in the browser, download the MP4, and post. Multiple versions are separate files you can compare.",
              },
            ].map((s) => (
              <div key={s.step} className="relative card p-6">
                <span className="absolute right-5 top-5 font-mono text-xs text-slate-600">{s.step}</span>
                <s.icon className="mb-4 h-6 w-6 text-saffron-400" />
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><Film className="h-3.5 w-3.5" /> MP4 H.264 output</span>
            <span className="flex items-center gap-1.5"><Clapperboard className="h-3.5 w-3.5" /> Up to 4 variations</span>
            <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Private, expiring links</span>
          </div>
        </div>
      </section>

      {/* Pricing preview */}
      <section className="mx-auto max-w-6xl px-4 py-16 md:px-6 md:py-24">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-saffron-500">Pricing</p>
            <h2 className="text-3xl font-semibold md:text-4xl">Small UPI plans, no auto-charge</h2>
            <p className="mt-2 max-w-xl text-sm text-slate-400">
              Pay by UPI, submit your 12-digit UTR, and an admin approves it manually. Nothing renews on its own.
            </p>
          </div>
          <ArrowLink to="/pricing">Compare all plans</ArrowLink>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(plans.length ? plans : []).map((plan) => (
            <div
              key={plan.code}
              className={`card flex flex-col p-5 ${plan.code === "monthly" ? "border-saffron-500/30 shadow-glow" : ""}`}
            >
              <p className="text-xs uppercase tracking-wide text-slate-500">{plan.tagline}</p>
              <p className="mt-2 font-display text-3xl font-semibold">
                ₹{plan.price_inr}
                <span className="ml-1 text-xs font-normal text-slate-500">
                  /{planDuration(plan.duration_hours)}
                </span>
              </p>
              <p className="mt-3 flex-1 text-sm text-slate-400">{plan.description}</p>
              <Link
                to="/signup"
                className="mt-4 flex items-center justify-between rounded-xl border border-white/10 px-3 py-2 text-sm text-white transition hover:border-saffron-500/40"
              >
                Get {plan.name.split(" ")[0]} <ArrowRight className="h-4 w-4 text-saffron-400" />
              </Link>
            </div>
          ))}
          {!plans.length ? (
            <div className="card p-5 text-sm text-slate-400 sm:col-span-2 lg:col-span-4">
              Plans load from the server. If this is empty, the API may still be starting.
            </div>
          ) : null}
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Fair use applies to the Unlimited plan. Daily quotas reset at midnight Asia/Kolkata.
        </p>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 md:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-ink-900 p-8 md:p-12">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-brand-sweep opacity-25 blur-3xl" />
          <h2 className="max-w-xl text-2xl font-semibold md:text-3xl">
            Your first short is on the house.
          </h2>
          <p className="mt-2 max-w-lg text-sm text-slate-400">
            One lifetime free edit, no card required. After that, plans start at ₹1 for a day.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton to="/signup" icon={ArrowRight}>Create free account</LinkButton>
            <LinkButton to="/login" variant="secondary">I already have an account</LinkButton>
          </div>
        </div>
      </section>

    </div>
  );
}
