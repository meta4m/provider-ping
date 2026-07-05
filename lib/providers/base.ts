import { env } from '../env';
import { withTimeout } from '../scheduler';
import type {
  BalanceInfo,
  ModelDescriptor,
  PingResult,
  ProviderRecord,
} from '../types';

export abstract class BaseProvider {
  abstract readonly id: string;
  abstract readonly type: ProviderRecord['type'];
  abstract readonly displayName: string;
  abstract readonly baseUrl: string;
  abstract readonly balanceSupported: boolean;
  /** Plaintext API key (already decrypted by caller). May be empty. */
  protected apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  /** Implementation-specific auth headers. */
  protected abstract authHeaders(): Record<string, string>;

  /** URL that returns the list of models (also doubles as the ping target). */
  protected abstract modelsUrl(): string;

  /** Optional balance/credit URL; null when unsupported. */
  protected abstract balanceUrl(): string | null;

  /** Normalize a models-listing response into ModelDescriptor[]. */
  protected abstract parseModels(json: unknown): ModelDescriptor[];

  /** Normalize a balance response. */
  protected abstract parseBalance(json: unknown): BalanceInfo;

  /** Concrete fetch with timeout and auth headers. */
  protected async fetchJson(
    url: string,
    init: RequestInit = {}
  ): Promise<{ ok: boolean; status: number; statusText: string; json: unknown; latencyMs: number }> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...this.authHeaders(),
      ...(init.headers as Record<string, string> | undefined),
    };
    const started = Date.now();
    const res = await withTimeout(
      fetch(url, { ...init, headers, cache: 'no-store' }),
      env().PING_TIMEOUT_MS,
      `${this.displayName} ${init.method ?? 'GET'} ${url}`
    );
    let json: unknown = null;
    try {
      json = await res.clone().json();
    } catch {
      // Some 401s come back as plain text; that's fine.
      json = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      json,
      latencyMs: Date.now() - started,
    };
  }

  /** Translate HTTP status into a human description. */
  protected describeStatus(status: number | null, latencyMs: number): PingResult {
    if (status === null) {
      return {
        ok: false,
        statusCode: null,
        statusText: 'Network error',
        latencyMs,
        description: 'Could not reach provider (network or DNS)',
        at: new Date().toISOString(),
      };
    }
    switch (status) {
      case 200:
        return {
          ok: true,
          statusCode: 200,
          statusText: 'OK',
          latencyMs,
          description: `${this.displayName} reachable · key valid · ${latencyMs}ms`,
          at: new Date().toISOString(),
        };
      case 401:
        return {
          ok: false,
          statusCode: 401,
          statusText: 'Unauthorized',
          latencyMs,
          description: 'API key invalid or missing',
          at: new Date().toISOString(),
        };
      case 403:
        return {
          ok: false,
          statusCode: 403,
          statusText: 'Forbidden',
          latencyMs,
          description: 'Key lacks permission for this endpoint',
          at: new Date().toISOString(),
        };
      case 404:
        return {
          ok: false,
          statusCode: 404,
          statusText: 'Not Found',
          latencyMs,
          description: `${this.modelsUrl()} not found — check baseUrl`,
          at: new Date().toISOString(),
        };
      case 429:
        return {
          ok: false,
          statusCode: 429,
          statusText: 'Too Many Requests',
          latencyMs,
          description: 'Provider rate-limited this check',
          at: new Date().toISOString(),
        };
      default:
        if (status >= 500) {
          return {
            ok: false,
            statusCode: status,
            statusText: 'Server Error',
            latencyMs,
            description: `Provider returned ${status}`,
            at: new Date().toISOString(),
          };
        }
        return {
          ok: false,
          statusCode: status,
          statusText: 'Unexpected',
          latencyMs,
          description: `HTTP ${status}`,
          at: new Date().toISOString(),
        };
    }
  }

  /** Canonical "is this key healthy?" check. */
  async ping(): Promise<PingResult> {
    try {
      const r = await this.fetchJson(this.modelsUrl(), { method: 'GET' });
      if (r.ok) return this.describeStatus(r.status, r.latencyMs);
      // 200 expected; use the status mapper for non-2xx.
      return this.describeStatus(r.status, r.latencyMs);
    } catch (err) {
      return {
        ok: false,
        statusCode: null,
        statusText: 'Network error',
        latencyMs: 0,
        description: err instanceof Error ? err.message : 'Network error',
        error: err instanceof Error ? err.message : String(err),
        at: new Date().toISOString(),
      };
    }
  }

  async listModels(): Promise<ModelDescriptor[]> {
    const r = await this.fetchJson(this.modelsUrl(), { method: 'GET' });
    if (!r.ok) {
      throw new Error(`Could not list models: HTTP ${r.status} ${r.statusText}`);
    }
    return this.parseModels(r.json);
  }

  async balance(): Promise<BalanceInfo | null> {
    const url = this.balanceUrl();
    if (!url) return null;
    const r = await this.fetchJson(url, { method: 'GET' });
    if (!r.ok) {
      return { balance: null, raw: { status: r.status, body: r.json } };
    }
    return this.parseBalance(r.json);
  }
}
