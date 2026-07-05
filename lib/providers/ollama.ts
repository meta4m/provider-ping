import { BaseProvider } from './base';
import type { ProviderRecord } from '../types';

/**
 * Ollama (and compatible local servers like vLLM-without-auth) doesn't
 * require an API key. /api/tags returns the list of locally-pulled
 * models.
 */
export class OllamaProvider extends BaseProvider {
  constructor(private readonly rec: ProviderRecord, apiKey: string) {
    super(apiKey);
  }
  get id() { return this.rec.id; }
  get type() { return this.rec.type; }
  get displayName() { return this.rec.name; }
  get baseUrl() { return this.rec.baseUrl; }
  get balanceSupported() { return false; }

  protected authHeaders(): Record<string, string> {
    return this.rec.defaultHeaders ?? {};
  }
  protected modelsUrl() {
    return `${this.baseUrl.replace(/\/$/, '')}/api/tags`;
  }
  protected balanceUrl() { return null; }
  protected parseModels(json: unknown) {
    // Ollama /api/tags returns rich per-model metadata.
    const models = (json as {
      models?: Array<{
        name: string;
        size?: number;
        modified_at?: string;
        details?: {
          parameter_size?: string;
          family?: string;
          quantization_level?: string;
        };
      }>;
    } | null)?.models ?? [];
    return models.map((m) => ({
      id: m.name,
      ownedBy: m.details?.family,
      sizeBytes: typeof m.size === 'number' ? m.size : undefined,
      parameterSize: m.details?.parameter_size,
      family: m.details?.family,
      quantizationLevel: m.details?.quantization_level,
      createdAt: typeof m.modified_at === 'string' ? new Date(m.modified_at).toISOString() : undefined,
    }));
  }
  protected parseBalance() { return { balance: null }; }
}
