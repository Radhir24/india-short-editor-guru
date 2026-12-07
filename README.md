# India Short Editor Guru

AI-assisted short-video editing studio with UPI plan subscriptions, built as a working full-stack
TypeScript app (not a mockup). Upload a source video, describe the edit, and the app produces a
structured AI editing plan which an FFmpeg worker renders into real MP4 files.

---

## What actually works

| Area | Status |
| --- | --- |
| Auth (signup, login, sessions, verification, roles) | Working — scrypt password hashing, httpOnly session cookies, server-verified roles |
| One lifetime free edit | Working — enforced in `server/entitlements.ts`, refunded automatically if a job cannot render |
| Plans (₹1 / ₹7 / ₹27 / ₹199), validity, quotas, IST resets | Working — daily/weekly/monthly totals, fair-use cap for Unlimited |
| Payment submission (12-digit UTR, duplicate-proof, screenshot) | Working — plan price validated server-side; quota stays locked until approval |
| Admin approval / rejection with reason + audit + notification | Working |
| Upload + preview + progress | Working — type/size/duration validated server-side too |
| AI editing plan (OpenAI primary, Gemini fallback) | Working adapter, validated schema, retry caps, timeouts, sanitized provider logs |
| FFmpeg rendering (crop, grade, ASS captions, N versions) | Working — verified end-to-end producing 1080×1920 H.264/AAC files |
| Output preview + signed download links | Working — HMAC-signed, expiring, ownership-bound |
| “Processing setup required” path | Working — job retained, credit refunded, no fake output |
| Supabase/Postgres + RLS | Migration included (`supabase/migrations/0001_init.sql`); this deployment runs the local SQLite runtime |

Not included by design: no payment gateway, no auto-charge, no public API-key UI, no fabricated
UPI IDs/QRs, no invented outputs or admin passwords.

---

## Stack

**Lovable-style full-stack TypeScript** — React 18 + Vite + TypeScript + Tailwind CSS (dark-first,
mobile-first), Express API, Zod validation, `node:sqlite` for the local runtime, Postgres/Supabase +
RLS for the hosted path. FFmpeg does all real media work.

> Note: this workspace has no Supabase project or Postgres server, so the running app uses the
> equivalent local schema with the same tables/constraints and server-enforced ownership. Swapping to
> Supabase means applying `supabase/migrations/0001_init.sql`, pointing the API at it, and replacing
> `server/storage.ts` with Supabase Storage signed URLs. Ownership/role rules are already mirrored.

## Run locally

```bash
npm install
cp .env.example .env          # then generate SESSION_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
npm run dev                   # API on :8787, Vite on :3001 (proxying /api)
```

Open http://localhost:3001. The database (`data/app.sqlite`), plans and settings are created and
seeded on first boot. `npm run migrate` applies the schema manually if needed.

Production build: `npm run build` then `npm start` (Express serves `dist/`).

## External setup dependencies (nothing here is faked)

1. **FFmpeg** — required for real renders.
   `FFMPEG_PATH=/usr/bin/ffmpeg` or install it in `PATH`. Without it, jobs are saved as
   *processing setup required* and the credit is refunded. Verified with FFmpeg 7.0.2.
2. **AI provider keys** — server environment only, never in the database or browser:
   `OPENAI_API_KEY` (primary) and optionally `GEMINI_API_KEY` (fallback). Set them in `.env`, restart
   the API, then check **Admin → Settings → AI providers** (presence + optional live probe, no key
   values ever returned).
   `OPENAI_BASE_URL` / `GEMINI_BASE_URL` are supported for proxies or self-hosted gateways.
3. **Admin account** — the intended operator identity is seeded as `INTENDED_ADMIN_EMAIL`
   (`radhirkamala@gmail.com`). There is **no default password**. To activate admin:
   1. Sign up with exactly that email.
   2. Verify the email. Email delivery is not configured (`SMTP_URL` unset), so the one-time link is
      shown to the signed-in account owner on `/verify-email` (and in Profile). Set `SMTP_URL` to
      deliver real emails instead.
   3. The role is promoted server-side only after verification, and the promotion is audited.
   The allowlist can be changed later in **Admin → Settings** (still requires verification).
4. **UPI QR & UPI ID** — the app never invents payment details. Until an admin saves a UPI ID and
   uploads a QR in **Admin → Settings**, the payment page shows a reserved placeholder and blocks
   payment submissions with a clear message.

## How the money/credit flow works

```
signup ──▶ 1 lifetime free credit
            │
job submitted (server checks entitlement, then charges exactly once)
            │
            ├─ free credit available ──▶ charge free credit
            ├─ active plan with quota ──▶ charge plan credit
            └─ none ───────────────────▶ 402, job not created

UPI payment ──▶ payment_requests(status=pending, unique 12-digit UTR)
            │
            ├─ admin approve ──▶ subscription active from approval time + quota + usage ledger + audit + notification
            └─ admin reject  ──▶ reason required + notification + audit (no quota)
```

- A **video** = one submitted source editing job. `credits_per_source_job` (default 1) is
  admin-configurable, as is the max output versions per job (default 4).
- Daily windows use **Asia/Kolkata** calendar dates (`server/db.ts: istDate`).
- Weekly/monthly quotas are totals inside the plan validity window.
- Unlimited (₹199) is capped by `fair_use_daily_limit` (default 12/day).
- Jobs that end `failed` or `awaiting_setup` are refunded via the `usage_ledger` (idempotent).

## Rendering pipeline

```
upload (streamed, owner-scoped)
  → ffmpeg probe (duration/resolution; rejects unreadable or too-long media)
  → 3 sampled frames + metadata → OpenAI JSON plan (Gemini fallback) → Zod validated
  → per variation: cut from plan, crop to aspect, eq/grade by intensity,
    ASS captions (exact PlayRes, chosen font/size/colours/position, karaoke word highlight)
  → libx264 + AAC + faststart → output row only when the file exists on disk
```

If a provider fails after its retry cap, a deterministic built-in plan is used and the job notes say
so. If no provider is configured at all (and `ai_plan_required` is on), the job becomes
`awaiting_setup` and is refunded instead of pretending to succeed.

Subtitle fonts (Poppins, Montserrat, Roboto, Bebas Neue, OFL licensed) are bundled in
`server/assets/fonts`, and the worker generates a minimal fontconfig at runtime so captions work on
servers with no system fonts.

## Security model

- Sessions: random token, hashed in DB, httpOnly + SameSite=Lax cookie, 30-day expiry; scrypt.
- Roles come from the database on every admin request (`requireAdmin`), never from client input.
- Every user/upload/job/output/payment query is scoped by `user_id` in SQL.
- Media is served through HMAC-signed, expiring URLs bound to the owner; tampering returns 403.
- Payment UTRs are `CHECK (length = 12 AND digits)` and `UNIQUE`.
- Admin actions (approve, reject, grant, cancel, role change, retry, settings) write `admin_audit_log`.
- Provider logs store status/latency/error codes with secrets redacted; keys are never returned by any
  endpoint or written to the database.
- Rate limits on signup, login, uploads, jobs and payment submissions; same-origin check on mutations.
- RLS policies (Postgres path) are in `supabase/migrations/0001_init.sql`.

## Pages

Public: `/`, `/pricing`, `/login`, `/signup`, `/verify-email`
Creator: `/app` (dashboard), `/app/new` (upload), `/app/edit/:videoId` (settings), `/app/jobs`,
`/app/jobs/:id` (progress + plan + output preview/download), `/app/payments`, `/app/profile`
Admin: `/admin` (overview + setup checklist), `/admin/payments`, `/admin/users`, `/admin/jobs`
(jobs, usage ledger, provider logs, audit), `/admin/settings` (UPI + QR upload, plans, policy,
provider status, FFmpeg status, admin identity)

## Verified in this workspace

An automated end-to-end pass against the running API (mock OpenAI endpoint, real FFmpeg 7.0.2)
checked 39 assertions: admin bootstrap via verified allowlist, non-admin rejection, UPI gating,
upload → plan → 2 rendered variations, signed-URL access and tamper rejection, free-credit
exhaustion, second-job 402, UTR validation/duplicate rejection, approval activating a 9-credit plan,
notifications, audit entries, and secret-free provider logs. UI was built and type-checked; the
browser flows were not clicked through in this environment.

## Known limitations

- Subtitle burn-in uses caption lines from the editing plan; there is no speech-to-text transcript
  (deliberately not faked). Long podcasts should be trimmed to ≤3 minutes before upload.
- Rendering is an in-process queue (concurrency via `RENDER_CONCURRENCY`); move it to a separate
  worker process/container for horizontal scale.
- Email delivery uses `SMTP_URL` + `MAIL_FROM`; if unset or the send fails, verification links are shown in-app to the owner only.
- Supabase Storage/RLS is provided as a migration, not wired to the running SQLite runtime.

---

## Editing brain, style packs & multilingual captions (v2)

### Pre-installed editing knowledge
`server/editing/knowledge.ts` ships editing craft rather than relying on the model's memory:
platform safe areas, retention rules, and a per-category playbook (hook type, pacing, cut rhythm,
caption style, audio, pitfalls). `buildEditingDoctrine()` injects it into every planning request and
also drives the renderer's caption-safe margins. No fine-tuning or extra service is needed.

### CapCut-style style packs, effects and animations
`server/editing/presets.ts` defines 10 style packs (Reel Banger, Telugu Talkies, Cinematic Vlog,
Podcast Pro, Motivational Fire, Education Clean, Gaming Hype, Travel Postcard, Documentary Calm, Auto)
plus 18 effects across Grade / Motion / Texture / Frame, and 6 caption animations (karaoke sweep, pop,
slide, fade, bold box, static). Picking a pack fills grade, effects, font, size, colours, position and
caption animation. The AI plan's grade is blended with the pack's look, and the effect chain is applied
by FFmpeg (`zoompan`, `noise`, `vignette`, `colorbalance`, `drawbox`, `fade`, `unsharp`, …).
Catalogue: `GET /api/presets`.

### Real speech-to-text captions (Telugu, Teluguish, English + 38 more)
1. Audio is extracted at 16 kHz mono.
2. OpenAI Whisper transcribes with timestamps (`/audio/transcriptions`, verbose JSON); Gemini audio is
   the fallback. Provider calls are retried, timed out and logged without secrets.
3. Lines are re-flowed into short caption chunks.
4. The chosen caption language is produced from the real transcript:
   - **తెలుగు (Telugu)** — Telugu script, rendered with bundled Noto Sans Telugu.
   - **Teluguish** — built-in phonetic Telugu→Latin transliteration (`server/ai/languages.ts`), e.g.
     “మీరు మొదటి మూడు సెకన్లలోనే” → “meeru modati moodu sekanlalonae”.
   - **English** (and 38 other languages) — translated through the same provider chain, line-count
     preserving.
   - **Auto** — keeps the detected spoken language.
5. Captions are burned as ASS with exact play resolution, safe margins, per-line script-aware fonts and
   karaoke word timing.

So captions are never invented: if transcription fails, the job notes say so and the AI's guessed
caption text is not used.

### Fonts bundled (OFL)
Poppins (Regular/SemiBold), Montserrat, Roboto, Bebas Neue, Noto Sans Telugu, Noto Sans Devanagari in
`server/assets/fonts`. The worker generates a minimal fontconfig at runtime, so captions render on
servers with no system fonts.

**FFmpeg requirement:** Telugu and other Indic scripts need an FFmpeg build with libass **and
libharfbuzz** (Debian/Ubuntu's `ffmpeg` apt package qualifies; some static builds do not and will show
Latin-only oddities). The worker detects font problems and records a note on the job instead of
pretending captions were burned.

### New environment variables
```
OPENAI_TRANSCRIBE_MODEL=whisper-1   # or any OpenAI-compatible transcription model
```
`OPENAI_API_KEY` / `GEMINI_API_KEY` enable both planning and transcription. Without them, jobs remain
`awaiting_setup` and credits are refunded.

## Deploy (permanent host)

The app is one Node service (Express + SQLite + in-process FFmpeg worker) that also serves the built
SPA. It therefore needs a container host with a **persistent disk** and at least ~1 GB RAM for FFmpeg.
Static hosting, Vercel/Netlify functions or Cloudflare Workers cannot run it.

**GitHub Pages cannot host it either, and that is the usual cause of a blank white tab.** Pages only
publishes files; it does not build them. Served from a branch it returns the raw `index.html`, whose
entry is `/src/main.tsx` — the browser refuses to execute it and `#root` stays empty. Even a prebuilt
bundle on Pages would have no API, no FFmpeg and no database, so every signup, upload and render would
fail. Use the Render Blueprint below; GitHub holds the code and Render runs it.

The `Dockerfile` is a two-stage build: stage 1 runs `npm ci` + `vite build`, stage 2 installs only
production dependencies and copies the built SPA and `server/`. It installs Debian's `ffmpeg` (libass +
HarfBuzz, so Telugu captions shape correctly). `docker-entrypoint.sh` runs as root only long enough to
`chown` a freshly mounted volume to the non-root `node` user, then drops privileges.

### What each service needs

| Setting | Required | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | **yes** | 48 random bytes, hex. The server refuses to boot without it in production. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `APP_ORIGIN` | auto | Exact public URL, no trailing slash, e.g. `https://india-short-editor-guru.fly.dev`. Used for verification links and the same-origin guard. Left unset it is taken from the host (`RENDER_EXTERNAL_URL` on Render, `https://$FLY_APP_NAME.fly.dev` on Fly); set it explicitly only for a custom domain. |
| `INTENDED_ADMIN_EMAIL` | recommended | `radhirkamala@gmail.com`. The account is promoted to admin **only** after that email registers and verifies. |
| `OPENAI_API_KEY` | for rendering | Planning + Whisper transcription. Without it jobs stop at `awaiting_setup` and credits are refunded. |
| `GEMINI_API_KEY` | optional | Fallback planner when OpenAI is unavailable. |
| `SMTP_URL` | recommended | `smtp://user:pass@smtp.example.com:587` (or `smtps://`). Sends real verification emails; without it the one-time link is shown in-app to the owner, which on a public URL means anyone could claim the admin email first. |
| `MAIL_FROM` | recommended | e.g. `India Short Editor Guru <no-reply@yourdomain.com>`. Defaults to the SMTP username. |
| `PORT` / `API_PORT` | set by host | The server binds `PORT` if present (Render), else `API_PORT` (Fly, default 8787). |
| `SQLITE_PATH` | set by image | `/data/app.sqlite` — on the volume. |
| `STORAGE_DIR` | set by image | `/data/storage` — uploads, renders, receipts, fontconfig cache. |
| `FFMPEG_PATH` | no | `ffmpeg` from the image. |
| `MAX_VIDEO_SIZE_MB`, `MAX_VIDEO_DURATION_SECONDS`, `RENDER_CONCURRENCY`, `AI_TIMEOUT_MS`, `AI_MAX_ATTEMPTS` | no | Defaults 200 MB / 180 s / 1 / 45 s / 2. |

**Volume:** mount one persistent disk at `/data` (10 GB is a comfortable start; uploads + renders live
there). Without it the SQLite database and all media are lost on every redeploy.

**Single instance only.** SQLite and the local media files live on one machine, so do not scale this
service horizontally. Keep the render queue on one process (`RENDER_CONCURRENCY` ≥ 1 is fine — they run
in-process).

### Docker (any host)
```
docker build -t iseg .
docker run -d --name iseg -p 8787:8787 -v iseg-data:/data \
  -e SESSION_SECRET=... -e APP_ORIGIN=https://your.domain \
  -e OPENAI_API_KEY=... iseg
docker logs -f iseg      # expect: [api] listening on http://0.0.0.0:8787
```
Put it behind a TLS-terminating reverse proxy (Caddy/nginx/Cloudflare) and set `APP_ORIGIN` to the
public HTTPS URL — session cookies are `Secure` in production.

### Fly.io
```
fly launch --no-deploy --copy-config --name india-short-editor-guru --region bom
fly volumes create iseg_data --size 10 --region bom
fly secrets set SESSION_SECRET=... APP_ORIGIN=https://india-short-editor-guru.fly.dev \
  OPENAI_API_KEY=... GEMINI_API_KEY=... SMTP_URL=... MAIL_FROM=...
fly deploy
fly status && fly logs
```
`fly.toml` already sets the `/data` mount, the `/api/health` check, 2 GB RAM, and 
`auto_stop_machines = false` so a machine is never suspended mid-render.

### Render
Fastest path: open <https://render.com/deploy?repo=https://github.com/Radhir24/india-short-editor-guru>
and sign in — the Blueprint is pre-filled. Or: New → Blueprint, pick this repo, Apply. Render generates `SESSION_SECRET`, creates the 10 GB `iseg-data`
disk at `/data` and only asks for the `sync: false` values (`OPENAI_API_KEY`, `GEMINI_API_KEY`,
`SMTP_URL`, `MAIL_FROM`). Disks require the Starter plan or higher. `APP_ORIGIN` is not needed: the app
uses Render's own `RENDER_EXTERNAL_URL`. First boot logs the listening port, the SQLite path and the
storage path.

### Operator activation checklist after first deploy
1. Open the URL, sign up with `INTENDED_ADMIN_EMAIL`, and verify. With `SMTP_URL` set the email arrives;
   if the send fails the one-time link is still shown in-app to that account owner (never to anyone else).
2. Admin → Settings: confirm UPI ID/QR (bundled studio QR works out of the box), plans and policy.
3. Check Admin → Settings for AI provider + FFmpeg status (shows availability only, never key values).
4. Upload a Telugu clip, pick **తెలుగు / Teluguish / English**, choose a style pack, and render.

## Studio identity, payments QR and WhatsApp support

- **UPI:** the bundled studio QR (`server/assets/upi-qr.jpg`, decoded to `8985054595@mbk` /
  "Kamala Radhir") is served at `GET /api/upi-qr` and shown on the payments page automatically.
  Admin → Settings can replace it with an upload or a different UPI ID at any time; the upload wins.
- **WhatsApp support:** every page ends with the studio footer (Made by RADHIR tech · 2026). Its
  "Chat on WhatsApp" and "Report a problem" buttons, the report button on each job page and the payment
  help button all open `wa.me/918985054595` with a prefilled message (job id, status, plan, UTR).
  Number and message templates live in `src/lib/support.ts`.
- **Cross-origin fix:** the dev proxy previously rewrote `Host` (`changeOrigin: true`), so POSTs from a
  tunnel/reverse proxy were rejected with "Cross-origin request blocked". The proxy now preserves the
  browser's host and the API also accepts a matching `X-Forwarded-Host`, so signup works behind any
  correct proxy. In production the SPA and API share one origin, so no proxy is involved.
