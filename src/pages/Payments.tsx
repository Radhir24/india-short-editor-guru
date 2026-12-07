import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ImageUp,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LinkButton,
  LoadingPage,
  SectionTitle,
  Select,
  Textarea,
} from "../components/ui";
import { ApiError, api, uploadWithProgress, type PaymentRequest, type Plan, type Subscription } from "../lib/api";
import { UPI_ID, UPI_PAYEE, reportMessage, whatsappLink } from "../lib/support";
import { formatDate, formatDateShort, inr, paymentTone, planDuration } from "../lib/format";

type PaymentsResponse = {
  payments: PaymentRequest[];
  purchases: Subscription[];
  upi: { upi_id: string; payee_name: string; note: string; has_qr: boolean; qr_url: string | null };
};

export default function Payments() {
  const [params, setParams] = useSearchParams();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [data, setData] = useState<PaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [planCode, setPlanCode] = useState(params.get("plan") ?? "");
  const [utr, setUtr] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => {
    Promise.all([
      api.get<PaymentsResponse>("/api/payments"),
      api.get<{ plans: Plan[] }>("/api/plans"),
    ])
      .then(([payments, planRes]) => {
        setData(payments);
        setPlans(planRes.plans);
        if (!planCode && planRes.plans.length) setPlanCode(planRes.plans[1]?.code ?? planRes.plans[0].code);
      })
      .catch((e) => setError(e?.message ?? "Could not load payments"))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const selected = useMemo(() => plans.find((p) => p.code === planCode), [plans, planCode]);
  const pending = data?.payments.find((p) => p.status === "pending") ?? null;
  const upiReady = Boolean(data?.upi.upi_id);
  const utrValid = /^\d{12}$/.test(utr);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!selected) return setError("Choose a plan");
    if (!utrValid) return setError("UTR / reference must be exactly 12 digits");
    if (!upiReady) return setError("UPI details are not configured by the admin yet");
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("plan_code", selected.code);
      form.append("utr", utr);
      form.append("amount_inr", String(selected.price_inr));
      if (screenshot) form.append("screenshot", screenshot);
      await uploadWithProgress("/api/payments", form, setProgress);
      setSuccess("Payment submitted — waiting for admin approval.");
      setUtr("");
      setScreenshot(null);
      setProgress(0);
      setParams((p) => {
        p.delete("plan");
        p.delete("new");
        return p;
      });
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit payment request");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingPage label="Loading plans and payments" />;

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Billing"
        title="Plans & payments"
        subtitle="Pay by UPI, submit the exact 12-digit UTR, and wait for manual approval. Nothing auto-renews."
      />

      {pending ? (
        <Alert tone="info" title="Payment submitted — waiting for admin approval">
          {pending.plan_name ?? pending.plan_code} · {inr(pending.amount_inr)} · UTR {pending.utr} ·{" "}
          {formatDate(pending.created_at)}. Paid quota activates only after approval.
        </Alert>
      ) : null}

      {success ? <Alert tone="success" title="Request received">{success}</Alert> : null}

      {!upiReady ? (
        <Alert tone="warning" title="UPI collection is not configured yet">
          The studio admin has not added the payment QR / UPI ID. You cannot submit a payment request until
          they do — this page never invents payment details. Your free edit is unaffected.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card>
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-400">1 · Choose a plan</h2>
          <p className="mb-3 text-xs text-slate-500">Plan prices and quotas are server-controlled.</p>
          <div className="space-y-2">
            {plans.map((plan) => (
              <button
                key={plan.code}
                type="button"
                onClick={() => setPlanCode(plan.code)}
                className={`w-full rounded-xl border p-3 text-left transition ${
                  planCode === plan.code
                    ? "border-saffron-500/60 bg-saffron-500/[0.07]"
                    : "border-white/10 hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">{plan.name}</p>
                    <p className="text-xs text-slate-500">
                      {plan.unlimited ? "Unlimited (fair use)" : `${plan.quota_total} videos`} ·{" "}
                      {planDuration(plan.duration_hours)}
                      {plan.daily_limit ? ` · ${plan.daily_limit}/day` : ""}
                    </p>
                  </div>
                  <span className="font-display text-lg font-semibold">{inr(plan.price_inr)}</span>
                </div>
              </button>
            ))}
          </div>

          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-slate-400">
            2 · Pay on UPI
          </h2>
          <div className="rounded-xl border border-white/10 bg-ink-850 p-4">
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
              <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
                {data?.upi.qr_url ? (
                  <img src={data.upi.qr_url} alt="Studio UPI QR code" className="h-full w-full object-contain" />
                ) : (
                  <div className="flex flex-col items-center gap-1 p-2 text-center text-[10px] text-slate-500">
                    <QrCode className="h-7 w-7" />
                    Reserved for the
                    <br /> studio UPI QR
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 text-sm">
                {upiReady ? (
                  <>
                    <p className="text-xs uppercase tracking-wide text-slate-500">UPI ID</p>
                    <div className="mt-1 flex items-center gap-2">
                      <code className="truncate rounded bg-white/5 px-2 py-1 font-mono text-xs text-saffron-200">
                        {data?.upi.upi_id}
                      </code>
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                        onClick={() => {
                          navigator.clipboard?.writeText(data!.upi.upi_id);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        }}
                        aria-label="Copy UPI ID"
                      >
                        {copied ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                      </button>
                    </div>
                    {data?.upi.payee_name ? (
                      <p className="mt-2 text-xs text-slate-400">Payee: {data.upi.payee_name}</p>
                    ) : null}
                    {data?.upi.note ? (
                      <p className="mt-1 text-xs text-slate-500">{data.upi.note}</p>
                    ) : null}
                    <p className="mt-2 text-xs text-slate-500">
                      Send exactly{" "}
                      <span className="font-semibold text-white">
                        {selected ? inr(selected.price_inr) : "the plan amount"}
                      </span>{" "}
                      and keep the UPI reference number.
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-500">
                    No UPI ID has been published yet. The admin adds it in Admin → Settings, including a QR
                    upload. Until then this page shows the reserved placeholder only. You can still pay{" "}
                    <a
                      href={whatsappLink(reportMessage("I need the UPI QR to pay for a plan."))}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-300 underline"
                    >
                      {UPI_ID} ({UPI_PAYEE})
                    </a>{" "}
                    or ask on WhatsApp.
                  </p>
                )}
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-400">
            3 · Submit payment request
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            A human admin verifies the UTR against the studio account before activating your plan.
          </p>
          <form onSubmit={submit} className="space-y-4">
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="Plan">
              <Select value={planCode} onChange={(e) => setPlanCode(e.target.value)}>
                {plans.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name} — {inr(p.price_inr)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Amount (₹)" hint="Must match the plan price exactly">
              <Input value={selected ? String(selected.price_inr) : ""} readOnly className="font-mono" />
            </Field>
            <Field
              label="UTR / UPI reference (12 digits)"
              hint="The 12-digit reference shown in your UPI app. Cannot be reused."
              error={utr && !utrValid ? "Enter exactly 12 digits" : undefined}
            >
              <Input
                inputMode="numeric"
                maxLength={12}
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/\D/g, "").slice(0, 12))}
                placeholder="e.g. 123456789012"
                className="font-mono tracking-widest"
              />
            </Field>
            <Field label="Payment screenshot (optional)">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" size="sm" icon={ImageUp} onClick={() => fileRef.current?.click()}>
                  {screenshot ? "Change image" : "Attach screenshot"}
                </Button>
                {screenshot ? <span className="text-xs text-slate-400">{screenshot.name}</span> : null}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
                />
              </div>
            </Field>
            {submitting ? (
              <p className="text-xs text-slate-400">Submitting… {progress}%</p>
            ) : null}
            <Button type="submit" className="w-full" loading={submitting} disabled={!upiReady || !utrValid} icon={Wallet}>
              Submit for approval
            </Button>
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              UTRs are unique per submission. Duplicate or invalid references are rejected by the server.
            </p>
            <a
              href={whatsappLink(
                reportMessage(
                  `Payment help\nPlan: ${selected?.name ?? planCode}\nAmount: ₹${selected?.price_inr ?? ""}\nUTR: ${utr || "not submitted yet"}`,
                ),
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/15"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Send payment screenshot on WhatsApp
            </a>
          </form>
        </Card>
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Payment history</h2>
          <Badge tone="neutral">{data?.payments.length ?? 0} requests</Badge>
        </div>
        {!data?.payments.length ? (
          <p className="text-sm text-slate-400">No payment requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-medium">Plan</th>
                  <th className="pb-2 font-medium">Amount</th>
                  <th className="pb-2 font-medium">UTR</th>
                  <th className="pb-2 font-medium">Submitted</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.payments.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className="py-3 pr-3 text-slate-200">{p.plan_name ?? p.plan_code}</td>
                    <td className="py-3 pr-3">{inr(p.amount_inr)}</td>
                    <td className="py-3 pr-3 font-mono text-xs">{p.utr}</td>
                    <td className="py-3 pr-3 text-xs text-slate-400">{formatDateShort(p.created_at)}</td>
                    <td className="py-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${paymentTone[p.status]}`}>
                        {p.status === "pending" ? "Awaiting approval" : p.status}
                      </span>
                      {p.status === "rejected" && p.admin_note ? (
                        <p className="mt-1 max-w-[220px] text-[11px] text-rose-300">{p.admin_note}</p>
                      ) : null}
                      {p.status === "pending" ? (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                          <Clock className="h-3 w-3" /> Payment submitted — waiting for admin approval
                        </p>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Purchases & subscriptions</h2>
        {!data?.purchases.length ? (
          <p className="text-sm text-slate-400">
            No subscriptions yet. Your free edit is one-time and does not appear as a purchase.
          </p>
        ) : (
          <div className="space-y-2">
            {data.purchases.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/5 bg-white/[0.02] p-3">
                <div>
                  <p className="text-sm font-medium text-white">{s.plan_name ?? s.plan_code}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateShort(s.started_at)} → {formatDateShort(s.expires_at)} ·{" "}
                    {s.credits_total === null ? "Unlimited" : `${s.credits_total} credits`} · used {s.credits_used}
                    {s.utr ? ` · UTR ${s.utr}` : ""}
                  </p>
                </div>
                <Badge tone={s.status === "active" ? "success" : "neutral"}>{s.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <CreditCard className="h-4 w-4" />
        No payment gateway is connected. Approvals are manual, recorded in the admin audit log, and notify you
        in-app.
        <LinkButton to="/app" variant="ghost" size="sm">Back to dashboard</LinkButton>
      </div>
    </div>
  );
}
