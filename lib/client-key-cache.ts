'use client';

/**
 * Tiny session-scoped cache for revealed API keys.
 *
 * We never persist these to localStorage; once fetched, the plaintext
 * stays in the browser tab for up to 30 minutes, then we drop it.
 * Restarting the browser loses all cached keys.
 */

interface CacheEntry {
  key: string;
  expires: number;
}

const STORE: Map<string, CacheEntry> = new Map();
const TTL_MS = 30 * 60 * 1000;

async function refreshFromServer(id: string): Promise<string | null> {
  const res = await fetch(`/api/providers/${id}/reveal-key`, {
    method: 'POST',
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Could not reveal key (${res.status})`);
  const data = (await res.json()) as { key: string | null };
  return data.key;
}

export async function getOrFetchApiKey(id: string): Promise<string | null> {
  const cached = STORE.get(id);
  if (cached && cached.expires > Date.now()) return cached.key;
  const fresh = await refreshFromServer(id);
  if (fresh === null) {
    STORE.delete(id);
    return null;
  }
  STORE.set(id, { key: fresh, expires: Date.now() + TTL_MS });
  return fresh;
}

export function forgetApiKey(id: string): void {
  STORE.delete(id);
}
