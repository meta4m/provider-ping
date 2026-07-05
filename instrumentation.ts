/**
 * Next.js instrumentation hook — runs once when the server boots.
 *
 * Responsibilities (Node runtime only):
 *   1. Initialize `DATA_DIR/secrets.json` if missing — this generates
 *      (or copies from `APP_SECRET` env override) the JWT signing key
 *      and the admin password placeholder. After this returns, the
 *      Node runtime reads `APP_SECRET` exclusively from secrets-store's
 *      in-memory cache; nobody reads `process.env.APP_SECRET` again.
 *   2. Boot the server-side cron ping scheduler. No-op when
 *      `SERVER_SCHEDULER_ENABLED=0`.
 *
 * `process.env.APP_SECRET` is NOT mirrored anywhere. The Edge
 * middleware is now presence-only; storage and auth both reach into
 * `secrets-store.getAppSecret()` directly. Removing the mirror closes
 * the worker-pool race that previously caused the dashboard to crash
 * with "APP_SECRET is not set" on cold workers.
 *
 * Edge runtime can't reach `node:fs`, so we early-return for
 * `NEXT_RUNTIME !== 'nodejs'`. Anything that *needs* secrets.json must
 * also gate on `NEXT_RUNTIME === 'nodejs'`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== 'nodejs') {
    return;
  }

  const { loadSecrets } = await import('./lib/secrets-store');
  await loadSecrets();

  const { startScheduler } = await import('./lib/server-scheduler');
  startScheduler();
}
