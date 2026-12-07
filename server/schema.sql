-- ---------------------------------------------------------------------------
-- India Short Editor Guru — authoritative local schema (SQLite / node:sqlite)
-- Mirrors supabase/migrations/0001_init.sql (Postgres + RLS) which is the
-- production/hosted path. SQLite has no RLS, so row ownership and admin-only
-- settings are enforced by the server authorization layer (server/auth.ts,
-- server/db.ts helpers) using the same rules.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id                TEXT PRIMARY KEY,
  email             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash     TEXT NOT NULL,
  full_name         TEXT,
  role              TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  email_verified_at TEXT,
  free_credit_used  INTEGER NOT NULL DEFAULT 0 CHECK (free_credit_used IN (0, 1)),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_email_verifications_user ON email_verifications(user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS plans (
  code           TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  tagline        TEXT,
  description    TEXT,
  price_inr      INTEGER NOT NULL CHECK (price_inr >= 0),
  duration_hours INTEGER NOT NULL CHECK (duration_hours > 0),
  quota_total    INTEGER CHECK (quota_total IS NULL OR quota_total > 0),
  daily_limit    INTEGER CHECK (daily_limit IS NULL OR daily_limit > 0),
  unlimited      INTEGER NOT NULL DEFAULT 0 CHECK (unlimited IN (0, 1)),
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_code      TEXT NOT NULL REFERENCES plans(code),
  status         TEXT NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active', 'expired', 'cancelled')),
  started_at     TEXT NOT NULL,
  expires_at     TEXT NOT NULL,
  credits_total  INTEGER,               -- NULL = unlimited
  credits_used   INTEGER NOT NULL DEFAULT 0,
  source         TEXT NOT NULL DEFAULT 'payment'
                   CHECK (source IN ('payment', 'manual_grant')),
  payment_request_id TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_status ON subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_expiry ON subscriptions(expires_at);

CREATE TABLE IF NOT EXISTS projects (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);

CREATE TABLE IF NOT EXISTS uploaded_videos (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id       TEXT REFERENCES projects(id) ON DELETE SET NULL,
  original_name    TEXT NOT NULL,
  storage_path     TEXT NOT NULL,
  mime_type        TEXT NOT NULL,
  size_bytes       INTEGER NOT NULL CHECK (size_bytes >= 0),
  duration_seconds REAL,
  width            INTEGER,
  height           INTEGER,
  status           TEXT NOT NULL DEFAULT 'uploaded'
                     CHECK (status IN ('uploaded', 'analyzed', 'failed')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_uploaded_videos_user ON uploaded_videos(user_id);
CREATE INDEX IF NOT EXISTS idx_uploaded_videos_project ON uploaded_videos(project_id);

CREATE TABLE IF NOT EXISTS editing_jobs (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id          TEXT REFERENCES projects(id) ON DELETE SET NULL,
  uploaded_video_id   TEXT NOT NULL REFERENCES uploaded_videos(id) ON DELETE CASCADE,
  subscription_id     TEXT REFERENCES subscriptions(id) ON DELETE SET NULL,
  category            TEXT NOT NULL,
  aspect_ratio        TEXT NOT NULL CHECK (aspect_ratio IN ('9:16', '16:9', '1:1')),
  subtitle_font       TEXT NOT NULL,
  font_size           INTEGER NOT NULL CHECK (font_size BETWEEN 24 AND 120),
  text_color          TEXT NOT NULL,
  highlight_color     TEXT NOT NULL,
  subtitle_position   TEXT NOT NULL CHECK (subtitle_position IN ('top', 'middle', 'bottom')),
  word_highlight      INTEGER NOT NULL DEFAULT 1 CHECK (word_highlight IN (0, 1)),
  intensity           TEXT NOT NULL CHECK (intensity IN ('Simple', 'Modern', 'Professional', 'Cinematic')),
  preset              TEXT NOT NULL DEFAULT 'auto',
  effects_json        TEXT NOT NULL DEFAULT '[]',
  caption_language    TEXT NOT NULL DEFAULT 'auto',
  caption_enabled     INTEGER NOT NULL DEFAULT 1 CHECK (caption_enabled IN (0, 1)),
  caption_animation   TEXT NOT NULL DEFAULT 'karaoke',
  detected_language   TEXT,
  transcript_json     TEXT,
  requested_versions  INTEGER NOT NULL DEFAULT 1 CHECK (requested_versions BETWEEN 1 AND 4),
  prompt              TEXT NOT NULL DEFAULT '',
  credits_charged     INTEGER NOT NULL DEFAULT 0,
  credit_source       TEXT NOT NULL DEFAULT 'free'
                        CHECK (credit_source IN ('free', 'plan', 'none')),
  status              TEXT NOT NULL DEFAULT 'queued'
                        CHECK (status IN (
                          'queued', 'analyzing', 'planning', 'rendering',
                          'completed', 'failed', 'awaiting_setup'
                        )),
  progress            INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  plan_json           TEXT,
  provider            TEXT,
  error_message       TEXT,
  setup_requirement   TEXT,
  started_at          TEXT,
  completed_at        TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_editing_jobs_user ON editing_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_editing_jobs_status ON editing_jobs(status);
CREATE INDEX IF NOT EXISTS idx_editing_jobs_subscription ON editing_jobs(subscription_id);

CREATE TABLE IF NOT EXISTS editing_outputs (
  id               TEXT PRIMARY KEY,
  job_id           TEXT NOT NULL REFERENCES editing_jobs(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  storage_path     TEXT NOT NULL,
  mime_type        TEXT NOT NULL DEFAULT 'video/mp4',
  size_bytes       INTEGER NOT NULL CHECK (size_bytes >= 0),
  duration_seconds REAL,
  variation_index  INTEGER NOT NULL DEFAULT 0,
  label            TEXT NOT NULL DEFAULT 'Edit 1',
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_editing_outputs_job ON editing_outputs(job_id);
CREATE INDEX IF NOT EXISTS idx_editing_outputs_user ON editing_outputs(user_id);

CREATE TABLE IF NOT EXISTS payment_requests (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_code       TEXT NOT NULL REFERENCES plans(code),
  amount_inr      INTEGER NOT NULL CHECK (amount_inr > 0),
  utr             TEXT NOT NULL UNIQUE CHECK (length(utr) = 12 AND utr GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  screenshot_path TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note      TEXT,
  reviewed_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at     TEXT,
  subscription_id TEXT REFERENCES subscriptions(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status ON payment_requests(status, created_at);
CREATE INDEX IF NOT EXISTS idx_payment_requests_user ON payment_requests(user_id);

CREATE TABLE IF NOT EXISTS payment_receipts (
  id                 TEXT PRIMARY KEY,
  payment_request_id TEXT NOT NULL REFERENCES payment_requests(id) ON DELETE CASCADE,
  storage_path       TEXT NOT NULL,
  mime_type          TEXT NOT NULL,
  size_bytes         INTEGER NOT NULL CHECK (size_bytes >= 0),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_receipts_request ON payment_receipts(payment_request_id);

CREATE TABLE IF NOT EXISTS provider_logs (
  id            TEXT PRIMARY KEY,
  job_id        TEXT REFERENCES editing_jobs(id) ON DELETE SET NULL,
  user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  provider      TEXT NOT NULL,
  operation     TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('success', 'error', 'skipped', 'fallback')),
  http_status   INTEGER,
  latency_ms    INTEGER,
  error_code    TEXT,
  error_message TEXT,     -- sanitized: never contains secrets or key material
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_provider_logs_job ON provider_logs(job_id);
CREATE INDEX IF NOT EXISTS idx_provider_logs_created ON provider_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS usage_ledger (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id TEXT REFERENCES subscriptions(id) ON DELETE SET NULL,
  job_id          TEXT REFERENCES editing_jobs(id) ON DELETE SET NULL,
  entry_type      TEXT NOT NULL
                    CHECK (entry_type IN (
                      'free_grant', 'job_charge', 'refund', 'plan_grant', 'admin_adjust'
                    )),
  credits_delta   INTEGER NOT NULL,
  ist_date        TEXT NOT NULL,      -- Asia/Kolkata calendar date (YYYY-MM-DD)
  note            TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_usage_ledger_user ON usage_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_ledger_sub_day ON usage_ledger(subscription_id, ist_date);

CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'info'
               CHECK (kind IN ('info', 'success', 'warning', 'error')),
  read_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id            TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  action        TEXT NOT NULL,
  target_type   TEXT NOT NULL,
  target_id     TEXT,
  meta_json     TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

-- Schema bookkeeping
CREATE TABLE IF NOT EXISTS schema_migrations (
  version    TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
