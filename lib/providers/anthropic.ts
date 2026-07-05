import { BaseProvider } from './base';
import type { ProviderRecord } from '../types';

/**
 * Anthropic uses an x-api-key header and includes the
 * `anthropic-version` header on every request.
 */
export class AnthropicProvider extends BaseProvider {
  constructor(private readonly rec: ProviderRecord, apiKey: string) {
    super(apiKey);
  }
  get id() { return this.rec.id; }
  get type() { return this.rec.type; }
  get displayName() { return this.rec.name; }
  get baseUrl() { return this.rec.baseUrl; }
  get balanceSupported() { return false; }

  protected authHeaders(): Record<string, string> {
    const h: Record<string, string> = {
      'anthropic-version': '2023-06-01',
      ...(this.rec.defaultHeaders ?? {}),
    };
    if (this.apiKey) h['x-api-key'] = this.apiKey;
    return h;
  }
  protected modelsUrl() {
    return `${this.baseUrl.replace(/\/$/, '')}/v1/models`;
  }
  protected balanceUrl() {
    return null;
  }
  protected parseModels(json: unknown) {
    const data = (json as { data?: Array<{ id: string }> } | null)?.data ?? [];
    return data.map((m) => ({ id: m.id }));
  }
  protected parseBalance() {
    return { balance: null };
  }
}
