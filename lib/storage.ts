import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { env } from './env';
import {
  decryptString,
  deriveKey,
  encryptString,
  fingerprint,
  newSalt,
} from './crypto';
import { getAppSecret, loadSecrets } from './secrets-store';
import type {
  PingLogEntry,
  PingResult,
  ProviderRecord,
  ProviderSeed,
  ProviderWithStatus,
} from './types';
import { seedProviders } from '@/data/seed-source';

/**
 * In-memory ping-history ring buffer. Stored on globalThis so Next.js
 * HMR / multiple route handlers share the same buffer within one server
 * process. Lost on restart; the latest ping per provider is re-derived
 * on next collection. Sized for 24h at one ping per minute per
 * provider (`1500 ≈ 25h`). The full log also lives on disk in
 * `data/pings/<id>.jsonl` for trend queries.
 */
const RING_SIZE = 1500;

interface RingStore {
  rings: Map<string, PingResult[]>;
}
const g = globalThis as unknown as { __pp_ring?: RingStore };
function ringStore(): RingStore {
  if (!g.__pp_ring) g.__pp_ring = { rings: new Map() };
  return g.__pp_ring;
}

export function getRing(id: string): PingResult[] {
  return ringStore().rings.get(id) ?? [];
}

export function recordPing(id: string, result: PingResult): void {
  const store = ringStore();
  const ring = store.rings.get(id) ?? [];
  ring.push(result);
  if (ring.length > RING_SIZE) ring.splice(0, ring.length - RING_SIZE);
  store.rings.set(id, ring);
}

export function deriveUpTimePct24h(id: string): number | null {
  const ring = getRing(id);
  if (ring.length === 0) return null;
  const ok = ring.filter((r) => r.ok).length;
  return Math.round((ok / ring.length) * 1000) / 10;
}

const FILE_VERSION = 1;

interface OnDiskFile {
  v: number;
  salt: string; // base64
  records: Array<{
    seed: ProviderSeed;
    apiKeyCiphertext?: string;
    apiKeyNonce?: string;
    apiKeyFingerprint: string;
    hasKey: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
  createdAt: string;
}

let runtimeKey: Uint8Array | null = null;
let runtimeSalt: Uint8Array | null = null;
let cachedFile: OnDiskFile | null = null;

function bytesToB64(b: Uint8Array): string {
  return Buffer.from(b).toString('base64');
}

function b64ToBytes(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s, 'base64'));
}

async function getKey(salt?: Uint8Array): Promise<Uint8Array> {
  if (runtimeKey) return runtimeKey;
  // Single source of truth: `secrets-store.getAppSecret()` reads the
  // in-memory cache that `instrumentation.ts` / `loadSecrets()` primed
  // at boot, sidestepping the worker-pool `process.env.APP_SECRET`
  // race entirely. `getAppSecret()` throws if even the disk cache
  // can't be primed — a 500 in that case is correct (real bug, not
  // worth silently swallowing).
  await loadSecrets();
  const secret = getAppSecret();
  const useSalt = salt ?? await newSalt();
  const k = await deriveKey(secret, useSalt);
  runtimeKey = k;
  runtimeSalt = useSalt;
  return k;
}

function storePath(): string {
  return path.join(env().DATA_DIR, 'providers.json');
}

async function ensureDataDir() {
  const dir = env().DATA_DIR;
  if (!existsSync(dir)) await fs.mkdir(dir, { recursive: true, mode: 0o700 });
}

async function loadFile(): Promise<OnDiskFile> {
  if (cachedFile) return cachedFile;
  await ensureDataDir();
  const p = storePath();
  if (!existsSync(p)) {
    // Bootstrap from seed.
    const salt = await newSalt();
    const initial = await Promise.all(
      seedProviders.map(async (seed) => ({
        seed,
        apiKeyCiphertext: undefined,
        apiKeyNonce: undefined,
        apiKeyFingerprint: await fingerprint(''),
        hasKey: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }))
    );
    const file: OnDiskFile = {
      v: FILE_VERSION,
      salt: bytesToB64(salt),
      records: initial,
      createdAt: new Date().toISOString(),
    };
    await saveFile(file);
    cachedFile = file;
    runtimeSalt ??= salt;
    await getKey(salt);
    return file;
  }

  const raw = await fs.readFile(p, 'utf8');
  const parsed = JSON.parse(raw) as OnDiskFile;
  if (parsed.v !== FILE_VERSION) {
    throw new Error(`Unsupported providers.json version ${parsed.v}; expected ${FILE_VERSION}.`);
  }
  runtimeSalt = b64ToBytes(parsed.salt);
  await getKey(runtimeSalt);
  cachedFile = parsed;
  return parsed;
}

async function saveFile(file: OnDiskFile) {
  await ensureDataDir();
  const p = storePath();
  await fs.writeFile(p, JSON.stringify(file, null, 2), { encoding: 'utf8', mode: 0o600 });
  cachedFile = file;
}

/* ---------- Public API ---------- */

/**
 * Lists all providers, **newest-first** (sorted by `createdAt` desc).
 * The just-added provider always lands at the top of the dashboard by design.
 * ISO 8601 strings sort lexicographically the same as chronologically.
 *
 * Note: this returns records in insertion-reversed order. Callers that build
 * different views (e.g. "by id alphabetical") must sort on top of this.
 * Single-record lookups (`getProvider(id)`) are unaffected.
 */
export async function listProviders(): Promise<ProviderRecord[]> {
  const file = await loadFile();
  return file.records
    .map((r) => toProviderRecord(r))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getProvider(id: string): Promise<ProviderRecord | null> {
  const file = await loadFile();
  const r = file.records.find((r) => r.seed.id === id);
  return r ? toProviderRecord(r) : null;
}

export async function upsertProvider(
  seed: ProviderSeed,
  apiKey: string | null
): Promise<ProviderRecord> {
  const file = await loadFile();
  const idx = file.records.findIndex((r) => r.seed.id === seed.id);
  if (idx === -1) {
    const key = await getKey();
    const enc = apiKey ? await encryptString(key, apiKey) : undefined;
    const rec: OnDiskFile['records'][number] = {
      seed,
      apiKeyCiphertext: enc ? bytesToB64(enc.ciphertext) : undefined,
      apiKeyNonce: enc ? bytesToB64(enc.nonce) : undefined,
      apiKeyFingerprint: await fingerprint(apiKey ?? ''),
      hasKey: !!apiKey,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    file.records.push(rec);
    await saveFile(file);
    return toProviderRecord(rec);
  } else {
    const existing = { ...file.records[idx] };
    existing.seed = seed;
    existing.updatedAt = new Date().toISOString();
    if (apiKey !== null) {
      const key = await getKey();
      const enc = apiKey ? await encryptString(key, apiKey) : undefined;
      existing.apiKeyCiphertext = enc ? bytesToB64(enc.ciphertext) : undefined;
      existing.apiKeyNonce = enc ? bytesToB64(enc.nonce) : undefined;
      existing.apiKeyFingerprint = await fingerprint(apiKey);
      existing.hasKey = !!apiKey;
    }
    file.records[idx] = existing;
    await saveFile(file);
    return toProviderRecord(existing);
  }
}

export async function deleteProvider(id: string): Promise<boolean> {
  const file = await loadFile();
  const before = file.records.length;
  file.records = file.records.filter((r) => r.seed.id !== id);
  if (file.records.length === before) return false;
  await saveFile(file);
  return true;
}

/**
 * Decrypt and return a provider's plaintext API key.
 * NEVER expose this over the network to non-loopback callers.
 */
export async function decryptApiKey(id: string): Promise<string | null> {
  const file = await loadFile();
  const rec = file.records.find((r) => r.seed.id === id);
  if (!rec || !rec.apiKeyCiphertext || !rec.apiKeyNonce) return null;
  const key = await getKey();
  return decryptString(key, b64ToBytes(rec.apiKeyNonce), b64ToBytes(rec.apiKeyCiphertext));
}

/**
 * Build the runtime `ProviderRecord` from an on-disk shape. We **spread
 * `...r.seed`** first so every `ProviderSeed` field round-trips to the
 * API response — `websiteUrl`, `defaultHeaders`, `balanceSupported`,
 * and any future optional seeds we add. The earlier hand-listed literal
 * silently dropped any new field, which is why Edit and the clickable-name
 * both regressed.
 */
function toProviderRecord(r: OnDiskFile['records'][number]): ProviderRecord {
  return {
    ...r.seed,
    apiKeyFingerprint: r.apiKeyFingerprint,
    hasKey: r.hasKey,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** A safe DTO — never carries the raw ciphertext. */
export function toPublic(rec: ProviderRecord, extras?: Partial<ProviderWithStatus>): ProviderWithStatus {
  return {
    ...rec,
    lastPing: extras?.lastPing ?? null,
    uptimePct24h: extras?.uptimePct24h ?? null,
    recentLatencies: extras?.recentLatencies ?? [],
  };
}

/* ---------- Persistent JSONL ping log ---------- *
 * One file per provider under `DATA_DIR/pings/<id>.jsonl`. We append
 * with `O_APPEND` semantics — Node opens the file once per call and the
 * kernel guarantees the byte range is written atomically under typical
 * 4KB single-line sizes, so two ticks cannot interleave mid-line. */

function pingsPath(id: string): string {
  return path.join(env().DATA_DIR, 'pings', `${id}.jsonl`);
}

async function ensurePingsDir(): Promise<void> {
  const dir = path.join(env().DATA_DIR, 'pings');
  if (!existsSync(dir)) await fs.mkdir(dir, { recursive: true, mode: 0o700 });
}

/**
 * Append a single ping-log line to `data/pings/<id>.jsonl`. Cheap and
 * safe to call from per-tick scheduler callbacks — `existsSync` is the
 * only sync fs op and `mkdir(..., { recursive: true })` is idempotent.
 */
export async function appendPingJsonl(
  id: string,
  entry: PingLogEntry
): Promise<void> {
  await ensurePingsDir();
  await fs.appendFile(
    pingsPath(id),
    JSON.stringify(entry) + '\n',
    { encoding: 'utf8', mode: 0o600 }
  );
}

/**
 * Read recent ping-log entries for a provider. Filters by an optional
 * `fromMs`/`toMs` epoch-ms window and may be tail-tested with `limit`.
 * Malformed lines are silently skipped — disk corruption shouldn't take
 * down a dashboard query.
 */
export async function readPingHistoryJsonl(
  id: string,
  options: { fromMs?: number; toMs?: number; limit?: number } = {}
): Promise<PingLogEntry[]> {
  const p = pingsPath(id);
  if (!existsSync(p)) return [];
  const txt = await fs.readFile(p, 'utf8');
  const lines = txt.split('\n').filter((l) => l.length > 0);
  const out: PingLogEntry[] = [];
  for (const line of lines) {
    try {
      const entry = JSON.parse(line) as PingLogEntry;
      const t = Date.parse(entry.at);
      if (options.fromMs !== undefined && Number.isFinite(t) && t < options.fromMs) continue;
      if (options.toMs !== undefined && Number.isFinite(t) && t > options.toMs) continue;
      out.push(entry);
    } catch {
      /* skip malformed */
    }
  }
  if (options.limit !== undefined && out.length > options.limit) {
    out.splice(0, out.length - options.limit);
  }
  return out;
}

/** Reset cache — useful for tests and admin scripts. */
export function __resetStorageForTesting() {
  cachedFile = null;
  runtimeKey = null;
  runtimeSalt = null;
}
