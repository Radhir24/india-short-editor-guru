export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { "content-type": "application/json" }),
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text.slice(0, 300) };
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

/** XHR upload so we can show real progress for large phone videos. */
export function uploadWithProgress<T>(
  path: string,
  form: FormData,
  onProgress: (percent: number) => void,
  method: "POST" | "PUT" = "POST",
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, path);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      let payload: any = null;
      try {
        payload = JSON.parse(xhr.responseText || "null");
      } catch {
        payload = { error: xhr.responseText };
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(payload as T);
      else reject(new ApiError(xhr.status, payload?.error ?? "Upload failed", payload));
    };
    xhr.onerror = () => reject(new ApiError(0, "Network error during upload"));
    xhr.send(form);
  });
}

/* --------------------------------- shared types -------------------------------- */

export type User = {
  id: string;
  email: string;
  full_name: string | null;
  role: "user" | "admin";
  email_verified: boolean;
  created_at: string;
  free_credit_used: boolean;
};

export type Plan = {
  code: string;
  name: string;
  tagline: string | null;
  description: string | null;
  price_inr: number;
  duration_hours: number;
  quota_total: number | null;
  daily_limit: number | null;
  unlimited: number;
  is_active?: number;
  sort_order?: number;
};

export type Subscription = {
  id: string;
  plan_code: string;
  plan_name?: string;
  status: string;
  started_at: string;
  expires_at: string;
  credits_total: number | null;
  credits_used: number;
  source: string;
  utr?: string | null;
  payment_status?: string | null;
};

export type Entitlement = {
  allowed: boolean;
  source: "free" | "plan" | "none";
  reason: string | null;
  subscription:
    | (Subscription & { plan: Plan })
    | null;
  remaining: number | null;
  daily_remaining: number | null;
  free_credit_available: boolean;
  expires_at: string | null;
  resets_at: string | null;
};

export type PaymentRequest = {
  id: string;
  plan_code: string;
  plan_name?: string;
  amount_inr: number;
  utr: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string | null;
  created_at: string;
  reviewed_at?: string | null;
  reviewer_email?: string | null;
  screenshot_url?: string | null;
  user_email?: string;
  user_name?: string | null;
  user_id?: string;
  subscription_id?: string | null;
};

export type JobSummary = {
  id: string;
  status: JobStatus;
  progress: number;
  category: string;
  aspect_ratio: string;
  intensity?: string;
  created_at: string;
  updated_at?: string;
  error_message: string | null;
  setup_requirement: string | null;
  requested_versions: number;
  original_name: string;
  outputs: number;
  provider?: string | null;
  credit_source?: string;
  credits_charged?: number;
  email?: string;
  user_id?: string;
};

export type JobStatus =
  | "queued"
  | "analyzing"
  | "planning"
  | "rendering"
  | "completed"
  | "failed"
  | "awaiting_setup";

export type JobOutput = {
  id: string;
  label: string;
  variation_index: number;
  size_bytes: number;
  duration_seconds: number;
  mime_type: string;
  url: string;
  download_url: string;
};

export type EditingPlan = {
  title: string;
  summary: string;
  hook: string;
  target_audience: string;
  pacing: string;
  color_grade: { contrast: number; saturation: number; brightness: number; warmth: number };
  captions: { text: string; start: number; end: number }[];
  cuts: { start: number; end: number; label: string }[];
  text_overlays: { text: string; position: string; start: number; end: number }[];
  variations: { name: string; description: string }[];
  notes: string[];
};

export type Notification = {
  id: string;
  title: string;
  body: string;
  kind: "info" | "success" | "warning" | "error";
  read_at: string | null;
  created_at: string;
};
