import { z } from 'zod';

/**
 * Env validation covers runtime configuration knobs only.
 * `APP_SECRET` and `ADMIN_PASSWORD` are managed exclusively by
 * `lib/secrets-store.ts` (`DATA_DIR/secrets.json`) — they never appear
 * here, never get read via `process.env` after first boot, and the
 * Edge + Node code paths both reach into `secrets-store.getAppSecret()`
 * directly. Keeping `APP_SECRET` out of this schema closes the
 * worker-pool race that previously caused cold-worker 500s.
 *
 * `APP_SECRET` is still accepted as a *bootstrap* env override —
 * `secrets-store` reads `process.env.APP_SECRET` once at first boot
 * and copies any 32-byte value into `secrets.json`.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATA_DIR: z.string().default('./data'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  PORT: z.coerce.number().int().positive().default(3000),
  ENABLE_CHAT_TEST: z
    .enum(['0', '1'])
    .default('0')
    .transform((v) => v === '1'),
  AUTO_REFRESH_SECONDS: z.coerce.number().int().positive().default(60),
  PING_CONCURRENCY: z.coerce.number().int().positive().default(5),
  PING_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  /**
   * Default sweep interval (seconds) for the server-side ping scheduler
   * booted by `instrumentation.ts`.
   */
  PING_DEFAULT_INTERVAL_SECONDS: z.coerce.number().int().positive().default(60),
  /**
   * Toggle for the server-side cron scheduler. Set to `0` to keep the
   * legacy client-driven auto-ping behaviour intact.
   */
  SERVER_SCHEDULER_ENABLED: z
    .enum(['0', '1'])
    .default('1')
    .transform((v) => v === '1'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

let cached: AppEnv | null = null;

export function env(): AppEnv {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  • ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function __setEnvForTesting(next: Partial<AppEnv>) {
  cached = { ...env(), ...next } as AppEnv;
}
