import { BaseProvider } from './base';
import type { ProviderRecord, ModelDescriptor } from '../types';

/** Google Gemini uses x-goog-api-key header and /v1beta/models. */
export class GeminiProvider extends BaseProvider {
  constructor(private readonly rec: ProviderRecord, apiKey: string) {
    super(apiKey);
  }
  get id() { return this.rec.id; }
  get type() { return this.rec.type; }
  get displayName() { return this.rec.name; }
  get baseUrl() { return this.rec.baseUrl; }
  get balanceSupported() { return false; }

  protected authHeaders(): Record<string, string> {
    const h = { ...(this.rec.defaultHeaders ?? {}) };
    if (this.apiKey) h['x-goog-api-key'] = this.apiKey;
    return h;
  }
  protected modelsUrl() {
    // Gemini's listing endpoint drops the trailing version automatically.
    return `${this.baseUrl.replace(/\/$/, '')}/models`;
  }
  protected balanceUrl() { return null; }
  protected parseModels(json: unknown): ModelDescriptor[] {
    // Gemini /v1beta/models surfaces rich metadata — extract what we can.
    const root = json as {
      models?: Array<{
        name: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }>;
    } | null;
    const models = root?.models ?? [];
    return models.map((m) => {
      const slug = m.name?.startsWith('models/') ? m.name.slice('models/'.length) : m.name;
      const out: ModelDescriptor = {
        id: slug,
        ownedBy: 'google',
        contextWindow: m.inputTokenLimit,
        maxTokens: m.outputTokenLimit,
      };
      if (m.displayName) out.displayName = m.displayName;
      if (m.description) out.description = m.description;
      if (m.supportedGenerationMethods && m.supportedGenerationMethods.length > 0) {
        out.supportedMethods = m.supportedGenerationMethods;
      }
      return out;
    });
  }
  protected parseBalance() { return { balance: null }; }
}
