import {
  CheckCircle2,
  ImagePlus,
  KeyRound,
  QrCode,
  Save,
  ServerCog,
  ShieldCheck,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LoadingPage,
  SectionTitle,
  Select,
  Textarea,
  Toggle,
} from "../../components/ui";
import { ApiError, api, uploadWithProgress, type Plan } from "../../lib/api";
import { formatDate, inr } from "../../lib/format";

type SettingsPayload = {
  settings: {
    intended_admin_email: string;
    upi: { upi_id: string; payee_name: string; note: string; qr_path: string | null; updated_at: string | null };
    credits_per_source_job: number;
    max_variations_per_job: number;
    fair_use_daily_limit: number;
    ai_plan_required: boolean;
    worker_paused: boolean;
  };
  plans: Plan[];
  providers: Record<
    string,
    { name: string; role: string; configured: boolean; model: string; env_var: string }
  >;
  ffmpeg: { available: boolean; version: string | null; error: string | null; binary: string };
  limits: { max_video_duration_seconds: number; max_video_size_mb: number; render_concurrency: number };
  secrets_notice: string;
};

type ProviderStatus = {
  provider: string;
  name: string;
  role: string;
  configured: boolean;
  model: string;
  status: "ok" | "error" | "not_configured" | "unchecked";
  checked_at: string | null;
  latency_ms: number | null;
  error: string | null;
  env_var: string;
};

type PlanEdit = {
  code: string;
  name: string;
  price_inr: number;
  duration_hours: number;
  quota_total: number | null;
  daily_limit: number | null;
  unlimited: boolean;
  is_active: boolean;
};

export default function AdminSettings() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [form, setForm] = useState({
    intended_admin_email: "",
    upi_id: "",
    payee_name: "",
    note: "",
    credits_per_source_job: 1,
    max_variations_per_job: 4,
    fair_use_daily_limit: 12,
    ai_plan_required: true,
    worker_paused: false,
  });
  const [plans, setPlans] = useState<PlanEdit[]>([]);
  const [qrPreview, setQrPreview] = useState<string | null>(null);
  const qrRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    try {
      const [s, p] = await Promise.all([
        api.get<SettingsPayload>("/api/admin/settings"),
        api.get<{ providers: ProviderStatus[] }>("/api/admin/providers").catch(() => null),
      ]);
      setData(s);
      setProviders(p?.providers ?? null);
      setForm({
        intended_admin_email: s.settings.intended_admin_email,
        upi_id: s.settings.upi.upi_id,
        payee_name: s.settings.upi.payee_name,
        note: s.settings.upi.note,
        credits_per_source_job: s.settings.credits_per_source_job,
        max_variations_per_job: s.settings.max_variations_per_job,
        fair_use_daily_limit: s.settings.fair_use_daily_limit,
        ai_plan_required: s.settings.ai_plan_required,
        worker_paused: s.settings.worker_paused,
      });
      setPlans(
        s.plans.map((pl) => ({
          code: pl.code,
          name: pl.name,
          price_inr: pl.price_inr,
          duration_hours: pl.duration_hours,
          quota_total: pl.quota_total,
          daily_limit: pl.daily_limit,
          unlimited: Boolean(pl.unlimited),
          is_active: Boolean(pl.is_active),
        })),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load settings");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveGeneral = async () => {
    setSaving("general");
    setError(null);
    setNotice(null);
    try {
      await api.put("/api/admin/settings", form);
      setNotice("Settings saved.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save settings");
    } finally {
      setSaving(null);
    }
  };

  const uploadQr = async (file: File) => {
    setSaving("qr");
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("qr", file);
      await uploadWithProgress("/api/admin/settings/qr", fd, () => undefined);
      setNotice("UPI QR uploaded and published on the payment page.");
      setQrPreview(URL.createObjectURL(file));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "QR upload failed");
    } finally {
      setSaving(null);
    }
  };

  const deleteQr = async () => {
    setSaving("qr");
    try {
      await api.del("/api/admin/settings/qr");
      setQrPreview(null);
      setNotice("UPI QR removed.");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not remove QR");
    } finally {
      setSaving(null);
    }
  };

  const savePlan = async (plan: PlanEdit) => {
    setSaving(plan.code);
    setError(null);
    setNotice(null);
    try {
      await api.put(`/api/admin/plans/${plan.code}`, {
        name: plan.name,
        price_inr: Number(plan.price_inr),
        duration_hours: Number(plan.duration_hours),
        quota_total: plan.unlimited ? null : Number(plan.quota_total ?? 0),
        daily_limit: plan.daily_limit === null ? null : Number(plan.daily_limit),
        unlimited: plan.unlimited,
        is_active: plan.is_active,
      });
      setNotice(`${plan.name} updated.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update plan");
    } finally {
      setSaving(null);
    }
  };

  const probe = async () => {
    setSaving("probe");
    try {
      const res = await api.get<{ providers: ProviderStatus[] }>("/api/admin/providers?probe=1");
      setProviders(res.providers);
      setNotice("Provider probe finished. No key values are ever returned.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Probe failed");
    } finally {
      setSaving(null);
    }
  };

  if (!data) return error ? <Alert tone="danger">{error}</Alert> : <LoadingPage label="Loading admin settings" />;

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Settings"
        title="Studio configuration"
        subtitle="Payment details, plan pricing, entitlement policy and provider status. Keys stay in server environment variables."
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
            <Wallet className="h-4 w-4" /> UPI collection
          </h2>
          <div className="space-y-3">
            <Field label="UPI ID" hint="The exact VPA creators must pay (e.g. from your bank app)">
              <Input
                value={form.upi_id}
                onChange={(e) => setForm((f) => ({ ...f, upi_id: e.target.value }))}
                placeholder="Add the real studio UPI ID"
                className="font-mono"
              />
            </Field>
            <Field label="Payee name">
              <Input
                value={form.payee_name}
                onChange={(e) => setForm((f) => ({ ...f, payee_name: e.target.value }))}
                placeholder="Name shown on the UPI payment page"
              />
            </Field>
            <Field label="Payment note" hint="Optional instructions, e.g. “Send exact amount, then submit UTR”">
              <Textarea rows={2} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
            </Field>
            <Button size="sm" icon={Save} loading={saving === "general"} onClick={() => void saveGeneral()}>
              Save UPI details
            </Button>
          </div>

          <div className="mt-5 rounded-xl border border-white/10 bg-ink-850 p-3">
            <div className="flex items-start gap-3">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                {qrPreview || data.settings.upi.qr_path ? (
                  qrPreview ? (
                    <img src={qrPreview} alt="UPI QR preview" className="h-full w-full object-contain" />
                  ) : (
                    <QrCode className="h-6 w-6 text-slate-500" />
                  )
                ) : (
                  <QrCode className="h-6 w-6 text-slate-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">Payment QR</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {data.settings.upi.qr_path
                    ? "A QR is uploaded and shown on the payment page."
                    : "No QR uploaded. The payment page shows a reserved placeholder — no fake QR is generated."}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={ImagePlus}
                    loading={saving === "qr"}
                    onClick={() => qrRef.current?.click()}
                  >
                    {data.settings.upi.qr_path ? "Replace QR" : "Upload QR"}
                  </Button>
                  {data.settings.upi.qr_path ? (
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => void deleteQr()}>
                      Remove
                    </Button>
                  ) : null}
                  <input
                    ref={qrRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadQr(file);
                    }}
                  />
                </div>
                {!form.upi_id ? (
                  <p className="mt-2 text-[11px] text-amber-300">Save a UPI ID before uploading a QR.</p>
                ) : null}
              </div>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <ShieldCheck className="h-4 w-4" /> Admin identity
            </h2>
            <Field
              label="Allowlisted admin email"
              hint="This address gets admin only after it registers and verifies its email. No default password exists."
            >
              <Input
                value={form.intended_admin_email}
                onChange={(e) => setForm((f) => ({ ...f, intended_admin_email: e.target.value }))}
                className="font-mono text-xs"
              />
            </Field>
            <div className="mt-3 rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs leading-relaxed text-slate-400">
              <p className="font-medium text-slate-200">Safe setup path</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                <li>Register at <span className="font-mono">/signup</span> using exactly this email.</li>
                <li>Open the verification link (shown in-app until SMTP is configured) or set SMTP_URL.</li>
                <li>After verification the role is promoted server-side and audited.</li>
              </ol>
              <p className="mt-2">Current admin counts are on the overview page.</p>
            </div>
            <Button size="sm" className="mt-3" icon={Save} loading={saving === "general"} onClick={() => void saveGeneral()}>
              Save allowlist
            </Button>
          </Card>

          <Card>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
              <ServerCog className="h-4 w-4" /> Limits (environment)
            </h2>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between"><dt className="text-slate-500">Max source duration</dt><dd>{data.limits.max_video_duration_seconds}s</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Max upload size</dt><dd>{data.limits.max_video_size_mb} MB</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Render concurrency</dt><dd>{data.limits.render_concurrency}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">FFmpeg binary</dt><dd className="font-mono">{data.ffmpeg.binary}</dd></div>
            </dl>
            <p className="mt-2 text-[11px] text-slate-500">
              Change these with environment variables (MAX_VIDEO_DURATION_SECONDS, MAX_VIDEO_SIZE_MB, RENDER_CONCURRENCY) and restart.
            </p>
          </Card>
        </div>
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Entitlement policy</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Credits per source job" hint="Default policy: one credit per submitted source video.">
            <Input
              type="number"
              min={1}
              max={10}
              value={form.credits_per_source_job}
              onChange={(e) => setForm((f) => ({ ...f, credits_per_source_job: Number(e.target.value) }))}
            />
          </Field>
          <Field label="Max output versions / job">
            <Select
              value={form.max_variations_per_job}
              onChange={(e) => setForm((f) => ({ ...f, max_variations_per_job: Number(e.target.value) }))}
            >
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </Field>
          <Field label="Unlimited plan fair-use / day" hint="Daily cap for the ₹199 plan (IST day).">
            <Input
              type="number"
              min={1}
              max={200}
              value={form.fair_use_daily_limit}
              onChange={(e) => setForm((f) => ({ ...f, fair_use_daily_limit: Number(e.target.value) }))}
            />
          </Field>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Toggle
            checked={form.ai_plan_required}
            onChange={(v) => setForm((f) => ({ ...f, ai_plan_required: v }))}
            label="Require AI plan"
            description="When off and no keys exist, the deterministic built-in planner is used (labelled in job notes)."
          />
          <Toggle
            checked={form.worker_paused}
            onChange={(v) => setForm((f) => ({ ...f, worker_paused: v }))}
            label="Pause render queue"
            description="New jobs stay queued; existing renders are unaffected."
          />
        </div>
        <Button size="sm" className="mt-4" icon={Save} loading={saving === "general"} onClick={() => void saveGeneral()}>
          Save policy
        </Button>
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Plans</h2>
        <div className="space-y-3">
          {plans.map((plan, idx) => (
            <div key={plan.code} className="rounded-xl border border-white/10 bg-ink-850 p-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <Field label="Name" className="lg:col-span-2">
                  <Input
                    value={plan.name}
                    onChange={(e) =>
                      setPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p)))
                    }
                  />
                </Field>
                <Field label="Price ₹">
                  <Input
                    type="number"
                    min={0}
                    value={plan.price_inr}
                    onChange={(e) =>
                      setPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, price_inr: Number(e.target.value) } : p)))
                    }
                  />
                </Field>
                <Field label="Duration (hours)">
                  <Input
                    type="number"
                    min={1}
                    value={plan.duration_hours}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) => (i === idx ? { ...p, duration_hours: Number(e.target.value) } : p)),
                      )
                    }
                  />
                </Field>
                <Field label="Total credits">
                  <Input
                    type="number"
                    min={1}
                    disabled={plan.unlimited}
                    value={plan.quota_total ?? ""}
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, quota_total: e.target.value ? Number(e.target.value) : null } : p,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Daily limit">
                  <Input
                    type="number"
                    min={1}
                    value={plan.daily_limit ?? ""}
                    placeholder="none"
                    onChange={(e) =>
                      setPlans((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, daily_limit: e.target.value ? Number(e.target.value) : null } : p,
                        ),
                      )
                    }
                  />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={plan.unlimited}
                    onChange={(e) =>
                      setPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, unlimited: e.target.checked } : p)))
                    }
                    className="h-3.5 w-3.5 accent-[#ff9f1c]"
                  />
                  Unlimited (fair use)
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={plan.is_active}
                    onChange={(e) =>
                      setPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, is_active: e.target.checked } : p)))
                    }
                    className="h-3.5 w-3.5 accent-[#ff9f1c]"
                  />
                  Visible on pricing
                </label>
                <span className="text-xs text-slate-500">{inr(plan.price_inr)} · {plan.code}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  className="ml-auto"
                  loading={saving === plan.code}
                  onClick={() => void savePlan(plan)}
                >
                  Save plan
                </Button>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">
          Changing a plan affects future approvals and grants; existing subscriptions keep their activated quota.
        </p>
      </Card>

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
            <KeyRound className="h-4 w-4" /> AI providers
          </h2>
          <Button size="sm" variant="secondary" loading={saving === "probe"} onClick={() => void probe()}>
            Run health probe
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(providers ?? []).map((p) => (
            <div key={p.provider} className="rounded-xl border border-white/10 bg-ink-850 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-white">
                  {p.name} <span className="text-xs font-normal text-slate-500">({p.role})</span>
                </p>
                {p.status === "ok" ? (
                  <Badge tone="success"><CheckCircle2 className="h-3 w-3" /> ok</Badge>
                ) : p.status === "not_configured" ? (
                  <Badge tone="warning">not configured</Badge>
                ) : p.status === "unchecked" ? (
                  <Badge>unchecked</Badge>
                ) : (
                  <Badge tone="danger"><XCircle className="h-3 w-3" /> error</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Model <span className="font-mono">{p.model}</span> · secret{" "}
                <span className="font-mono">{p.env_var}</span>
              </p>
              {p.checked_at ? (
                <p className="mt-1 text-[11px] text-slate-500">
                  Checked {formatDate(p.checked_at)}
                  {p.latency_ms ? ` · ${p.latency_ms}ms` : ""}
                </p>
              ) : null}
              {p.error ? <p className="mt-1 break-words text-[11px] text-rose-300">{p.error}</p> : null}
            </div>
          ))}
          {!providers ? (
            <p className="text-sm text-slate-400">Provider status unavailable.</p>
          ) : null}
        </div>
        <Alert tone="info" className="mt-3">
          {data.secrets_notice} To connect providers, set <span className="font-mono">OPENAI_API_KEY</span> and
          (optionally) <span className="font-mono">GEMINI_API_KEY</span> in the server environment, then restart
          the API. There is no key-entry screen by design.
        </Alert>
      </Card>

      <Card>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
          <ServerCog className="h-4 w-4" /> FFmpeg worker
        </h2>
        {data.ffmpeg.available ? (
          <p className="text-sm text-emerald-300">{data.ffmpeg.version ?? "FFmpeg detected"}</p>
        ) : (
          <Alert tone="warning" title="FFmpeg not available">
            {data.ffmpeg.error ?? "Install FFmpeg on the server or set FFMPEG_PATH, then restart the API."} Jobs
            are retained and credits refunded until then.
          </Alert>
        )}
      </Card>
    </div>
  );
}
