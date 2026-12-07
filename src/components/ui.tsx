import clsx from "clsx";
import {
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
  ArrowRight,
  Inbox,
  type LucideIcon,
} from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { Link } from "react-router-dom";

/* --------------------------------- Button -------------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "outline";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: LucideIcon;
  asChild?: boolean;
};

const variants = {
  primary:
    "bg-brand-sweep text-ink-950 font-semibold hover:brightness-110 active:brightness-95 shadow-glow disabled:shadow-none",
  secondary: "bg-white/[0.07] text-white hover:bg-white/[0.12] border border-white/10",
  ghost: "text-slate-300 hover:text-white hover:bg-white/[0.06]",
  danger: "bg-rose-500/90 text-white hover:bg-rose-500",
  outline: "border border-saffron-500/40 text-saffron-400 hover:bg-saffron-500/10",
};

const sizes = {
  sm: "h-9 px-3 text-xs rounded-lg gap-1.5",
  md: "h-11 px-4 text-sm rounded-xl gap-2",
  lg: "h-12 px-6 text-sm md:text-base rounded-xl gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  loading,
  icon: Icon,
  children,
  className,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={clsx(
        "inline-flex items-center justify-center whitespace-nowrap transition focus:outline-none focus-visible:ring-2 focus-visible:ring-saffron-500/50 disabled:cursor-not-allowed disabled:opacity-60",
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

export function LinkButton({
  to,
  children,
  variant = "primary",
  size = "md",
  className,
  icon: Icon,
}: {
  to: string;
  children: ReactNode;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  className?: string;
  icon?: LucideIcon;
}) {
  return (
    <Link
      to={to}
      className={clsx(
        "inline-flex items-center justify-center whitespace-nowrap transition focus:outline-none focus-visible:ring-2 focus-visible:ring-saffron-500/50",
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {children}
      {Icon ? <Icon className="h-4 w-4" /> : null}
    </Link>
  );
}

/* --------------------------------- Inputs -------------------------------- */

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label ? (
        <label className="label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {hint && !error ? <p className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
      {error ? <p className="mt-1.5 text-xs text-rose-400">{error}</p> : null}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={clsx("field", props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={clsx("field resize-y", props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={clsx("field appearance-none pr-9", props.className)} />;
}

/* --------------------------------- Layout -------------------------------- */

export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "li";
}) {
  return <Tag className={clsx("card p-5 md:p-6", className)}>{children}</Tag>;
}

export function SectionTitle({
  eyebrow,
  title,
  subtitle,
  right,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-saffron-500">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="text-xl font-semibold md:text-2xl">{title}</h2>
        {subtitle ? <p className="mt-1 max-w-2xl text-sm text-slate-400">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function Badge({
  children,
  className,
  tone,
}: {
  children: ReactNode;
  className?: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
}) {
  const tones = {
    neutral: "border-white/10 bg-white/[0.04] text-slate-300",
    success: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
    warning: "border-amber-500/25 bg-amber-500/10 text-amber-300",
    danger: "border-rose-500/25 bg-rose-500/10 text-rose-300",
    info: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  };
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        tone ? tones[tone] : "border-white/10 bg-white/[0.04] text-slate-300",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const map = {
    info: { icon: Info, cls: "border-sky-500/25 bg-sky-500/[0.08] text-sky-100" },
    success: { icon: CheckCircle2, cls: "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-100" },
    warning: { icon: AlertTriangle, cls: "border-amber-500/30 bg-amber-500/[0.08] text-amber-100" },
    danger: { icon: XCircle, cls: "border-rose-500/25 bg-rose-500/[0.08] text-rose-100" },
  } as const;
  const { icon: Icon, cls } = map[tone];
  return (
    <div className={clsx("flex gap-3 rounded-xl border p-3.5 text-sm", cls, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={clsx("break-words", title && "mt-0.5 opacity-90")}>{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("h-5 w-5 animate-spin text-saffron-500", className)} />;
}

export function LoadingPage({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-400">
      <Spinner className="h-6 w-6" />
      <p className="text-sm">{label}…</p>
    </div>
  );
}

export function ProgressBar({
  value,
  className,
  indeterminate,
}: {
  value: number;
  className?: string;
  indeterminate?: boolean;
}) {
  return (
    <div className={clsx("h-2 w-full overflow-hidden rounded-full bg-white/10", className)}>
      <div
        className={clsx(
          "h-full rounded-full bg-brand-sweep transition-all duration-500",
          indeterminate && "w-1/3 animate-shimmer",
        )}
        style={indeterminate ? undefined : { width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  accent,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: LucideIcon;
  accent?: "saffron" | "mint" | "violet" | "rose";
}) {
  const accents = {
    saffron: "text-saffron-400 bg-saffron-500/10",
    mint: "text-emerald-400 bg-emerald-500/10",
    violet: "text-violet-400 bg-violet-500/10",
    rose: "text-rose-400 bg-rose-500/10",
  };
  return (
    <div className="card p-4 md:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
        {Icon ? (
          <span className={clsx("rounded-lg p-1.5", accent ? accents[accent] : accents.saffron)}>
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      <p className="mt-2 font-display text-2xl font-semibold text-white">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
      <span className="mb-3 rounded-full bg-white/5 p-3 text-slate-400">
        <Icon className="h-5 w-5" />
      </span>
      <p className="font-medium text-white">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-sm text-slate-400">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-start justify-between gap-4 rounded-xl border border-white/10 bg-ink-850 p-3.5 text-left transition hover:border-white/20"
    >
      <span>
        <span className="block text-sm font-medium text-white">{label}</span>
        {description ? <span className="mt-0.5 block text-xs text-slate-400">{description}</span> : null}
      </span>
      <span
        className={clsx(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition",
          checked ? "bg-emerald-500" : "bg-white/15",
        )}
      >
        <span
          className={clsx(
            "absolute top-1 h-4 w-4 rounded-full bg-white transition-all",
            checked ? "left-6" : "left-1",
          )}
        />
      </span>
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div className="w-full max-w-lg rounded-t-2xl border border-white/10 bg-ink-900 p-5 shadow-2xl sm:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="space-y-4">{children}</div>
        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ArrowLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-sm font-medium text-saffron-400 hover:text-saffron-300">
      {children} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}
