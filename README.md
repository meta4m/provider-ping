# provider-ping

**v1.0.0** — Single-admin, self-hosted dashboard for monitoring LLM / inference provider uptime and surface area.

A snappy, single-admin, self-hosted webapp that monitors every LLM / inference provider you configure. Pings their health endpoints on a schedule, shows a green/red status, renders latency sparklines + 24-hour uptime %, lists the models each provider serves, and surfaces balance for the providers that expose it. Designed to run on a single VPS or a small home server with **no external services required** — no Postgres, no Redis, no cloud account.

`provider-ping` keeps all secrets at rest encrypted with libsodium
XChaCha20-Poly1305, plus a per-install salt. There's nothing to
configure on first boot beyond picking an admin password.

> **A note about this project** — provider-ping v1 was built end-to-end by the **MiniMax M3** model inside [FreeBuff](https://freebuff.com/get-started?ref=ref-a58644d5-76c8-4525-9960-025e356765cc&referrer=Irfan+Ullah), a free open-source CLI coding agent with several models to choose from. Use [my referral link](https://freebuff.com/get-started?ref=ref-a58644d5-76c8-4525-9960-025e356765cc&referrer=Irfan+Ullah) to register, it grants me free access to GLM 5.2. Report any issues, bugs, or feature requests to iullah@gmail.com — or simply open a new issue in this repo. I'll try my best to get to it as soon as possible.

![stack](https://img.shields.io/badge/Next.js-16-black)
![react](https://img.shields.io/badge/React-19-blue)
![tailwind](https://img.shields.io/badge/Tailwind-v4-38bdf8)
![shadcn](https://img.shields.io/badge/shadcn--ui-pink)
![encryption](https://img.shields.io/badge/libsodium-XChaCha20--Poly1305-green)

---

## Table of contents
- [Features](#features)
- [Requirements](#requirements)
- [Local install](#local-install)
  - [Option A — `pnpm dev` (zero env)](#option-a--pnpm-dev-zero-env)
  - [Option B — production build](#option-b--pnpm-build--pnpm-start-production)
- [Docker install](#docker-install)
- [First-run setup flow](#first-run-setup-flow)
- [Environment variables](#environment-variables)
- [Security model](#security-model)
- [Upgrading / rotating credentials](#upgrading--rotating-credentials)
- [Architecture](#architecture)
- [Supported providers](#supported-providers)
- [Roadmap (v2+)](#roadmap-v2)
- [License](#license)

---

## Features

- **Single-admin, self-hosted** — one process, one admin, one data directory. No external database, no cloud account.
- **15+ prebuilt providers** in the seed list — OpenAI, Groq, Mistral, Together, OpenRouter, DeepSeek, Cohere, xAI, Fireworks, Perplexity, Anthropic, Google Gemini, Replicate, Ollama, vLLM, plus a Custom OpenAI-compat slot.
- **Scheduled + manual pings** — every 60 s on the dashboard, plus a *Ping all* button. Server-side scheduler (`instrumentation.ts`) also runs a cron sweep.
- **Animated status dots** with last HTTP status, latency, and 24h uptime %.
- **Latency sparklines** — last 30 pings per provider rendered inline with Framer Motion.
- **Models list** per provider — host is auto-detected from the Base URL; the live list pulls categories (Gemini `supportedMethods`, Ollama parameter-size, OpenRouter context window, etc.).
- **Balance / credits** for providers that expose them (OpenAI, OpenRouter, Together, Replicate).
- **Encrypted at rest** — libsodium XChaCha20-Poly1305 (secretbox) over `providers.json` with a per-install salt.
- **First-run /setup flow** — the app generates its own `APP_SECRET` and stores your scrypt-hashed admin password under `DATA_DIR/secrets.json` (chmod 600).
- **Single-admin auth** — scrypt-hashed password + jose JWT in an HttpOnly cookie.
- **Docker-friendly** — multi-stage `Dockerfile`, non-root image, healthcheck + compose file.
- **Snappy UI** — shadcn/ui + Tailwind v4 + Framer Motion + TanStack Query polling + `react-window`-ready DOM shape.

---

## Requirements

- **Node.js** ≥ 22 (we test on `node:22-alpine`)
- **pnpm** ≥ 9 (we ship `pnpm-lock.yaml`; `corepack enable` pin is automatic)
- **Git** (for cloning the source)
- For Docker deployment: **Docker** ≥ 24 with **Compose v2** (`docker compose` plugin, not the standalone `docker-compose` binary)

That's it. No database, no Redis, no third-party auth, no cloud account.

---

## Local install

### Option A — `pnpm dev` (zero env)

```bash
# 1. Clone the repo
git clone https://github.com/meta4m/provider-ping.git
cd provider-ping

# 2. Install deps via pnpm (corepack will pin the right pnpm version)
corepack enable
pnpm install

# 3. Boot in dev mode — no env required on first run
pnpm dev
# → http://localhost:3000  (auto-redirects you to /setup)
```

Open `http://localhost:3000`. The app will:

1. Notice there's no `data/secrets.json` and auto-generate a 32-byte `APP_SECRET` (persisted with `chmod 600`).
2. Redirect you to `/setup` to pick the admin password.
3. Persist the scrypt-hashed password to `data/secrets.json`.
4. Issue a JWT session cookie and land you on the dashboard.

### Option B — `pnpm build` + `pnpm start` (production)

```bash
git clone https://github.com/meta4m/provider-ping.git
cd provider-ping
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm start
# → http://localhost:3000
```

This produces a production-optimized `.next/` build. Pair it with a process
supervisor (pm2 / systemd / runit) to keep it running.

### Optional: bring your own `APP_SECRET`

If you'd rather not let the app auto-generate the signing key:

```bash
cp .env.example .env
echo APP_SECRET="$(openssl rand -hex 32)" >> .env
```

`APP_SECRET` is read **only at first boot**. Once `data/secrets.json`
exists, its value wins on every restart. Rotating it later has the same
effect as resetting the install (see *Upgrading / rotating credentials*
below).

---

## Docker install

```bash
git clone https://github.com/meta4m/provider-ping.git
cd provider-ping
cp .env.example .env
# (Optional) edit .env

docker compose up -d --build
# → http://localhost:3000
# Data persists in the named Docker volume `pp-data`.
```

The compose file runs as a non-root user (uid 1001) with a `HEALTHCHECK`
that hits `/login` every 30 s. Stop with `docker compose down`. Tail
logs with `docker compose logs -f provider-ping`.

---

## First-run setup flow

1. Open `http://localhost:3000` (or your reverse proxy URL).
2. Cookies are missing and no admin password exists, so the page
   redirects to `/setup`.
3. Pick a password (8+ characters). Click **Set password**.
4. The app writes the scrypt hash to `data/secrets.json` and issues
   a session JWT cookie. You're redirected to the dashboard.
5. From the dashboard:
   - Click **Add provider** to add your first inference endpoint.
     The provider host is auto-detected from the Base URL.
   - Click the **Models** pill to fetch the live model list.
   - Click the **⋯ (more actions)** menu to edit or delete.
   - Toggle **Auto-ping** in the header to start a 60-second sweep.

---

## Environment variables

Every variable below is optional. The app works with an empty `.env`
(`DATA_DIR=/app/data` by default in production; `./data` in dev).
Common knobs:

| Variable | Default | Notes |
|---|---|---|
| `DATA_DIR` | `./data` | Holds `providers.json` (encrypted) and `secrets.json` (chmod 600). |
| `PORT` | `3000` | Bound by `next start`. |
| `LOG_LEVEL` | `info` | One of `debug`, `info`, `warn`, `error`. |
| `AUTO_REFRESH_SECONDS` | `60` | Dashboard auto-refresh cadence. |
| `PING_CONCURRENCY` | `5` | Max parallel provider pings during a *Ping all* sweep. |
| `PING_TIMEOUT_MS` | `15000` | Per-request timeout against any provider endpoint. |
| `PING_DEFAULT_INTERVAL_SECONDS` | `60` | Server-side scheduler cadence (if enabled). |
| `SERVER_SCHEDULER_ENABLED` | `1` | Set to `0` to keep the legacy client-driven auto-ping only. |
| `ENABLE_CHAT_TEST` | `0` | Reserved for v2 streaming proxy; do not enable in v1. |

`APP_SECRET` and `ADMIN_PASSWORD` are **not** env vars in v1 — they live
exclusively in `data/secrets.json`. The schema deliberately excludes
them from `process.env` post first-boot to close a worker-pool race
that caused cold-worker 500s in earlier versions.

---

## Security model

- **Encryption at rest** — every provider API key is encrypted with
  XChaCha20-Poly1305 (libsodium secretbox). The 32-byte cryptographic
  key is derived from `APP_SECRET` via scrypt + a per-install salt
  persisted inside `providers.json`.
- **Auth credential storage** — the admin password is stored as a scrypt
  verifier (OWASP 2024: `N=131072, r=8, p=1`, `keylen=64`) in
  `DATA_DIR/secrets.json` (chmod 600). Same file holds `APP_SECRET`.
  Same directory is chmod 700.
- **Network surface** — a single `next start` process binds the
  dashboard. API routes never echo full API keys — only the opaque
  fingerprint (8-hex chars from libsodium's BLAKE2b) plus a per-provider
  visual hint.
- **Edge/Node isolation** — the JWT signing path lives in
  `lib/auth.ts` and imports only `jose` and the cookie name; the Edge
  middleware never touches Node-only modules. The Node-only session
  helpers + scrypt hash live in `lib/auth.server.ts` — the
  `.server.ts` suffix is the Next.js convention that prevents the
  file from ever being bundled into any Edge runtime.
- **Defense in depth** — pair full-disk encryption (LUKS) on the host
  VPS with `chmod 600 DATA_DIR/`. The trade-off is unavoidable — any
  in-process secret is theoretically readable by anyone with
  file-system access; defense in depth stops casual snooping via
  backups, container compromise, and shared-storage mistakes.

---

## Upgrading / rotating credentials

```bash
# 1. Wipe auth state — next boot will offer /setup again
rm data/secrets.json

# 2. Wipe everything — providers.json + secrets.json bootstrap from data/seed.json
rm data/providers.json data/secrets.json

# 3. Pre-hash a password (use this when restoring from backup, or when you
#    want to ship an admin password hash without plaintext):
node scripts/admin-set-password.mjs
# → prints the scrypt hash; copy into data/secrets.json under the
#   `adminHash` field with `chmod 600`.
```

The verifier format is explicit on disk — you can lift the `adminHash`
line from one install and drop it into another with no UI work.

---

## Architecture

```
app/                        Next.js App Router
  api/                      REST endpoints (auth, providers CRUD, ping/models/balance, scheduler)
  setup/                    First-run /setup (sets admin password)
  login/                    Single-admin login page
  page.tsx                  Dashboard
components/
  providers/                React Query client wrapper
  auth/                     Login form + setup form
  dashboard/                status-dot, sparkline, cards, dialogs, header
data/
  seed.json + seed-source.ts           Prebuilt editable provider list
  providers.json (gitignored)          Encrypted runtime store
  secrets.json (gitignored)            APP_SECRET + scrypt-hashed admin password
  pings/ (gitignored)                  Per-provider JSONL ping log
instrumentation.ts          Boot hook: Node-only secrets store → in-memory cache
lib/                        env, crypto, storage, auth, auth.server,
                            scheduler, secrets-store, providers/*
middleware.ts               JWT-cookie auth gate (Edge-safe)
scripts/                    admin-set-password.mjs (pre-hash helper)
```

### Edge vs Node runtime split

- **`lib/auth.ts`** — Edge-safe. Imports only `jose` and exports the
  `SESSION_COOKIE` constant + `issueSessionJwt` / `verifySessionJwt`
  helpers. Imported by `middleware.ts` and any Edge-bundled module.
- **`lib/auth.server.ts`** — Node-only. Imports `node:crypto`,
  `next/headers`, `next/navigation`, `next/server`, and the
  `secrets-store`. Exports `requireSessionForPage`, `checkApiAuth`,
  `redirectIfAuthenticated`, `hashAdminPassword`,
  `verifyAdminPassword`. The `.server.ts` suffix means the file
  physically cannot be bundled into Edge runtime code paths —
  accidental import in `middleware.ts` fails the build before
  anything can crash at runtime.

---

## Supported providers

OpenAI · Groq · Mistral · Together AI · OpenRouter · DeepSeek · Cohere ·
xAI (Grok) · Fireworks AI · Perplexity · Anthropic · Google Gemini ·
Replicate · Ollama (local) · vLLM (local) · Custom OpenAI-compat.

Each one routes through `lib/providers/registry.ts`, which picks a
bespoke provider class (AnthropicProvider, GeminiProvider,
ReplicateProvider, OllamaProvider) for the four special-cased hosts
with non-OpenAI shapes, and falls back to `OpenAICompatProvider` for
everything else.

---

## Roadmap (v2+)

- **v2 chat-test** — stream a custom prompt per model via Vercel AI SDK
  so you can probe a model's behaviour without leaving the dashboard.
- **v2 history UI** — graph the disk-persisted ping history past 24h.
  v1 already writes every ping to disk via `appendPingJsonl` in
  `lib/storage.ts`; v2 adds the time-series graph UI on top so you
  can see >24h trends at a glance.
- **v2 webhooks** — alert on provider outage via Slack / Discord /
  generic webhook.
- **v2 auto-derive kinds** — aggregate per-model `aiCategory` from the
  live model list into a server-derived `kinds` field, surfaced as
  capability pills on the dashboard card.
- **v2 multi-user** — optional second admin tier (still single-host,
  no DB).

---

## License

MIT.
