/**
 * India Short Editor Guru — editing knowledge base ("the brain").
 *
 * This is pre-installed editing craft: platform specs, per-category playbooks,
 * retention rules, caption/timing guidelines and language conventions. It is
 * injected into every AI planning request so the model plans like a senior
 * short-form editor instead of guessing, and it drives the renderer's choices.
 * No fine-tuning or external service is required for this knowledge to apply.
 */

export const PLATFORM_SPECS = {
  reels: {
    label: "Instagram Reels",
    aspect: "9:16",
    max_seconds: 90,
    safe_top_px: 220,
    safe_bottom_px: 320,
    caption_chars_per_line: 24,
    note: "Keep text out of the top 220px (status bar) and bottom 320px (UI/CTA) of a 1920px tall frame.",
  },
  shorts: {
    label: "YouTube Shorts",
    aspect: "9:16",
    max_seconds: 180,
    safe_top_px: 180,
    safe_bottom_px: 340,
    caption_chars_per_line: 26,
    note: "Shorts UI sits on the right edge; avoid right-side text overlays near the bottom third.",
  },
  feed: {
    label: "Square feed",
    aspect: "1:1",
    max_seconds: 120,
    safe_top_px: 0,
    safe_bottom_px: 0,
    caption_chars_per_line: 32,
    note: "Centre the subject; captions can sit lower than in 9:16.",
  },
} as const;

export type CategoryPlaybook = {
  hook: string;
  pacing: "fast" | "medium" | "slow";
  cut_pattern: string;
  caption_style: string;
  audio: string;
  avoids: string;
};

/** One playbook per supported category. Used verbatim in the planner prompt. */
export const CATEGORY_PLAYBOOKS: Record<string, CategoryPlaybook> = {
  Reels: {
    hook: "Open on the strongest spoken claim or visual surprise within 1.2s; no logo, no throat-clearing.",
    pacing: "fast",
    cut_pattern: "0.8–2.5s micro-cuts, hard cuts on stressed words, one payoff beat at ~70% runtime.",
    caption_style: "Bold 3–6 word chunks, one idea per line, highlight the keyword, keep the top 25% clear.",
    audio: "Punch-in music bed at -18 LUFS under voice; duck music when speaking.",
    avoids: "Long intros, static talking-head over 4s without a zoom or caption change.",
  },
  "YouTube Shorts": {
    hook: "State the promise in the first line, then prove it with a concrete example.",
    pacing: "fast",
    cut_pattern: "1.5–3s cuts, add a zoom punch on each new claim, end on a loopable line.",
    caption_style: "Two-line max, keyword coloured, keep lower 18% clear for Shorts UI.",
    audio: "Clean voice-forward mix; short riser into the payoff.",
    avoids: "Reels-only slang, tiny text, horizontal letterboxing.",
  },
  Cinematic: {
    hook: "Start on the most beautiful frame with ambient sound, let the first cut land at ~2s.",
    pacing: "slow",
    cut_pattern: "3–6s shots, motivated cuts on movement, match cut into the payoff.",
    caption_style: "Minimal, lower third, serif-ish weight, no karaoke bounce.",
    audio: "Ambient bed + sparse score; leave breathing room between lines.",
    avoids: "Meme captions, rapid zoom pulses, oversaturated colours.",
  },
  Podcast: {
    hook: "Lead with the most quotable sentence of the clip, not the episode intro.",
    pacing: "medium",
    cut_pattern: "Cut dead air and filler; keep answer chunks 4–9s; add a B-roll/zoom every 6–8s.",
    caption_style: "Two-line readable captions, speaker colour coding, highlight names and numbers.",
    audio: "Normalise to -16 LUFS; remove room rumble; keep laughter if it adds warmth.",
    avoids: "Uneven speaker loudness, subtitles that cover the mic/face.",
  },
  Gaming: {
    hook: "Start 1s before the peak moment so viewers feel the build-up.",
    pacing: "fast",
    cut_pattern: "Fast cuts around the clutch play; slow-mo the final hit; keep the reaction facecam.",
    caption_style: "High-energy captions, uppercase keywords, game-slang allowed.",
    audio: "Game audio ducked under voice, punch SFX on hits.",
    avoids: "Spoiling the payoff frame in the first second, clipping the voice peaks.",
  },
  Education: {
    hook: "Promise one specific skill or answer, then count the steps out loud.",
    pacing: "medium",
    cut_pattern: "One concept per 4–7s beat; number overlay per step; recap in the last 3s.",
    caption_style: "High-contrast captions, step numbers in the highlight colour, avoid jargon.",
    audio: "Clear voice, soft bed, no loud drops.",
    avoids: "Cutting mid-explanation, dense paragraphs of on-screen text.",
  },
  Business: {
    hook: "Lead with the number or outcome, then the mechanism.",
    pacing: "medium",
    cut_pattern: "Clean 3–6s cuts, B-roll of the product/dashboard, one CTA at the end.",
    caption_style: "Neutral, professional; highlight metrics and brand name.",
    audio: "Confident bed, minimal SFX, voice forward.",
    avoids: "Hype slang, fake urgency, cluttered overlays.",
  },
  Travel: {
    hook: "Open on the destination's best frame, then reveal the price/practical tip.",
    pacing: "medium",
    cut_pattern: "2–4s shots with movement; match cuts between locations; one wide establishing shot.",
    caption_style: "Place names in highlight colour, price/route in a second line.",
    audio: "Location ambience + upbeat bed; keep natural sound under music.",
    avoids: "Shaky handheld without stabilisation, over-cropping landmarks.",
  },
  Motivational: {
    hook: "Open mid-sentence on the boldest claim; no greeting.",
    pacing: "medium",
    cut_pattern: "Sentence-length cuts on breaths; add a slow push-in for the closing line.",
    caption_style: "Big centre or lower-third lines, one clause per caption, keyword in highlight colour.",
    audio: "Riser into the final line, drop music for the last sentence.",
    avoids: "Cliché stock montage without a personal story beat.",
  },
  Documentary: {
    hook: "Open on a striking detail or unanswered question.",
    pacing: "slow",
    cut_pattern: "4–8s observational shots; cut on natural sound; let one answer breathe.",
    caption_style: "Lower third, speaker name/location labels, restrained animation.",
    audio: "Natural sound led, score only for transitions.",
    avoids: "Clickbait captions, jump-cut overload.",
  },
  Storytelling: {
    hook: "Start at the most tense moment, then rewind with 'it started when…'.",
    pacing: "medium",
    cut_pattern: "Beat-per-cut structure: setup, turn, payoff; hold the payoff 1.5s longer.",
    caption_style: "Narrative captions, one sentence per beat, highlight the turn.",
    audio: "Score follows the story arc, silence before the punchline.",
    avoids: "Spoiling the twist in the hook caption.",
  },
  Custom: {
    hook: "Follow the creator's brief; if none, open on the strongest 2s of the source.",
    pacing: "medium",
    cut_pattern: "Cut dead air, keep 2–5s beats, land the strongest line in the first 3s.",
    caption_style: "Readable two-line captions with one highlighted keyword.",
    audio: "Voice forward, gentle bed.",
    avoids: "Ignoring explicit instructions in the creator's prompt.",
  },
};

export const RETENTION_RULES = [
  "The first 1.5s must contain motion plus a claim or a question.",
  "Change something visual (zoom, caption, cut) at least every 3 seconds.",
  "Never end on a fade to black; end on a loopable frame or a CTA line.",
  "Caption the hook word-for-word; paraphrase nothing that was actually said.",
  "Reveal at most one number per caption line.",
  "Keep captions inside platform safe areas (top 220px / bottom 320px on 9:16).",
];

export const LANGUAGE_GUIDELINES: Record<string, string> = {
  te: "Telugu script (తెలుగు). Use natural spoken Telugu, not textbook Telugu. Keep lines ≤ 22 Telugu graphemes because Telugu glyphs are wide. Do not translate English brand names, numbers or technical terms — keep them as-is (code-mixing is normal).",
  "te-Latn":
    "Teluguish — Telugu speech written in English letters the way Telugu speakers text: 'em cheptunnav', 'chala bagundi', 'idhi super'. Keep it phonetic and casual, no Telugu script, no formal transliteration diacritics.",
  en: "English, conversational and short. If the source is Telugu, translate the meaning, not word-for-word; keep names and brands unchanged.",
  hi: "Hindi in Devanagari unless the creator's brief says Hinglish; keep brand names in Latin script.",
  auto: "Match the language actually spoken in the source; keep code-mixed words exactly as spoken.",
};

/** Compact doctrine string injected into the AI planning prompt. */
export function buildEditingDoctrine(input: {
  category: string;
  aspectRatio: string;
  captionLanguage: string;
  presetLabel?: string;
}) {
  const playbook = CATEGORY_PLAYBOOKS[input.category] ?? CATEGORY_PLAYBOOKS.Custom;
  const platform =
    input.aspectRatio === "16:9" ? PLATFORM_SPECS.feed : input.aspectRatio === "1:1" ? PLATFORM_SPECS.feed : PLATFORM_SPECS.reels;
  const langGuide = LANGUAGE_GUIDELINES[input.captionLanguage] ?? LANGUAGE_GUIDELINES.auto;

  return [
    "EDITING DOCTRINE (pre-installed studio knowledge — follow it strictly):",
    `Category playbook (${input.category}):`,
    `- Hook: ${playbook.hook}`,
    `- Pacing: ${playbook.pacing}; cuts: ${playbook.cut_pattern}`,
    `- Captions: ${playbook.caption_style}`,
    `- Audio: ${playbook.audio}`,
    `- Avoid: ${playbook.avoids}`,
    `Platform: ${platform.label} — captions ≤ ${platform.caption_chars_per_line} chars/line; ${platform.note}`,
    `Caption language: ${langGuide}`,
    input.presetLabel ? `Selected style pack: ${input.presetLabel} — keep the plan consistent with that look.` : "",
    "Retention rules:",
    ...RETENTION_RULES.map((r) => `- ${r}`),
  ]
    .filter(Boolean)
    .join("\n");
}
