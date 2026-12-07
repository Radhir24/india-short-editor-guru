import { Film, Lock, Sparkles, Wand2 } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Brand } from "../components/AppShell";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-white/5 bg-ink-900/50 p-10 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-grid-fade" />
        <Brand />
        <div className="relative">
          <h2 className="max-w-sm font-display text-3xl font-semibold leading-tight">
            Reels that look <span className="brand-text">edited by a pro.</span>
          </h2>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-400">
            AI plans the cut. FFmpeg renders it. You download and post. Plans start at ₹1 for a day of
            editing.
          </p>
          <ul className="mt-8 space-y-4 text-sm">
            {[
              { icon: Sparkles, text: "1 lifetime free edit — no card, no auto-charge" },
              { icon: Wand2, text: "OpenAI plans with Gemini fallback" },
              { icon: Film, text: "9:16, 16:9 and 1:1 MP4 outputs" },
              { icon: Lock, text: "Private media with expiring download links" },
            ].map((item) => (
              <li key={item.text} className="flex items-center gap-3 text-slate-300">
                <span className="rounded-lg bg-white/5 p-2 text-saffron-400">
                  <item.icon className="h-4 w-4" />
                </span>
                {item.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-slate-600">
          © {new Date().getFullYear()} India Short Editor Guru · UPI payments with manual approval
        </p>
      </div>

      <div className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mb-8 lg:hidden">
          <Brand />
        </div>
        <div className="mx-auto w-full max-w-md">
          <h1 className="text-2xl font-semibold md:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-2 text-sm text-slate-400">{subtitle}</p> : null}
          <div className="mt-7">{children}</div>
          {footer ? <div className="mt-6 text-sm text-slate-400">{footer}</div> : null}
          <p className="mt-10 text-center text-xs text-slate-600">
            <Link to="/" className="hover:text-slate-400">← Back to home</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
