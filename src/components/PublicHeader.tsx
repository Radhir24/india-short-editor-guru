import { Link } from "react-router-dom";
import { Brand } from "./AppShell";
import { LinkButton } from "./ui";

export function PublicHeader({ active }: { active?: "pricing" | "login" }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 md:px-6">
        <Brand />
        <nav className="ml-auto hidden items-center gap-6 text-sm text-slate-400 md:flex">
          <Link to="/#features" className="hover:text-white">Features</Link>
          <Link to="/#how" className="hover:text-white">How it works</Link>
          <Link to="/pricing" className={active === "pricing" ? "text-white" : "hover:text-white"}>
            Pricing
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-6">
          <LinkButton to="/login" variant="ghost" size="sm">Sign in</LinkButton>
          <LinkButton to="/signup" size="sm">Start free</LinkButton>
        </div>
      </div>
    </header>
  );
}
