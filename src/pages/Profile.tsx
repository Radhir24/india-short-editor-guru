import { CheckCircle2, KeyRound, MailCheck, ShieldAlert, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LinkButton,
  SectionTitle,
} from "../components/ui";
import { ApiError, api, type Entitlement, type Subscription, type User } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate, formatDateShort } from "../lib/format";

type ProfileResponse = {
  user: User;
  stats: { jobs: number; outputs: number; payments: number };
  entitlement: Entitlement;
  purchases: Subscription[];
};

export default function Profile() {
  const { refresh, emailDeliveryConfigured } = useAuth();
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [verifyLink, setVerifyLink] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<ProfileResponse>("/api/profile")
      .then((r) => {
        setData(r);
        setName(r.user.full_name ?? "");
      })
      .catch((e) => setError(e?.message ?? "Could not load profile"));
  }, []);

  const saveName = async () => {
    setSavingName(true);
    setError(null);
    setNotice(null);
    try {
      await api.patch("/api/profile", { full_name: name.trim() });
      setNotice("Profile updated.");
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update profile");
    } finally {
      setSavingName(false);
    }
  };

  const changePassword = async () => {
    setSavingPassword(true);
    setError(null);
    setNotice(null);
    try {
      await api.post("/api/profile/password", {
        current_password: passwords.current,
        new_password: passwords.next,
      });
      setNotice("Password changed.");
      setPasswords({ current: "", next: "" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not change password");
    } finally {
      setSavingPassword(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      const res = await api.post<{ manual_link?: string | null }>("/api/auth/resend-verification");
      setVerifyLink(res.manual_link ?? null);
      setNotice(res.manual_link ? "Use the one-time link below to verify." : "Verification email sent.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not request a link");
    }
  };

  if (!data) {
    return error ? <Alert tone="danger">{error}</Alert> : <Card>Loading…</Card>;
  }

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Account"
        title="Profile & security"
        subtitle="Your account, verification state and purchase history."
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
            <UserRound className="h-4 w-4" /> Identity
          </h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Email</dt>
              <dd className="flex items-center gap-2 text-slate-200">
                {data.user.email}
                {data.user.email_verified ? (
                  <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> verified</Badge>
                ) : (
                  <Badge tone="warning">unverified</Badge>
                )}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Role</dt>
              <dd className="text-slate-200">{data.user.role === "admin" ? "Admin (verified)" : "Creator"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Member since</dt>
              <dd className="text-slate-200">{formatDate(data.user.created_at)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Edits · outputs · payments</dt>
              <dd className="text-slate-200">
                {data.stats.jobs} · {data.stats.outputs} · {data.stats.payments}
              </dd>
            </div>
          </dl>
          <div className="mt-4 space-y-3">
            <Field label="Display name">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </Field>
            <Button size="sm" onClick={() => void saveName()} loading={savingName}>
              Save name
            </Button>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <KeyRound className="h-4 w-4" /> Change password
            </h2>
            <div className="space-y-3">
              <Field label="Current password">
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={passwords.current}
                  onChange={(e) => setPasswords((p) => ({ ...p, current: e.target.value }))}
                />
              </Field>
              <Field label="New password" hint="At least 8 characters">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={passwords.next}
                  onChange={(e) => setPasswords((p) => ({ ...p, next: e.target.value }))}
                />
              </Field>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void changePassword()}
                loading={savingPassword}
                disabled={!passwords.current || passwords.next.length < 8}
              >
                Update password
              </Button>
            </div>
          </Card>

          <Card>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <MailCheck className="h-4 w-4" /> Email verification
            </h2>
            {data.user.email_verified ? (
              <p className="text-sm text-slate-300">
                Verified. Admin eligibility and recovery features are enabled.
              </p>
            ) : (
              <>
                <p className="text-sm text-slate-400">
                  Verify your email to activate admin eligibility (used by the allowlisted operator account).
                </p>
                <Button size="sm" className="mt-3" variant="secondary" onClick={() => void resend()}>
                  Send / show verification link
                </Button>
                {verifyLink ? (
                  <a
                    href={verifyLink}
                    className="mt-3 block break-all rounded-lg border border-white/10 bg-ink-850 p-2.5 font-mono text-[11px] text-saffron-300"
                  >
                    {verifyLink}
                  </a>
                ) : null}
                {!emailDeliveryConfigured ? (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Email delivery is not configured on this deployment, so the link is shown here instead.
                  </p>
                ) : null}
              </>
            )}
          </Card>
        </div>
      </div>

      <Card>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
          <ShieldAlert className="h-4 w-4" /> Entitlement
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
            <p className="text-xs text-slate-500">Current plan</p>
            <p className="mt-1 text-sm font-medium text-white">
              {data.entitlement.subscription?.plan.name ??
                (data.entitlement.free_credit_available ? "Free edit (unused)" : "None")}
            </p>
          </div>
          <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
            <p className="text-xs text-slate-500">Credits remaining</p>
            <p className="mt-1 text-sm font-medium text-white">
              {data.entitlement.subscription
                ? data.entitlement.subscription.plan.unlimited
                  ? "Unlimited"
                  : data.entitlement.remaining
                : data.entitlement.free_credit_available
                  ? 1
                  : 0}
            </p>
          </div>
          <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3">
            <p className="text-xs text-slate-500">Expires</p>
            <p className="mt-1 text-sm font-medium text-white">
              {data.entitlement.expires_at ? formatDateShort(data.entitlement.expires_at) : "—"}
            </p>
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <LinkButton to="/app/payments" size="sm" variant="secondary">Plans & payments</LinkButton>
          <Link to="/app" className="self-center text-xs text-saffron-400 hover:underline">Dashboard</Link>
        </div>
      </Card>

      {data.purchases.length ? (
        <Card>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Purchase history</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">Plan</th>
                  <th className="pb-2 font-medium">Start</th>
                  <th className="pb-2 font-medium">Expiry</th>
                  <th className="pb-2 font-medium">Credits</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.purchases.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3">{p.plan_name ?? p.plan_code}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-400">{formatDateShort(p.started_at)}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-400">{formatDateShort(p.expires_at)}</td>
                    <td className="py-2.5 pr-3 text-xs">
                      {p.credits_total === null ? "Unlimited" : `${p.credits_used}/${p.credits_total}`}
                    </td>
                    <td className="py-2.5">
                      <Badge tone={p.status === "active" ? "success" : "neutral"}>{p.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
