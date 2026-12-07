import type { JobStatus } from "./api";

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "1 credit" / "3 credits" — never "credit(s)". */
export const countLabel = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const formatDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

export const formatDateShort = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

export const relativeTime = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatDateShort(iso);
};

export const formatDuration = (seconds: number | null | undefined) => {
  if (!seconds) return "—";
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
};

export const formatBytes = (bytes: number) => {
  if (!bytes) return "0 MB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const planDuration = (hours: number) => {
  if (hours % (24 * 30) === 0) return `${hours / (24 * 30)} month${hours === 24 * 30 ? "" : "s"}`;
  if (hours % 24 === 0) return `${hours / 24} day${hours === 24 ? "" : "s"}`;
  return `${hours} hours`;
};

export const statusLabel: Record<JobStatus, string> = {
  queued: "Queued",
  analyzing: "Analyzing source",
  planning: "AI planning",
  rendering: "Rendering with FFmpeg",
  completed: "Ready",
  failed: "Failed",
  awaiting_setup: "Processing setup required",
};

export const statusTone: Record<JobStatus, string> = {
  queued: "text-slate-300 bg-white/5 border-white/10",
  analyzing: "text-sky-300 bg-sky-500/10 border-sky-500/20",
  planning: "text-violet-300 bg-violet-500/10 border-violet-500/20",
  rendering: "text-amber-300 bg-amber-500/10 border-amber-500/20",
  completed: "text-emerald-300 bg-emerald-500/10 border-emerald-500/20",
  failed: "text-rose-300 bg-rose-500/10 border-rose-500/20",
  awaiting_setup: "text-orange-300 bg-orange-500/10 border-orange-500/20",
};

export const paymentTone: Record<string, string> = {
  pending: "text-amber-300 bg-amber-500/10 border-amber-500/20",
  approved: "text-emerald-300 bg-emerald-500/10 border-emerald-500/20",
  rejected: "text-rose-300 bg-rose-500/10 border-rose-500/20",
};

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

export const FONTS = [
  "Poppins",
  "Montserrat",
  "Roboto",
  "Bebas Neue",
  "Noto Sans Telugu",
  "Noto Sans Devanagari",
] as const;
export const INTENSITIES = ["Simple", "Modern", "Professional", "Cinematic"] as const;
export const ASPECTS = ["9:16", "16:9", "1:1"] as const;
export const POSITIONS = ["top", "middle", "bottom"] as const;
