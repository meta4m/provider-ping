import { BaseProvider } from './base';
import type { ProviderRecord } from '../types';

/** Replicate uses Authorization: Token <key> and exposes /v1/account. */
export class ReplicateProvider extends BaseProvider {
  constructor(private readonly rec: ProviderRecord, apiKey: string) {
    super(apiKey);
  }
  get id() { return this.rec.id; }
  get type() { return this.rec.type; }
  get displayName() { return this.rec.name; }
  get baseUrl() { return this.rec.baseUrl; }
  get balanceSupported() { return true; }

  protected authHeaders(): Record<string, string> {
    const h = { ...(this.rec.defaultHeaders ?? {}) };
    if (this.apiKey) h['Authorization'] = `Token ${this.apiKey}`;
    return h;
  }
  protected modelsUrl() {
    return `${this.baseUrl.replace(/\/$/, '')}/models`;
  }
  protected balanceUrl() {
    return `${this.baseUrl.replace(/\/$/, '')}/account`;
  }
  protected parseModels(json: unknown) {
    // Replicate v1/models exposes a search-style listing; extract what we can.
    const results = (json as {
      results?: Array<{
        owner?: string;
        name?: string;
        url?: string;
        description?: string;
        latest_version?: { size?: number };
      }>;
    } | null)?.results ?? [];
    return results
      .filter((r) => !!r.name)
      .map((r) => ({
        id: `${r.owner ?? 'unknown'}/${r.name}`,
        ownedBy: r.owner,
        description: r.description,
      }));
  }
  protected parseBalance(json: unknown) {
    const obj = json as { type?: string; balance?: string | number; updated_at?: string } | null;
    if (!obj) return { balance: null };
    let balance: number | null = null;
    if (typeof obj.balance === 'number') balance = obj.balance;
    else if (typeof obj.balance === 'string') {
      const n = Number(obj.balance);
      balance = Number.isNaN(n) ? null : n;
    }
    return { balance, expiresAt: obj.updated_at, raw: obj };
  }
}
