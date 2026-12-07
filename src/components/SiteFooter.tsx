import { MessageCircle, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { WHATSAPP_DISPLAY, reportMessage, whatsappLink } from "../lib/support";

/**
 * Shown at the end of every page. Also the WhatsApp support entry point.
 */
export function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`border-t border-white/5 bg-ink-950/60 ${className}`}>
      <div className="mx-auto max-w-6xl px-4 py-8 md:px-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <p className="font-display text-sm font-semibold text-white">India Short Editor Guru</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Telugu-first AI short editor. Real captions from your audio, UPI plans approved by a human.
            </p>
          </div>

          <div className="flex flex-wrap items-start gap-x-8 gap-y-3 text-xs text-slate-400">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Studio</p>
              <Link to="/pricing" className="block hover:text-white">Pricing</Link>
              <Link to="/app" className="block hover:text-white">Creator studio</Link>
              <Link to="/login" className="block hover:text-white">Sign in</Link>
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Support</p>
              <a
                href={whatsappLink(reportMessage())}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 hover:text-white"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Chat on WhatsApp
              </a>
              <a
                href={whatsappLink(reportMessage())}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 hover:text-white"
              >
                <ShieldAlert className="h-3.5 w-3.5" /> Report a problem
              </a>
              <span className="block text-slate-500">{WHATSAPP_DISPLAY}</span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2 border-t border-white/5 pt-4 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>Made by RADHIR tech · 2026 · All rights reserved</span>
          <span>Payments by UPI · manual approval · no auto-charge</span>
        </div>
      </div>
    </footer>
  );
}
