import fs from "node:fs";
import path from "node:path";
import { get, run, nowIso } from "./db";
import { env } from "./env";
import { signMediaPath } from "./storage";

export type UpiSettings = {
  upi_id: string;
  payee_name: string;
  note: string;
  qr_path: string | null;
  updated_at: string | null;
};

export type AppSettingsMap = {
  intended_admin_email: string;
  upi: UpiSettings;
  credits_per_source_job: number;
  max_variations_per_job: number;
  fair_use_daily_limit: number;
  ai_plan_required: boolean;
  worker_paused: boolean;
};

/** Studio default UPI (decoded from the operator-supplied QR) and its bundled image. */
export const DEFAULT_UPI_ID = "8985054595@mbk";
export const DEFAULT_UPI_PAYEE = "Kamala Radhir";
export const DEFAULT_UPI_QR = "server/assets/upi-qr.jpg";

export const DEFAULT_SETTINGS: AppSettingsMap = {
  intended_admin_email: env.intendedAdminEmail,
  upi: {
    upi_id: DEFAULT_UPI_ID,
    payee_name: DEFAULT_UPI_PAYEE,
    note: "Pay the exact plan amount, then submit the 12-digit UPI reference for approval.",
    qr_path: null,
    updated_at: null,
  },
  credits_per_source_job: 1,
  max_variations_per_job: 4,
  fair_use_daily_limit: 12,
  ai_plan_required: true,
  worker_paused: false,
};

export function getSetting<K extends keyof AppSettingsMap>(key: K): AppSettingsMap[K] {
  const row = get<{ value_json: string }>("SELECT value_json FROM app_settings WHERE key = ?", [
    key,
  ]);
  if (!row) return DEFAULT_SETTINGS[key];
  try {
    const parsed = JSON.parse(row.value_json);
    const def = DEFAULT_SETTINGS[key];
    if (def && typeof def === "object" && !Array.isArray(def) && parsed && typeof parsed === "object") {
      const merged = { ...def, ...parsed } as AppSettingsMap[K];
      // Older databases seeded empty UPI values; keep showing the studio UPI
      // until an admin saves their own.
      if (key === "upi") {
        const upi = merged as UpiSettings;
        if (!upi.upi_id) upi.upi_id = DEFAULT_UPI_ID;
        if (!upi.payee_name) upi.payee_name = DEFAULT_UPI_PAYEE;
      }
      return merged;
    }
    return parsed as AppSettingsMap[K];
  } catch {
    return DEFAULT_SETTINGS[key];
  }
}

export function setSetting<K extends keyof AppSettingsMap>(
  key: K,
  value: AppSettingsMap[K],
  updatedBy: string | null,
) {
  run(
    `INSERT INTO app_settings (key, value_json, updated_at, updated_by)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json,
       updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    [key, JSON.stringify(value), nowIso(), updatedBy],
  );
}

export function defaultQrExists() {
  return fs.existsSync(path.resolve(process.cwd(), DEFAULT_UPI_QR));
}

/** Signed URL when the admin uploaded a QR, otherwise the bundled studio QR. */
export function publicQrUrl(userId = "public") {
  const upi = getSetting("upi");
  if (upi.qr_path) return signMediaPath(upi.qr_path, userId, 1800);
  return defaultQrExists() ? "/api/upi-qr" : null;
}

export function publicSettings() {
  const upi = getSetting("upi");
  return {
    upi: {
      upi_id: upi.upi_id,
      payee_name: upi.payee_name,
      note: upi.note,
      has_qr: Boolean(upi.qr_path) || defaultQrExists(),
      qr_url: publicQrUrl(),
      updated_at: upi.updated_at,
    },
    max_variations_per_job: getSetting("max_variations_per_job"),
    max_video_duration_seconds: env.maxVideoDurationSeconds,
    max_video_size_mb: env.maxVideoSizeMb,
  };
}
