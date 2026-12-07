import { Check, ExternalLink, Image as ImageIcon, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Field, LoadingPage, Modal, SectionTitle, Textarea } from "../../components/ui";
import { ApiError, api, type PaymentRequest } from "../../lib/api";
import { formatDate, inr, paymentTone } from "../../lib/format";

type Response = {
  payments: PaymentRequest[];
  counts: { pending: number; approved: number; rejected: number };
};

const tabs = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
] as const;

export default function AdminPayments() {
  const [tab, setTab] = useState<(typeof tabs)[number]["key"]>("pending");
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<PaymentRequest | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await api.get<Response>(`/api/admin/payments?status=${tab}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load payments");
    }
  }, [tab]);

  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const approve = async (payment: PaymentRequest) => {
    setBusyId(payment.id);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/api/admin/payments/${payment.id}/approve`);
      setNotice(`Approved ${payment.plan_name ?? payment.plan_code} for ${payment.user_email}. Plan is active from now.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Approval failed");
    } finally {
      setBusyId(null);
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    setError(null);
    try {
      await api.post(`/api/admin/payments/${rejecting.id}/reject`, { reason });
      setNotice(`Rejected UTR ${rejecting.utr}. The creator was notified with the reason.`);
      setRejecting(null);
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Rejection failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Payments"
        title="Approval queue"
        subtitle="Verify each UTR against the studio UPI statement before approving. Approval activates the plan from the approval time."
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${
              tab === t.key
                ? "border-saffron-500/50 bg-saffron-500/10 text-saffron-200"
                : "border-white/10 text-slate-400 hover:text-white"
            }`}
          >
            {t.label}
            {t.key === "pending" && data?.counts.pending ? (
              <span className="ml-1.5 rounded-full bg-chai-500/20 px-1.5 text-[10px] text-chai-400">
                {data.counts.pending}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {!data ? (
        <LoadingPage label="Loading payment requests" />
      ) : data.payments.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-400">
            No {tab === "all" ? "" : tab} payment requests. Creators can submit one after UPI details are saved
            in settings.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.payments.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-white">{p.user_email}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${paymentTone[p.status]}`}>
                      {p.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {p.user_name ? `${p.user_name} · ` : ""}submitted {formatDate(p.created_at)}
                  </p>
                  <div className="mt-3 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-4">
                    <p><span className="text-slate-500">Plan</span> <span className="text-slate-200">{p.plan_name}</span></p>
                    <p><span className="text-slate-500">Amount</span> <span className="font-medium text-slate-200">{inr(p.amount_inr)}</span></p>
                    <p><span className="text-slate-500">UTR</span> <span className="font-mono text-slate-200">{p.utr}</span></p>
                    <p><span className="text-slate-500">Reviewed</span> <span className="text-slate-300">{p.reviewed_at ? formatDate(p.reviewed_at) : "—"}</span></p>
                  </div>
                  {p.admin_note ? (
                    <p className="mt-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs text-slate-300">
                      Note: {p.admin_note}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col items-end gap-2">
                  {p.screenshot_url ? (
                    <a
                      href={p.screenshot_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:border-saffron-500/40"
                    >
                      <ImageIcon className="h-3.5 w-3.5" /> Screenshot <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-slate-600">No screenshot</span>
                  )}
                  {p.status === "pending" ? (
                    <div className="flex gap-2">
                      <Button size="sm" icon={Check} loading={busyId === p.id} onClick={() => void approve(p)}>
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        icon={X}
                        onClick={() => {
                          setRejecting(p);
                          setReason("");
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title="Reject payment request"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button
              variant="danger"
              size="sm"
              loading={busyId === rejecting?.id}
              disabled={reason.trim().length < 3}
              onClick={() => void reject()}
            >
              Reject request
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-400">
          The creator is notified in-app with your reason. UTR{" "}
          <span className="font-mono text-slate-200">{rejecting?.utr}</span> ·{" "}
          {rejecting ? inr(rejecting.amount_inr) : ""}.
        </p>
        <Field label="Reason (required)" hint="e.g. UTR not found in the studio statement">
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />
        </Field>
      </Modal>
    </div>
  );
}
