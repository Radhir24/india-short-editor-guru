-- ===========================================================================
-- India Short Editor Guru — Supabase / PostgreSQL schema + Row Level Security
-- ===========================================================================
-- This is the hosted production path. The local runtime (server/schema.sql)
-- mirrors these tables exactly and enforces the same rules in the API layer.
--
-- Apply with:  supabase db push      (or psql -f this file)
-- After applying, seed plans from server/seed.ts values (see README).
--
-- Security model
--  * Every table is RLS-enabled. Users can only touch their own rows.
--  * Admins are identified by profiles.role = 'admin' AND email verified at the
--    auth layer (auth.users.email_confirmed_at is mirrored into profiles).
--  * app_settings is admin-only. Public payment details are exposed through a
--    narrow view (public_offer_settings) that never contains secrets.
--  * Storage buckets are private; downloads use short-lived signed URLs.
-- ===========================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------- utils ---
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.email_verified_at is not null
  );
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

-- -------------------------------------------------------------- profiles ---
create table if not exists public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  email             text not null unique,
  full_name         text,
  role              text not null default 'user' check (role in ('user','admin')),
  email_verified_at timestamptz,
  free_credit_used  boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = (select role from public.profiles where id = auth.uid()));

drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles
  for update using (public.is_admin()) with check (public.is_admin());

-- The intended-admin allowlist is consulted by a trigger, not by the client.
create or replace function public.allowlisted_admin_email()
returns text language sql stable as $$
  select lower(coalesce((select value_json #>> '{}' from public.app_settings where key = 'intended_admin_email'),
    'radhirkamala@gmail.com'));
$$;

-- Promote only a VERIFIED auth user whose email matches the allowlist.
create or replace function public.maybe_promote_admin()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare v_email text;
begin
  select lower(u.email) into v_email from auth.users u where u.id = new.id;
  new.email := coalesce(v_email, new.email);
  if new.email_verified_at is null and new.id is not null then
    select u.email_confirmed_at into new.email_verified_at from auth.users u where u.id = new.id;
  end if;
  if new.email_verified_at is not null and new.email = public.allowlisted_admin_email() then
    new.role := 'admin';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_promote_admin on public.profiles;
create trigger profiles_promote_admin before insert or update on public.profiles
  for each row execute function public.maybe_promote_admin();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------ plans ---
create table if not exists public.plans (
  code           text primary key,
  name           text not null,
  tagline        text,
  description    text,
  price_inr      integer not null check (price_inr >= 0),
  duration_hours integer not null check (duration_hours > 0),
  quota_total    integer check (quota_total is null or quota_total > 0),
  daily_limit    integer check (daily_limit is null or daily_limit > 0),
  unlimited      boolean not null default false,
  is_active      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.plans enable row level security;

drop policy if exists "plans public read" on public.plans;
create policy "plans public read" on public.plans for select using (is_active or public.is_admin());

drop policy if exists "plans admin write" on public.plans;
create policy "plans admin write" on public.plans for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------- subscriptions ---
create table if not exists public.subscriptions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  plan_code          text not null references public.plans(code),
  status             text not null default 'active' check (status in ('active','expired','cancelled')),
  started_at         timestamptz not null,
  expires_at         timestamptz not null,
  credits_total      integer,
  credits_used       integer not null default 0,
  source             text not null default 'payment' check (source in ('payment','manual_grant')),
  payment_request_id uuid,
  created_at         timestamptz not null default now()
);
create index if not exists idx_subscriptions_user_status on public.subscriptions(user_id, status);
create index if not exists idx_subscriptions_expiry on public.subscriptions(expires_at);

alter table public.subscriptions enable row level security;
drop policy if exists "subscriptions owner read" on public.subscriptions;
create policy "subscriptions owner read" on public.subscriptions
  for select using (auth.uid() = user_id or public.is_admin());
drop policy if exists "subscriptions admin write" on public.subscriptions;
create policy "subscriptions admin write" on public.subscriptions
  for all using (public.is_admin()) with check (public.is_admin());

-- --------------------------------------------------------------- projects ---
create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.projects enable row level security;
create policy "projects owner" on public.projects for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- --------------------------------------------------------- uploaded_videos ---
create table if not exists public.uploaded_videos (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  project_id       uuid references public.projects(id) on delete set null,
  original_name    text not null,
  storage_path     text not null,
  mime_type        text not null,
  size_bytes       bigint not null check (size_bytes >= 0),
  duration_seconds numeric,
  width            integer,
  height           integer,
  status           text not null default 'uploaded' check (status in ('uploaded','analyzed','failed')),
  created_at       timestamptz not null default now()
);
create index if not exists idx_uploaded_videos_user on public.uploaded_videos(user_id);
alter table public.uploaded_videos enable row level security;
create policy "videos owner" on public.uploaded_videos for all
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

-- ------------------------------------------------------------ editing_jobs ---
create table if not exists public.editing_jobs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles(id) on delete cascade,
  project_id          uuid references public.projects(id) on delete set null,
  uploaded_video_id   uuid not null references public.uploaded_videos(id) on delete cascade,
  subscription_id     uuid references public.subscriptions(id) on delete set null,
  category            text not null,
  aspect_ratio        text not null check (aspect_ratio in ('9:16','16:9','1:1')),
  subtitle_font       text not null,
  font_size           integer not null check (font_size between 24 and 120),
  text_color          text not null,
  highlight_color     text not null,
  subtitle_position   text not null check (subtitle_position in ('top','middle','bottom')),
  word_highlight      boolean not null default true,
  intensity           text not null check (intensity in ('Simple','Modern','Professional','Cinematic')),
  requested_versions  integer not null default 1 check (requested_versions between 1 and 4),
  prompt              text not null default '',
  credits_charged     integer not null default 0,
  credit_source       text not null default 'free' check (credit_source in ('free','plan','none')),
  status              text not null default 'queued'
                        check (status in ('queued','analyzing','planning','rendering','completed','failed','awaiting_setup')),
  progress            integer not null default 0 check (progress between 0 and 100),
  plan_json           jsonb,
  provider            text,
  error_message       text,
  setup_requirement   text,
  started_at          timestamptz,
  completed_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists idx_editing_jobs_user on public.editing_jobs(user_id, created_at desc);
create index if not exists idx_editing_jobs_status on public.editing_jobs(status);

alter table public.editing_jobs enable row level security;
-- Users read their jobs; only the service role writes job state.
create policy "jobs owner read" on public.editing_jobs for select
  using (auth.uid() = user_id or public.is_admin());
create policy "jobs admin write" on public.editing_jobs for all
  using (public.is_admin()) with check (public.is_admin());

-- --------------------------------------------------------- editing_outputs ---
create table if not exists public.editing_outputs (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid not null references public.editing_jobs(id) on delete cascade,
  user_id          uuid not null references public.profiles(id) on delete cascade,
  storage_path     text not null,
  mime_type        text not null default 'video/mp4',
  size_bytes       bigint not null check (size_bytes >= 0),
  duration_seconds numeric,
  variation_index  integer not null default 0,
  label            text not null default 'Edit 1',
  created_at       timestamptz not null default now()
);
create index if not exists idx_editing_outputs_job on public.editing_outputs(job_id);
alter table public.editing_outputs enable row level security;
create policy "outputs owner read" on public.editing_outputs for select
  using (auth.uid() = user_id or public.is_admin());
create policy "outputs admin write" on public.editing_outputs for all
  using (public.is_admin()) with check (public.is_admin());

-- -------------------------------------------------------- payment_requests ---
create table if not exists public.payment_requests (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  plan_code       text not null references public.plans(code),
  amount_inr      integer not null check (amount_inr > 0),
  utr             text not null unique check (utr ~ '^[0-9]{12}$'),
  screenshot_path text,
  status          text not null default 'pending' check (status in ('pending','approved','rejected')),
  admin_note      text,
  reviewed_by     uuid references public.profiles(id) on delete set null,
  reviewed_at     timestamptz,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists idx_payment_requests_status on public.payment_requests(status, created_at);
alter table public.payment_requests enable row level security;
create policy "payments owner read" on public.payment_requests for select
  using (auth.uid() = user_id or public.is_admin());
create policy "payments owner insert" on public.payment_requests for insert
  with check (auth.uid() = user_id and status = 'pending' and reviewed_by is null);
create policy "payments admin write" on public.payment_requests for update
  using (public.is_admin()) with check (public.is_admin());

-- -------------------------------------------------------- payment_receipts ---
create table if not exists public.payment_receipts (
  id                 uuid primary key default gen_random_uuid(),
  payment_request_id uuid not null references public.payment_requests(id) on delete cascade,
  storage_path       text not null,
  mime_type          text not null,
  size_bytes         bigint not null check (size_bytes >= 0),
  created_at         timestamptz not null default now()
);
alter table public.payment_receipts enable row level security;
create policy "receipts owner read" on public.payment_receipts for select
  using (exists (select 1 from public.payment_requests pr
                 where pr.id = payment_request_id and (pr.user_id = auth.uid() or public.is_admin())));
create policy "receipts owner insert" on public.payment_receipts for insert
  with check (exists (select 1 from public.payment_requests pr
                      where pr.id = payment_request_id and pr.user_id = auth.uid()));
create policy "receipts admin write" on public.payment_receipts for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------- provider_logs ---
create table if not exists public.provider_logs (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid references public.editing_jobs(id) on delete set null,
  user_id       uuid references public.profiles(id) on delete set null,
  provider      text not null,
  operation     text not null,
  status        text not null check (status in ('success','error','skipped','fallback')),
  http_status   integer,
  latency_ms    integer,
  error_code    text,
  error_message text,
  created_at    timestamptz not null default now()
);
alter table public.provider_logs enable row level security;
create policy "provider logs admin" on public.provider_logs for all
  using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------ usage_ledger ---
create table if not exists public.usage_ledger (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  job_id          uuid references public.editing_jobs(id) on delete set null,
  entry_type      text not null check (entry_type in ('free_grant','job_charge','refund','plan_grant','admin_adjust')),
  credits_delta   integer not null,
  ist_date        date not null,
  note            text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_usage_ledger_sub_day on public.usage_ledger(subscription_id, ist_date);
alter table public.usage_ledger enable row level security;
create policy "ledger owner read" on public.usage_ledger for select
  using (auth.uid() = user_id or public.is_admin());
create policy "ledger admin write" on public.usage_ledger for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------- notifications ---
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  title      text not null,
  body       text not null,
  kind       text not null default 'info' check (kind in ('info','success','warning','error')),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
create policy "notifications owner read" on public.notifications for select
  using (auth.uid() = user_id or public.is_admin());
create policy "notifications owner update" on public.notifications for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notifications admin write" on public.notifications for all
  using (public.is_admin()) with check (public.is_admin());

-- -------------------------------------------------------- admin_audit_log ---
create table if not exists public.admin_audit_log (
  id            uuid primary key default gen_random_uuid(),
  admin_user_id uuid not null references public.profiles(id) on delete restrict,
  action        text not null,
  target_type   text not null,
  target_id     text,
  meta_json     jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;
create policy "audit admin read" on public.admin_audit_log for select using (public.is_admin());
create policy "audit admin insert" on public.admin_audit_log for insert with check (public.is_admin());

-- ----------------------------------------------------------- app_settings ---
-- Admin-only. Holds UPI display data and policy knobs. NEVER provider keys:
-- OpenAI/Gemini secrets live in Supabase project secrets / server env only.
create table if not exists public.app_settings (
  key        text primary key,
  value_json jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.app_settings enable row level security;
create policy "settings admin" on public.app_settings for all
  using (public.is_admin()) with check (public.is_admin());

create or replace view public.public_offer_settings
with (security_invoker = true) as
select
  (value_json ->> 'upi_id')    as upi_id,
  (value_json ->> 'payee_name') as payee_name,
  (value_json ->> 'note')      as note,
  (value_json ->> 'qr_path') is not null as has_qr
from public.app_settings
where key = 'upi';

grant select on public.public_offer_settings to anon, authenticated;

-- --------------------------------------------------------------- storage ----
insert into storage.buckets (id, name, public)
values ('source-videos', 'source-videos', false), ('renders', 'renders', false), ('receipts', 'receipts', false)
on conflict (id) do nothing;

-- Each object path is "<user_id>/...". Owners only; admins read everything.
create policy "own files read" on storage.objects for select
  using (bucket_id in ('source-videos','renders','receipts')
         and (auth.uid()::text = (storage.foldername(name))[1] or public.is_admin()));

create policy "own files write" on storage.objects for insert
  with check (bucket_id in ('source-videos','renders','receipts')
              and auth.uid()::text = (storage.foldername(name))[1]);

create policy "own files delete" on storage.objects for delete
  using (bucket_id in ('source-videos','renders','receipts')
         and auth.uid()::text = (storage.foldername(name))[1]);

-- ------------------------------------------------------------------ seeds ---
insert into public.plans (code, name, tagline, description, price_inr, duration_hours, quota_total, daily_limit, unlimited, sort_order)
values
  ('daily',   'Daily ₹1',     'Try one edit, today',              '1 video edit for one day. Daily quota resets at midnight IST.', 1,   24,     1,    1,    false, 10),
  ('weekly',  'Weekly ₹7',    'A week of consistent shorts',       '9 video edits total, valid for 7 days.',                        7,   168,    9,    null, false, 20),
  ('monthly', 'Monthly ₹27',  'Best for daily creators',           '30 video edits total, valid for 30 days.',                      27,  720,    30,   null, false, 30),
  ('unlimited','Unlimited ₹199','For agencies and high-volume channels','Unlimited video jobs for 30 days, subject to fair-use limits.', 199, 720, null, null, true,  40)
on conflict (code) do nothing;

insert into public.app_settings (key, value_json) values
  ('intended_admin_email', '"radhirkamala@gmail.com"'::jsonb),
  ('upi', '{"upi_id":"","payee_name":"","note":"","qr_path":null}'::jsonb),
  ('credits_per_source_job', '1'::jsonb),
  ('max_variations_per_job', '4'::jsonb),
  ('fair_use_daily_limit', '12'::jsonb),
  ('ai_plan_required', 'true'::jsonb),
  ('worker_paused', 'false'::jsonb)
on conflict (key) do nothing;
