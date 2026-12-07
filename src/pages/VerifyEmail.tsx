import { CheckCircle2, MailCheck, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, LinkButton } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AuthLayout } from "./AuthLayout";

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const { user, refresh, verificationPending, emailDeliveryConfigured, intendedAdminEmail } = useAuth();
  const [state, setState] = useState<"idle" | "working" | "done" | "error">(
    token ? "working" : "idle",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [manualLink, setManualLink] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .post<{ ok: boolean; promoted: boolean }>("/api/auth/verify", { token })
      .then(async (res) => {
        if (cancelled) return;
        setState("done");
        setMessage(
          res.promoted
            ? "Email verified. This account matches the allowlisted operator identity and now has admin access."
            : "Email verified. Your account is now fully activated.",
        );
        await refresh();
      })
      .catch((err) => {
        if (cancelled) return;
        setState("error");
        setMessage(err instanceof ApiError ? err.message : "Verification failed");
      });
    return () => {
      cancelled = true;
    };
  }, [token, refresh]);

  const resend = useCallback(async () => {
    setState("working");
    setMessage(null);
    try {
      const res = await api.post<{ manual_link?: string | null; already_verified?: boolean }>(
        "/api/auth/resend-verification",
      );
      if (res.already_verified) {
        setState("done");
        setMessage("Your email is already verified.");
        await refresh();
        return;
      }
      setManualLink(res.manual_link ?? null);
      setState(res.manual_link ? "idle" : "done");
      setMessage(
        res.manual_link
          ? "Email delivery is not configured on this deployment, so use the one-time link below to verify."
          : "A verification email has been sent.",
      );
    } catch (err) {
      setState("error");
      setMessage(err instanceof ApiError ? err.message : "Could not create a verification link");
    }
  }, [refresh]);

  const body = (
    <div className="space-y-4">
      {state === "working" ? (
        <Alert tone="info">Verifying your email…</Alert>
      ) : null}
      {state === "done" ? (
        <Alert tone="success" title="Verified">
          {message}
          <div className="mt-3">
            <LinkButton to="/app" size="sm">Go to dashboard</LinkButton>
          </div>
        </Alert>
      ) : null}
      {state === "error" && message ? <Alert tone="danger">{message}</Alert> : null}
      {state === "idle" && message ? <Alert tone="warning">{message}</Alert> : null}

      {manualLink ? (
        <Card className="p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400">One-time verification link</p>
          <a
            href={manualLink}
            className="mt-2 block break-all rounded-lg border border-white/10 bg-ink-850 p-3 font-mono text-xs text-saffron-300 hover:border-saffron-500/40"
          >
            {manualLink}
          </a>
          <p className="mt-2 text-xs text-slate-500">
            This link expires in 24 hours and only works once. Open it in this browser to finish verification.
            Configure SMTP_URL on the server to send verification emails automatically.
          </p>
        </Card>
      ) : null}

      {user && verificationPending ? (
        <Button variant="secondary" onClick={() => void resend()} loading={state === "working"}>
          <MailCheck className="mr-1.5 h-4 w-4" /> Send / refresh verification link
        </Button>
      ) : null}

      {user && !verificationPending ? (
        <Alert tone="success" title="Your email is verified">
          Admin eligibility and account recovery require a verified email.
        </Alert>
      ) : null}

      {!user ? (
        <Alert tone="info">
          Open the verification link from your email, or{" "}
          <Link to="/login" className="link">sign in</Link> to request a new one.
        </Alert>
      ) : null}

      {intendedAdminEmail ? (
        <div className="rounded-xl border border-saffron-500/20 bg-saffron-500/[0.05] p-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-saffron-300">
            <ShieldCheck className="h-4 w-4" /> Operator account detected
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            <span className="font-medium">{intendedAdminEmail}</span> is the allowlisted admin identity. Admin
            access is granted only after this email is verified — there are no default passwords. After
            verification, sign in again to see the Admin dashboard link.
          </p>
        </div>
      ) : null}

      {!user ? null : emailDeliveryConfigured ? null : (
        <p className="text-xs text-slate-500">
          Email delivery is not configured on this deployment (SMTP_URL unset). Verification links are shown
          here for the signed-in account owner only.
        </p>
      )}
    </div>
  );

  if (user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-2xl font-semibold">Verify your email</h1>
        <p className="mt-2 text-sm text-slate-400">
          Verification is required before an account can hold admin access. It also protects password
          recovery.
        </p>
        <div className="mt-6">{body}</div>
        <div className="mt-6 flex items-center gap-3 text-sm text-slate-500">
          <CheckCircle2 className="h-4 w-4" />
          <Link to="/app" className="link">Back to dashboard</Link>
        </div>
      </div>
    );
  }

  return (
    <AuthLayout title="Verify your email" subtitle="Finish activating your account.">
      {body}
    </AuthLayout>
  );
}
