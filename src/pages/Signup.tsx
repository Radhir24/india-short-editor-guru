import { ArrowRight, Gift } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Field, Input } from "../components/ui";
import { ApiError, api, type Plan } from "../lib/api";
import { useAuth } from "../lib/auth";
import { AuthLayout } from "./AuthLayout";

export default function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const planCode = params.get("plan");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get<{ plans: Plan[] }>("/api/plans").then((r) => setPlans(r.plans)).catch(() => undefined);
  }, []);

  const selected = plans.find((p) => p.code === planCode);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setLoading(true);
    try {
      const res = await signup({ email: email.trim(), password, full_name: fullName.trim() || undefined });
      const link = res.verification?.manual_link;
      navigate(
        planCode ? `/app/payments?plan=${planCode}&new=1` : "/app",
        { replace: true, state: { verification_link: link } },
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create your account");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create your studio account"
      subtitle="One lifetime free edit is added to every new account."
      footer={
        <>
          Already registered?{" "}
          <Link to="/login" className="font-medium text-saffron-400 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {selected ? (
          <Alert tone="info" title={`Plan selected: ${selected.name} (₹${selected.price_inr})`}>
            Create your account first, then submit the UPI payment request. Your free edit stays available
            until you use it.
          </Alert>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Field label="Name (optional)" htmlFor="name">
          <Input
            id="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your name"
            autoComplete="name"
          />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>
        <Field label="Password" htmlFor="password" hint="Minimum 8 characters">
          <Input
            id="password"
            type="password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </Field>
        <Button type="submit" loading={loading} size="lg" className="w-full" icon={ArrowRight}>
          Create account
        </Button>
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <Gift className="h-3.5 w-3.5 text-saffron-400" />
          No card required. We never auto-charge — paid quota is activated manually after UPI approval.
        </p>
      </form>
    </AuthLayout>
  );
}
