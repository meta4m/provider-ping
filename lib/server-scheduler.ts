import { env } from './env';
import {
  appendPingJsonl,
  decryptApiKey,
  getProvider,
  listProviders,
  recordPing,
} from './storage';
import { buildProvider } from './providers/registry';
import { parallelMap } from './scheduler';
import type { PingLogEntry, PingResult, SchedulerStatusDto } from './types';

/**
 * Thrown by `pingOne` when the requested provider id is not in the
 * store. Callers (route handlers) can `instanceof` this to distinguish
 * a true 404 from a transient decryption/build failure that should
 * keep the server scheduler ticking.
 */
export class ProviderNotFoundError extends Error {
  constructor(id: string) {
    super(`Provider ${id} not found`);
    this.name = 'ProviderNotFoundError';
  }
}

/* ---------- HMR-safe singleton state ---------- *
 * Stashed on globalThis so Next.js dev hot reload re-evaluating
 * modules does not double-schedule timers. The actual timer handle
 * lives in `internals` so it can be cleared ahead of a re-start. */

interface SchedulerState {
  enabled: boolean;
  /** When true the loop continues to fire at `intervalMs` but `tick()` short-circuits without pinging. */
  paused: boolean;
  intervalMs: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastDurationMs: number | null;
  lastPingedCount: number;
  lastError: string | null;
  /**
   * Per-provider next-due timestamp (epoch ms). Reserved for Phase 2;
   * the `skipWithoutKey: true` filter in `pingAllOnce` already keeps
   * null-key providers out so Phase 1 doesn't need to read this map.
   * The slot is here so Phase 2's per-provider override lands on
   * `state()` without an extra shape change.
   */
  nextDueAt: Map<string, number>;
}

interface SchedulerInternals {
  handle: NodeJS.Timeout | null;
  running: boolean;
}

const g = globalThis as unknown as {
  __pp_schedulerState?: SchedulerState;
  __pp_schedulerInternals?: SchedulerInternals;
  __pp_schedulerStarted?: boolean;
};

function state(): SchedulerState {
  if (!g.__pp_schedulerState) {
    g.__pp_schedulerState = {
      enabled: false,
      paused: false,
      intervalMs: 0,
      lastRunAt: null,
      nextRunAt: null,
      lastDurationMs: null,
      lastPingedCount: 0,
      lastError: null,
      nextDueAt: new Map(),
    };
  }
  return g.__pp_schedulerState;
}

function internals(): SchedulerInternals {
  if (!g.__pp_schedulerInternals) {
    g.__pp_schedulerInternals = { handle: null, running: false };
  }
  return g.__pp_schedulerInternals;
}

/* ---------- Public DTOs ---------- *
 * `SchedulerStatusDto` lives in `lib/types.ts` so the server
 * scheduler and the client `useSchedulerStatus` hook share a single
 * source of truth. Re-exported here for ergonomics so existing
 * callers that import from `lib/server-scheduler` keep working. */

export type { SchedulerStatusDto } from './types';

export function getSchedulerStatus(): SchedulerStatusDto {
  const s = state();
  return {
    enabled: s.enabled,
    paused: s.paused,
    intervalSeconds: Math.round(s.intervalMs / 1000),
    lastRunAt: s.lastRunAt,
    nextRunAt: s.nextRunAt,
    lastDurationMs: s.lastDurationMs,
    lastPingedCount: s.lastPingedCount,
    lastError: s.lastError,
  };
}

/* ---------- Unit of work ---------- *
 * The shared core that drives BOTH the manual per-provider route
 * (`POST /api/providers/[id]/ping`) and the scheduler's bulk sweep. */

interface PingOneResult {
  result: PingResult;
  durationMs: number;
}

/**
 * Pings a single provider and records the result. Returns the
 * `PingResult` so the route can echo it back to the client. Throws
 * `ProviderNotFoundError` when the id is missing from the store so
 * route handlers can return a correct 404.
 */
export async function pingOne(id: string): Promise<PingOneResult> {
  const rec = await getProvider(id);
  if (!rec) throw new ProviderNotFoundError(id);
  const startedAt = Date.now();
  const prov = buildProvider(rec, await decryptApiKey(id));
  const result = await prov.ping();
  const durationMs = Date.now() - startedAt;
  recordPing(id, result);
  // Persist a wider envelope so Phase-3 trend queries don't have to
  // re-read providers.json to recover per-provider type, and so we have
  // the true wall-clock duration separate from upstream-reported latency.
  const entry: PingLogEntry = { ...result, durationMs, providerType: rec.type };
  await appendPingJsonl(id, entry);
  return { result, durationMs };
}

/**
 * Pings every stored provider once. Honors `PING_CONCURRENCY` and
 * `skipWithoutKey` (default: true to avoid burning quota on blank-key
 * entries).
 */
export async function pingAllOnce(
  options: { skipWithoutKey?: boolean } = {}
): Promise<{
  pinged: number;
  results: Array<{
    id: string;
    ok: boolean;
    status: number | null;
    latencyMs: number;
    durationMs?: number;
    error?: string;
  }>;
}> {
  const skip = options.skipWithoutKey ?? true;
  const recs = await listProviders();
  const targets = skip ? recs.filter((r) => r.hasKey) : recs;
  if (targets.length === 0) return { pinged: 0, results: [] };

  const results = await parallelMap(
    targets,
    async (r): Promise<{
      id: string;
      ok: boolean;
      status: number | null;
      latencyMs: number;
      durationMs?: number;
      error?: string;
    }> => {
      try {
        const { result, durationMs } = await pingOne(r.id);
        return {
          id: r.id,
          ok: result.ok,
          status: result.statusCode,
          latencyMs: result.latencyMs,
          durationMs,
        };
      } catch (err) {
        // Tolerate per-provider failures — never crash the bulk sweep.
        return {
          id: r.id,
          ok: false,
          status: null,
          latencyMs: 0,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    { concurrency: env().PING_CONCURRENCY }
  );
  return { pinged: results.length, results };
}

/* ---------- Loop ---------- *
 * Recursive setTimeout (NOT setInterval) so ticks never overlap. The
 * `running` lock catches the case where a tick runs longer than the
 * interval — the late callback simply reschedules for the next slot.
 *
 * `maybeReschedule()` is the *single* decision point: it clears any
 * pending handle, optionally arms a fresh setTimeout at
 * `state.intervalMs`, and updates `nextRunAt` to match. Hot-pauses /
 * cadence changes all funnel through it so the previous `intervalMs=0`
 * busy-loop crash (where `scheduleNext(0)` produced an immediate
 * setTimeout-tick-tick-tick chain) cannot recur. */

function maybeReschedule(): void {
  const intr = internals();
  const s = state();
  if (intr.handle) {
    clearTimeout(intr.handle);
    intr.handle = null;
  }
  if (!s.enabled || s.paused || s.intervalMs <= 0) {
    s.nextRunAt = null;
    return;
  }
  intr.handle = setTimeout(tick, s.intervalMs);
  s.nextRunAt = new Date(Date.now() + s.intervalMs).toISOString();
}

async function tick(): Promise<void> {
  const intr = internals();
  if (intr.running) {
    // Stale tick caught up to a still-running sweep — punt to next slot.
    maybeReschedule();
    return;
  }
  intr.running = true;
  const s = state();
  const started = Date.now();
  try {
    if (!s.paused) {
      const { pinged } = await pingAllOnce({ skipWithoutKey: true });
      s.lastPingedCount = pinged;
      s.lastRunAt = new Date().toISOString();
      s.lastError = null;
      s.lastDurationMs = Date.now() - started;
    }
    // When paused we leave `lastRunAt` pinned so the dashboard keeps
    // showing the time of the LAST actual sweep.
  } catch (err) {
    // Log but DO NOT crash the process — wrap so an unhandled rejection
    // in setTimeout doesn't kill the Next.js server.
    s.lastError = err instanceof Error ? err.message : String(err);
    console.error('[server-scheduler] tick error', err);
  } finally {
    intr.running = false;
  }
  maybeReschedule();
}

/* ---------- Lifecycle ---------- *
 * `started` lives on globalThis alongside the timer handle so that
 * Next.js HMR module re-evaluation can't forget the scheduler is
 * already running while the previous handle is still ticking. */

export interface StartOptions {
  intervalSeconds?: number;
}

export function startScheduler(opts: StartOptions = {}): void {
  const e = env();
  if (!e.SERVER_SCHEDULER_ENABLED) {
    // Surfaced as a one-liner at boot so admins know it's off.
    console.info('[server-scheduler] disabled by SERVER_SCHEDULER_ENABLED=0');
    return;
  }
  if (g.__pp_schedulerStarted) return;
  g.__pp_schedulerStarted = true;
  const s = state();
  s.intervalMs = (opts.intervalSeconds ?? e.PING_DEFAULT_INTERVAL_SECONDS) * 1000;
  s.enabled = true;
  s.lastError = null;
  s.paused = false;
  // Schedule the FIRST tick one full interval out — avoiding an
  // immediate sweep at boot so we don't race dashboard hydration and
  // secrets.json initialization.
  maybeReschedule();
  console.info(
    `[server-scheduler] enabled — sweeping every ${Math.round(s.intervalMs / 1000)}s`
  );
}

export function stopScheduler(): void {
  const intr = internals();
  if (intr.handle) {
    clearTimeout(intr.handle);
    intr.handle = null;
  }
  const s = state();
  s.enabled = false;
  s.nextRunAt = null;
  g.__pp_schedulerStarted = false;
}

/**
 * Hot-toggle the loop. When `paused === true` the timer arm is dropped
 * via `maybeReschedule()` so the loop stops firing entirely (no
 * "next 23s" drift while idle). `setPaused(false)` re-arms the next
 * tick so the un-pause is immediate. Safe to call from any request
 * handler (Node single-thread).
 */
export function setPaused(paused: boolean): void {
  const s = state();
  s.paused = paused;
  if (!paused) maybeReschedule();
}

/**
 * Hot-reconfigure the sweep cadence. `intervalSeconds === 0` is a
 * legitimate "off" choice — `maybeReschedule()` short-circuits and
 * sets `nextRunAt = null`.
 */
export function setIntervalSeconds(seconds: number): void {
  const s = state();
  if (!Number.isFinite(seconds) || seconds < 0) return;
  s.intervalMs = seconds * 1000;
  maybeReschedule();
}
