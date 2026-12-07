import { Link } from "react-router-dom";
import { Brand } from "../components/AppShell";
import { LinkButton } from "../components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
      <Brand />
      <div>
        <p className="font-mono text-sm text-saffron-400">404</p>
        <h1 className="mt-2 text-2xl font-semibold">This page does not exist</h1>
        <p className="mt-2 max-w-sm text-sm text-slate-400">
          The link may be old, or the page may have moved. Your edits and payments are unaffected.
        </p>
      </div>
      <div className="flex gap-2">
        <LinkButton to="/">Home</LinkButton>
        <LinkButton to="/app" variant="secondary">Dashboard</LinkButton>
      </div>
      <Link to="/pricing" className="text-xs text-slate-500 hover:text-slate-300">View pricing</Link>
    </div>
  );
}
