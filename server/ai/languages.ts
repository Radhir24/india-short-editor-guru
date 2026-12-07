/** Caption language catalogue + Telugu script helpers. */

export type CaptionLanguage = {
  code: string;
  label: string;
  native: string;
  whisper: string | null;
  group: "Featured" | "India" | "World";
};

export const CAPTION_LANGUAGES: CaptionLanguage[] = [
  { code: "auto", label: "Auto detect", native: "Source language", whisper: null, group: "Featured" },
  { code: "te", label: "Telugu", native: "తెలుగు", whisper: "te", group: "Featured" },
  { code: "te-Latn", label: "Teluguish", native: "Telugu in English letters", whisper: "te", group: "Featured" },
  { code: "en", label: "English", native: "English", whisper: "en", group: "Featured" },
  { code: "hi", label: "Hindi", native: "हिन्दी", whisper: "hi", group: "India" },
  { code: "hi-Latn", label: "Hinglish", native: "Hindi in English letters", whisper: "hi", group: "India" },
  { code: "ta", label: "Tamil", native: "தமிழ்", whisper: "ta", group: "India" },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ", whisper: "kn", group: "India" },
  { code: "ml", label: "Malayalam", native: "മലയാളം", whisper: "ml", group: "India" },
  { code: "mr", label: "Marathi", native: "मराठी", whisper: "mr", group: "India" },
  { code: "bn", label: "Bengali", native: "বাংলা", whisper: "bn", group: "India" },
  { code: "gu", label: "Gujarati", native: "ગુજરાતી", whisper: "gu", group: "India" },
  { code: "pa", label: "Punjabi", native: "ਪੰਜਾਬੀ", whisper: "pa", group: "India" },
  { code: "or", label: "Odia", native: "ଓଡ଼ିଆ", whisper: "or", group: "India" },
  { code: "as", label: "Assamese", native: "অসমীয়া", whisper: "as", group: "India" },
  { code: "ur", label: "Urdu", native: "اردو", whisper: "ur", group: "India" },
  { code: "ne", label: "Nepali", native: "नेपाली", whisper: "ne", group: "India" },
  { code: "si", label: "Sinhala", native: "සිංහල", whisper: "si", group: "India" },
  { code: "sd", label: "Sindhi", native: "سنڌي", whisper: "sd", group: "India" },
  { code: "ar", label: "Arabic", native: "العربية", whisper: "ar", group: "World" },
  { code: "es", label: "Spanish", native: "Español", whisper: "es", group: "World" },
  { code: "fr", label: "French", native: "Français", whisper: "fr", group: "World" },
  { code: "de", label: "German", native: "Deutsch", whisper: "de", group: "World" },
  { code: "pt", label: "Portuguese", native: "Português", whisper: "pt", group: "World" },
  { code: "it", label: "Italian", native: "Italiano", whisper: "it", group: "World" },
  { code: "ru", label: "Russian", native: "Русский", whisper: "ru", group: "World" },
  { code: "tr", label: "Turkish", native: "Türkçe", whisper: "tr", group: "World" },
  { code: "id", label: "Indonesian", native: "Bahasa Indonesia", whisper: "id", group: "World" },
  { code: "ms", label: "Malay", native: "Bahasa Melayu", whisper: "ms", group: "World" },
  { code: "th", label: "Thai", native: "ไทย", whisper: "th", group: "World" },
  { code: "vi", label: "Vietnamese", native: "Tiếng Việt", whisper: "vi", group: "World" },
  { code: "ja", label: "Japanese", native: "日本語", whisper: "ja", group: "World" },
  { code: "ko", label: "Korean", native: "한국어", whisper: "ko", group: "World" },
  { code: "zh", label: "Chinese", native: "中文", whisper: "zh", group: "World" },
  { code: "nl", label: "Dutch", native: "Nederlands", whisper: "nl", group: "World" },
  { code: "pl", label: "Polish", native: "Polski", whisper: "pl", group: "World" },
  { code: "uk", label: "Ukrainian", native: "Українська", whisper: "uk", group: "World" },
  { code: "fil", label: "Filipino", native: "Filipino", whisper: "tl", group: "World" },
  { code: "sw", label: "Swahili", native: "Kiswahili", whisper: "sw", group: "World" },
  { code: "he", label: "Hebrew", native: "עברית", whisper: "he", group: "World" },
  { code: "fa", label: "Persian", native: "فارسی", whisper: "fa", group: "World" },
];

export const LANGUAGE_CODES = new Set(CAPTION_LANGUAGES.map((l) => l.code));

export function languageByCode(code: string) {
  return CAPTION_LANGUAGES.find((l) => l.code === code) ?? CAPTION_LANGUAGES[0];
}

export function isTeluguScript(text: string) {
  return /[\u0C00-\u0C7F]/.test(text);
}

/** Scripts we can render with the bundled fonts. */
export function scriptOf(text: string) {
  if (isTeluguScript(text)) return "telugu";
  if (/[\u0900-\u097F]/.test(text)) return "devanagari";
  if (/[\u0980-\u09FF]/.test(text)) return "bengali";
  if (/[\u0B80-\u0BFF]/.test(text)) return "tamil";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kannada";
  if (/[\u0D00-\u0D7F]/.test(text)) return "malayalam";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gujarati";
  if (/[\u0A00-\u0A7F]/.test(text)) return "gurmukhi";
  if (/[\u0600-\u06FF]/.test(text)) return "arabic";
  if (/[\u0590-\u05FF]/.test(text)) return "hebrew";
  if (/[\u3040-\u30FF]/.test(text)) return "japanese";
  if (/[\u4E00-\u9FFF]/.test(text)) return "han";
  if (/[\uAC00-\uD7AF]/.test(text)) return "hangul";
  if (/[\u0B00-\u0B7F]/.test(text)) return "odia";
  return "latin";
}

/** Font that actually has glyphs for the caption script (bundled with the app). */
export function fontForScript(script: string, preferred: string) {
  if (script === "telugu") return "Noto Sans Telugu";
  if (script === "devanagari") return "Noto Sans Devanagari";
  return preferred;
}

const TELUGU_VOWELS: Record<string, string> = {
  "అ": "a", "ఆ": "aa", "ఇ": "i", "ఈ": "ee", "ఉ": "u", "ఊ": "oo", "ఋ": "ru",
  "ఎ": "e", "ఏ": "ae", "ఐ": "ai", "ఒ": "o", "ఓ": "o", "ఔ": "au",
};

const TELUGU_CONSONANTS: Record<string, string> = {
  "క": "k", "ఖ": "kh", "గ": "g", "ఘ": "gh", "ఙ": "ng",
  "చ": "ch", "ఛ": "chh", "జ": "j", "ఝ": "jh", "ఞ": "ny",
  "ట": "t", "ఠ": "th", "డ": "d", "ఢ": "dh", "ణ": "n",
  "త": "t", "థ": "th", "ద": "d", "ధ": "dh", "న": "n",
  "ప": "p", "ఫ": "ph", "బ": "b", "భ": "bh", "మ": "m",
  "య": "y", "ర": "r", "ల": "l", "వ": "v", "శ": "sh", "ష": "sh",
  "స": "s", "హ": "h", "ళ": "l", "ఱ": "r", "ఴ": "zh",
};

const TELUGU_MATRAS: Record<string, string> = {
  "ా": "aa", "ి": "i", "ీ": "ee", "ు": "u", "ూ": "oo", "ృ": "ru",
  "ె": "e", "ే": "ae", "ై": "ai", "ొ": "o", "ో": "o", "ౌ": "au",
};

const TELUGU_OTHER: Record<string, string> = {
  "ం": "m", "ః": "h", "ఁ": "n", "౦": "0", "౧": "1", "౨": "2", "౩": "3", "౪": "4",
  "౫": "5", "౬": "6", "౭": "7", "౮": "8", "౯": "9",
};

/**
 * Phonetic Telugu → Latin ("Teluguish"). Good enough for casual captioning:
 * కెమెరా → kemeraa, ఏంటి → enti, చాలా → chaalaa.
 */
export function transliterateTelugu(input: string): string {
  const chars = Array.from(input);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === "\u0C4D") {
      // virama: drop the inherent vowel of the previous consonant
      out = out.replace(/a$/, "");
      continue;
    }
    if (TELUGU_CONSONANTS[ch]) {
      const next = chars[i + 1];
      out += TELUGU_CONSONANTS[ch];
      if (next && TELUGU_MATRAS[next]) {
        out += TELUGU_MATRAS[next];
        i++;
      } else if (next === "\u0C4D") {
        i++; // virama consumed, no vowel
      } else {
        out += "a";
      }
      continue;
    }
    if (TELUGU_VOWELS[ch]) {
      out += TELUGU_VOWELS[ch];
      continue;
    }
    if (TELUGU_MATRAS[ch]) {
      out += TELUGU_MATRAS[ch];
      continue;
    }
    if (TELUGU_OTHER[ch]) {
      out += TELUGU_OTHER[ch];
      continue;
    }
    out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Target language used for translation prompts. */
export function translationTargetLabel(code: string) {
  if (code === "te-Latn") return "Telugu written phonetically in English letters (Teluguish)";
  if (code === "hi-Latn") return "Hindi written in English letters (Hinglish)";
  const lang = languageByCode(code);
  return `${lang.label} (${lang.native})`;
}
