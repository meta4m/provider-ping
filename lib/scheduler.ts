import pLimit from 'p-limit';
import { env } from './env';
import type { BalanceInfo, ModelDescriptor } from './types';

/** Run N independent async tasks with a concurrency cap. Preserves order in output. */
export async function parallelMap<T, R>(
  inputs: T[],
  fn: (input: T, index: number) => Promise<R>,
  options: { concurrency?: number } = {}
): Promise<R[]> {
  const limit = pLimit(options.concurrency ?? env().PING_CONCURRENCY);
  return Promise.all(inputs.map((x, i) => limit(() => fn(x, i))));
}

/** Race a promise against a timeout, returning a friendly error. */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms = env().PING_TIMEOUT_MS,
  label = 'request'
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${ms}ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Tiny in-process TTL cache — used for short-lived memoization of
 * upstream calls. Lost on HMR / process restart; that's intentional —
 * the cache is just a polite throttle against the upstream provider,
 * not durable state.
 */
export class TTLCache<V> {
  private store = new Map<string, { v: V; expires: number }>();
  constructor(private defaultTtlMs: number) {}
  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expires < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.v;
  }
  set(key: string, v: V, ttlMs?: number): void {
    this.store.set(key, {
      v,
      expires: Date.now() + (ttlMs ?? this.defaultTtlMs),
    });
  }
  delete(key: string) {
    this.store.delete(key);
  }
}

export const balanceCache = new TTLCache<BalanceInfo | null>(5 * 60 * 1000);

export interface ModelsCacheEntry {
  models: ModelDescriptor[];
  fetchedAt: string;
}

/**
 * Per-provider models cache. Same TTL helper as `balanceCache` — kept
 * short (5 min) because upstream catalogs churn slowly but we want the
 * next launch-after-restart to pick up new models without intervention.
 * Previously this was a per-provider `.json` file under `DATA_DIR/models/`;
 * that layer added disk I/O and a separate invalidation channel for
 * almost no benefit. The dialog's Refresh button clears + refetches.
 */
export const modelsCache = new TTLCache<ModelsCacheEntry>(5 * 60 * 1000);
