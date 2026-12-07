import { Check, Clock, Info, Sparkles, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { PublicHeader } from "../components/PublicHeader";
import { Alert, Badge, LinkButton, LoadingPage } from "../components/ui";
import { api, type Plan } from "../lib/api";
import { useAuth } from "../lib/auth";
import { planDuration } from "../lib/format";

type PublicSettings = {
  upi: { upi_id: string; payee_name: string; note: string; has_qr: boolean };
  max_variations_per_job: number;
  max_video_duration_seconds: number;
  max_video_size_mb: number;
};

export default function Pricing() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  useEffect(() => {
    Promise.all([
      api.get<{ plans: Plan[] }>("/api/plans"),
      api.get<PublicSettings>("/api/public/settings"),
    ])
      .then(([p, s]) => {
        setPlans(p.plans);
        setSettings(s);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const quotaLabel = (plan: Plan) =>
    plan.unlimited
      ? "Unlimited jobs (fair use)"
      : `${plan.quota_total} video${plan.quota_total === 1 ? "" : "s"} total`;

  return (
    <div className="min-h-screen">
      <PublicHeader active="pricing" />
      <main className="mx-auto max-w-6xl px-4 py-12 md:px-6 md:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <Badge tone="info" className="mb-4">
            <Sparkles className="h-3 w-3" /> 1 lifetime free edit on every new account
          </Badge>
          <h1 className="text-3xl font-semibold md:text-4xl">Simple UPI plans for Indian creators</h1>
          <p className="mt-3 text-slate-400">
            One credit per submitted editing job (one source video) by default. Pay by UPI, submit the
            12-digit UTR, and an admin approves it manually — no subscriptions auto-renew and no card is stored.
          </p>
        </div>

        {loading ? (
          <LoadingPage label="Loading plans" />
        ) : (
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => (
              <div
                key={plan.code}
                className={`relative flex flex-col rounded-2xl border p-5 ${
                  plan.code === "monthly"
                    ? "border-saffron-500/40 bg-saffron-500/[0.05] shadow-glow"
                    : "border-white/10 bg-ink-900/70"
                }`}
              >
                {plan.code === "monthly" ? (
                  <span className="absolute -top-2.5 left-5 rounded-full bg-brand-sweep px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-950">
                    Most popular
                  </span>
                ) : null}
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{plan.name}</p>
                <p className="mt-2 font-display text-4xl font-semibold">
                  ₹{plan.price_inr}
                  <span className="ml-1 text-xs font-normal text-slate-500">total</span>
                </p>
                <p className="mt-1 text-xs text-slate-500">{plan.tagline}</p>
                <ul className="mt-4 space-y-2 text-sm text-slate-300">
                  <li className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    {quotaLabel(plan)}
                  </li>
                  <li className="flex gap-2">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    Active for {planDuration(plan.duration_hours)}
                  </li>
                  {plan.daily_limit ? (
                    <li className="flex gap-2">
                      <Zap className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      {plan.daily_limit}/day, resets midnight IST
                    </li>
                  ) : null}
                  <li className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    {plan.unlimited ? "Priority queue" : "Same FFmpeg pipeline"}
                  </li>
                </ul>
                <p className="mt-3 flex-1 text-xs leading-relaxed text-slate-500">{plan.description}</p>
                <LinkButton
                  to={user ? `/app/payments?plan=${plan.code}` : `/signup?plan=${plan.code}`}
                  variant={plan.code === "monthly" ? "primary" : "secondary"}
                  className="mt-5 w-full"
                  size="md"
                >
                  {user ? "Choose plan" : "Start & choose plan"}
                </LinkButton>
              </div>
            ))}
          </div>
        )}

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <Alert tone="info" title="How payment approval works">
            Choose a plan, pay the exact amount to the studio UPI ID, then submit your payment request with the
            12-digit UTR/reference and an optional screenshot. Paid quota activates only after an admin
            approves it — you&apos;ll get an in-app notification either way.
          </Alert>
          <Alert tone={settings?.upi.has_qr ? "success" : "warning"} title="UPI details">
            {settings?.upi.has_qr ? (
              <>The admin has uploaded the studio QR and UPI ID. You&apos;ll see them on the payment page.</>
            ) : (
              <>
                Payment collection is being set up: the studio has not published a UPI QR yet. You can still
                create an account and use your free edit; paid plans unlock once the admin configures UPI.
              </>
            )}
          </Alert>
        </div>

        <section className="mt-12">
          <h2 className="text-xl font-semibold">What counts as a video</h2>
          <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Item</th>
                  <th className="px-4 py-3 font-medium">Rule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-300">
                {[
                  ["One credit", "One submitted source-video editing job"],
                  ["Output variations", "Extra versions count per the admin policy (default: 1 credit per source job)"],
                  ["Daily quota", "Resets at midnight Asia/Kolkata"],
                  ["Weekly / monthly", "Total credits inside the plan validity window"],
                  ["Expiry", "Jobs cannot be submitted after the plan expires"],
                  ["Limits", "Source up to 3 minutes / 200MB; MP4, MOV or WebM"],
                  ["Unlimited plan", "Fair-use daily cap to protect render infrastructure"],
                ].map(([a, b]) => (
                  <tr key={a}>
                    <td className="px-4 py-3 font-medium text-white">{a}</td>
                    <td className="px-4 py-3">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs text-slate-500">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Max {settings?.max_variations_per_job ?? 4} output versions per job, source limit{" "}
            {settings?.max_video_duration_seconds ?? 180}s / {settings?.max_video_size_mb ?? 200}MB.
          </p>
        </section>
      </main>
    </div>
  );
}
