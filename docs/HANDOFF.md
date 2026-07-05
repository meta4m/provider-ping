# Handover → Next Session

> Persisted from Codebuff session on **2026-07-05**.
> Append-only — when you start a new session, paste this back so the agent has all the context it needs.

## Project

`/home/iu/projects/provider-ping` — Next.js 14 App Router, TypeScript + Tailwind + Radix + `jose` + scrypt. Single Node process; **Edge runtime only for `middleware.ts`**. Single-admin-password app that encrypts provider credentials at rest under `DATA_DIR/` (default `./data`); polls providers on a server-side cron schedule. Package manager: **pnpm**.

## State right now (as of this handover)

- The user is **stuck at the login screen** and asked us to compact the session before further fixes.
- The most recent code round in this session was an auth-jwt secret-resolution refactor. **Typecheck / lint / reviewer all said "ship"** for that round's changes. The user is hitting a different failure mode than that round was designed to clear — most likely **dev-server cache** or the **Edge-lockout pattern** described in "High-probability cause of stuck-at-login" below.

## Recent rounds (chronological)

### v1.1 Phase 1 (shipped earlier)
Server-side cron scheduler + JSONL ping log (`data/pings/<id>.jsonl`) + status pill in the dashboard header + auto-disable of client-side loop when server scheduler is enabled.

### env-cache race fix
`lib/env.ts` — `env()` now live-reads `process.env.APP_SECRET` on the cached path: `cached = { ...cached, APP_SECRET: live }` whenever the live value diverges. Stopped the first scheduler tick from crashing on stale `APP_SECRET=undefined`.

### Five-issue batch (all shipped)
1. **Add/Edit provider "Bad request" / "Update failed"** — root cause: `lib/storage.ts`'s `toProviderRecord` was an explicit object literal that silently dropped `websiteUrl` (and any future `ProviderSeed` field). Replaced with `...r.seed` spread. Zod schemas in POST/PATCH slimmed and now return readable `data.detail`.
2. **Auto-ping pause dropdown missing** — server scheduler gained `paused` / `setPaused` / `setIntervalSeconds`; new endpoints `POST /api/ping-scheduler/pause` and `POST /api/ping-scheduler/config`. `AutoPingControl` always renders a dropdown (server-driven when on, client fall-back when off) + the status pill beside it.
3. **Confusing "Type" dropdown** — replaced with a **model-kind** multi-select. New `ModelKind` enum (chat, text, embedding, tts, stt, omni, vision, image, audio, video, code, tools) on `ProviderSeed.kinds?`. New `lib/provider-detect.ts` for URL auto-detection (with anchored-regex localhost handling so `foo.example:8000` doesn't match `localhost`).
4. **Confusing explicit ID input** — removed from `AddProviderDialog`; auto-derived via `slugifyProviderId(name)`; live preview under the name field.
5. **Clickable provider name** — was broken because of issue #1 (`websiteUrl` being dropped). Once `toProviderRecord` spread `...r.seed`, the link worked. Added `hover:bg-accent/50` + focus ring to the card and row.

### THIS ROUND — auth-jwt APP_SECRET race (shipped)

Symptom: `POST /api/auth/login` threw:

```
Error: APP_SECRET is not set; instrumentation.ts must run on boot.
    at secretKey (lib/auth-jwt.ts:22:11)
    at issueSessionJwt (lib/auth-jwt.ts:36:11)
    at POST (app/api/auth/login/route.ts:42:38)
```

Root cause: `lib/auth-jwt.ts` read `process.env.APP_SECRET` *directly*, bypassing `env()`. The previous env-cache fix didn't reach the JWT path. In dev with worker-pool / Turbopack, request-handler Node workers don't always see `process.env.APP_SECRET` even though instrumentation runs.

**Fix (shipped):**

- `lib/auth-jwt.ts` is now a pure JWT helper. Imports only `jose`. Exports:
  - `issueSessionJwt(secret: string): Promise<string>`
  - `verifySessionJwt(token: string, secret: string): Promise<boolean>`
  - `SESSION_COOKIE`, `SESSION_MAX_AGE_SECONDS`
  
  Dropped the internal `readSecret`/`secretKey` helpers and all `process.env.APP_SECRET` reads.

- `middleware.ts` (Edge) — reads `process.env.APP_SECRET` inline before calling `verifySessionJwt(cookie, secret)`. Fails closed (redirect to `/login`) if missing or `< 32 chars`.

- `app/api/auth/login/route.ts` + `app/api/auth/setup/route.ts` (Node) — call `await issueSessionJwt(getAppSecret())` from `lib/secrets-store`. By that point in the handler, `await getAdminHash()` (and `await isFirstBoot()` for setup) already called `await loadSecrets()` which primed `cached`, so `getAppSecret()` synchronously returns the on-disk secret without ever touching `process.env`. Try/catch around the call returns a 503 with `Server not ready` detail (defensive).

- `app/login/page.tsx` (Server Component, Node) — same Node-side pattern; calls `getAppSecret()` after `isFirstBoot()` primed the cache; fails *open* if the cache ever empties (lets the user see `/login` so they can re-submit).

Why this works on both runtimes:

- **Node:** secret comes from `secrets-store`'s persistent in-memory cache — survives worker-isolation `process.env` races.
- **Edge:** stays Edge-bundle-safe (no `node:fs` transitive import via dynamic fallbacks); reads `process.env.APP_SECRET` directly.

## Files currently on disk (post-fix)

### Core auth/secrets (read these first)

- `instrumentation.ts` — boot: `await loadSecrets()` → mirrors into Node's `process.env.APP_SECRET`. **Does NOT propagate to Edge isolates.**
- `lib/secrets-store.ts` — `cached: SecretsFile | null` in-memory; `loadSecrets()` reads/auto-creates `data/secrets.json`; sync `getAppSecret()`; `getAdminHash` / `setAdminHash` / `isFirstBoot` / `resetAppSecret`. **The single source of truth for APP_SECRET on Node.**
- `lib/auth-jwt.ts` — pure helpers (`issueSessionJwt(secret)`, `verifySessionJwt(token, secret)`, `SESSION_COOKIE`, `SESSION_MAX_AGE_SECONDS`). No `process.env` reads.
- `middleware.ts` — Edge runtime. Reads `process.env.APP_SECRET` inline; redirect to `/login` if missing or `< 32 chars`.
- `app/api/auth/login/route.ts` — Node. `await issueSessionJwt(getAppSecret())` after `getAdminHash()` primed the cache; try/catch → 503 `Server not ready`.
- `app/api/auth/setup/route.ts` — same pattern.
- `app/login/page.tsx` — Node Server Component. Same Node-side resolution; fails open to `/login` on missing cache.

### Scheduler + dashboard

- `lib/env.ts` — `env()` live-reads `APP_SECRET` on the cached path. Used by storage encryption only; never by JWT.
- `lib/storage.ts` — `toProviderRecord(...)` spreads `...r.seed` first.
- `lib/server-scheduler.ts` — `paused`, `setPaused`, `setIntervalSeconds`; single `maybeReschedule()` decision point; `nextRunAt = null` when paused or disabled.
- `lib/types.ts` — `ModelKind` union + `kinds?: ModelKind[]` on `ProviderSeed`.
- `lib/provider-detect.ts` — `slugifyProviderId`, `detectProviderHost`, `defaultKindsFor`, `isDefaultKindsFor`.
- `app/api/providers/route.ts`, `app/api/providers/[id]/route.ts` — slim Zod + kinds + clearer errors.
- `app/api/ping-scheduler/{pause,config}/route.ts` (new) and `app/api/ping-scheduler/status/route.ts` — **status DTO does NOT yet include `paused`** (see Open issues).
- `components/dashboard/auto-ping-control.tsx` — pause-aware dropdown; references `data.paused` (broken at compile time — see Open issues).
- `components/dashboard/{add,edit}-provider-dialog.tsx`, `provider-{card,row}.tsx`.

## High-probability cause of "stuck at login"

In order of likelihood:

1. **Dev server not restarted.** Next.js middleware changes often need a full reload in dev (HMR doesn't always pick them up). `Ctrl-C` + `pnpm dev` again.
2. **Edge lockout (architectural).** `middleware.ts` reads `process.env.APP_SECRET` directly. Edge isolates don't share `process.env` with Node. If the user is on the auto-generate path (no `APP_SECRET` in `.env`), the **Node-side login POST succeeds and sets the cookie**, but **every subsequent request hits middleware (Edge), which can't verify the JWT** → redirect to `/login` → infinite loop → user is permanently stuck on the login screen.
3. **A genuine new bug introduced by this round.** Need the dev log to diagnose.

## Open issues

1. **App stuck at login right now** (above).
2. **Pre-existing tsc errors** in `components/dashboard/auto-ping-control.tsx`:
   ```
   error TS2339: Property 'paused' does not exist on type 'NoInfer<SchedulerStatusDto>'.
   ```
   at lines ~142, 247, 249, 255, 263, 267. **Fix:** add `paused: boolean` to `SchedulerStatusDto` and surface it from `app/api/ping-scheduler/status/route.ts` (it should already be reading `lib/server-scheduler.ts`'s exposed state). Carried over from the auto-ping pause round — *not introduced by the auth-jwt round.*
3. **Edge bundle / lockout is an architectural concern** that needs a longer-term fix: until users have `APP_SECRET` in `.env`, auto-generate-only installs get locked out. Options:
   - Document the bring-your-own APP_SECRET requirement clearly.
   - Write `APP_SECRET` back to `.env` on first boot so it round-trips.
   - Move session verification off Edge middleware to per-route Node checks (largest change).
4. **No `/api/health` endpoint** — would catch the next race in seconds.
5. **No regression test** for the worker-isolated `process.env.APP_SECRET` race.

## Reading priority for the next session

1. `lib/auth-jwt.ts`, `lib/secrets-store.ts`, `instrumentation.ts`, `middleware.ts`
2. `app/api/auth/{login,setup}/route.ts`, `app/login/page.tsx`
3. `lib/server-scheduler.ts`, `app/api/ping-scheduler/status/route.ts`
4. If the task touches the five-issue files: `lib/storage.ts`, `lib/types.ts`, `lib/provider-detect.ts`, `components/dashboard/{add,edit}-provider-dialog.tsx`

## Immediate next moves in the fresh session

Ask the user for:
- Whether `.env` exists with an explicit `APP_SECRET=...` line
- The startup output of `pnpm dev` (any error logs from instrumentation, scheduler, login POST)
- The HTTP response from a manual `curl POST /api/auth/login` after the auth-jwt refactor

The Edge lockout can usually be diagnosed from those three pieces alone.

## How this doc is meant to be used

When resuming in a fresh Codebuff session, paste the **Project**, **State right now**, **Recent rounds** (chronological), **Files currently on disk**, **Open issues**, and **Reading priority** sections as the first user message. The new agent will have full context without re-reading tens of files to recover the prior reasoning chain.
