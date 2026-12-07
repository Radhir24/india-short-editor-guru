import { RefreshCw, Search, ShieldCheck, UserCog, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LoadingPage,
  Modal,
  SectionTitle,
  Select,
} from "../../components/ui";
import { ApiError, api, type Entitlement, type Plan } from "../../lib/api";
import { formatDateShort, inr } from "../../lib/format";

type AdminUser = {
  id: string;
  email: string;
  full_name: string | null;
  role: "user" | "admin";
  email_verified: boolean;
  free_credit_used: boolean;
  created_at: string;
  jobs: number;
  payments: number;
  paid_inr: number;
  entitlement: Entitlement;
};

export default function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [granting, setGranting] = useState<AdminUser | null>(null);
  const [grantPlan, setGrantPlan] = useState("monthly");

  const load = useCallback(async (search = "") => {
    try {
      const [u, p] = await Promise.all([
        api.get<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(search)}`),
        api.get<{ plans: Plan[] }>("/api/admin/plans"),
      ]);
      setUsers(u.users);
      setPlans(p.plans);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load users");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, message: string, key: string) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(message);
      await load(q);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Users & subscriptions"
        title="Creators"
        subtitle="Grant support plans, cancel subscriptions and manage verified admin roles. Every action is audited."
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load(q);
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by email or name"
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="secondary" icon={RefreshCw}>Search</Button>
      </form>

      {!users ? (
        <LoadingPage label="Loading users" />
      ) : users.length === 0 ? (
        <Card><p className="text-sm text-slate-400">No users match this search.</p></Card>
      ) : (
        <div className="space-y-2">
          {users.map((u) => {
            const sub = u.entitlement.subscription;
            return (
              <Card key={u.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-white">{u.email}</p>
                      {u.role === "admin" ? (
                        <Badge tone="info"><ShieldCheck className="h-3 w-3" /> admin</Badge>
                      ) : null}
                      <Badge tone={u.email_verified ? "success" : "warning"}>
                        {u.email_verified ? "verified" : "unverified"}
                      </Badge>
                      {u.entitlement.free_credit_available ? <Badge>free credit unused</Badge> : null}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {u.full_name ? `${u.full_name} · ` : ""}joined {formatDateShort(u.created_at)} · {u.jobs} jobs ·{" "}
                      {u.payments} payments · {inr(u.paid_inr)} approved
                    </p>
                    <p className="mt-1 text-xs">
                      {sub ? (
                        <span className="text-emerald-300">
                          {sub.plan.name} · {sub.plan.unlimited ? "unlimited" : `${u.entitlement.remaining} of ${sub.plan.quota_total} left`} ·
                          expires {formatDateShort(sub.expires_at)}
                        </span>
                      ) : (
                        <span className="text-slate-500">No active plan</span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Wallet}
                      onClick={() => {
                        setGranting(u);
                        setGrantPlan("monthly");
                      }}
                    >
                      Grant plan
                    </Button>
                    {sub ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busy === `cancel-${u.id}`}
                        onClick={() =>
                          act(
                            () => api.post(`/api/admin/users/${u.id}/cancel-subscription`, { subscription_id: sub.id }),
                            `Cancelled ${sub.plan.name} for ${u.email}.`,
                            `cancel-${u.id}`,
                          )
                        }
                      >
                        Cancel plan
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={UserCog}
                      loading={busy === `role-${u.id}`}
                      onClick={() =>
                        act(
                          () =>
                            api.post(`/api/admin/users/${u.id}/role`, {
                              role: u.role === "admin" ? "user" : "admin",
                            }),
                          u.role === "admin" ? `Removed admin from ${u.email}.` : `${u.email} is now an admin.`,
                          `role-${u.id}`,
                        )
                      }
                    >
                      {u.role === "admin" ? "Demote" : "Promote"}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(granting)}
        onClose={() => setGranting(null)}
        title="Grant a plan"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setGranting(null)}>Cancel</Button>
            <Button
              size="sm"
              loading={busy === "grant"}
              onClick={() => {
                if (!granting) return;
                void act(
                  () => api.post(`/api/admin/users/${granting.id}/grant-plan`, { plan_code: grantPlan, note: "support grant" }),
                  `Granted ${grantPlan} to ${granting.email}.`,
                  "grant",
                ).then(() => setGranting(null));
              }}
            >
              Grant plan
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-400">
          This creates a comp subscription for <span className="text-slate-200">{granting?.email}</span>, audited
          as a manual grant. No payment record is created.
        </p>
        <Field label="Plan">
          <Select value={grantPlan} onChange={(e) => setGrantPlan(e.target.value)}>
            {plans.map((p) => (
              <option key={p.code} value={p.code}>{p.name} — {inr(p.price_inr)}</option>
            ))}
          </Select>
        </Field>
      </Modal>
    </div>
  );
}
