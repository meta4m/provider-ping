import { BaseProvider } from './base';
import type {
  BalanceInfo,
  ModelDescriptor,
  ProviderRecord,
} from '../types';

/**
 * Covers ~10 providers that follow OpenAI's REST convention:
 *   OpenAI, Groq, Mistral, Together, OpenRouter, DeepSeek, Cohere,
 *   xAI, Fireworks, Perplexity, vLLM, Custom.
 *
 * Difference between them is small: baseUrl + (rarely) a header.
 */
export class OpenAICompatProvider extends BaseProvider {
  constructor(
    private readonly rec: ProviderRecord,
    apiKey: string
  ) {
    super(apiKey);
  }
  get id() {
    return this.rec.id;
  }
  get type() {
    return this.rec.type;
  }
  get displayName() {
    return this.rec.name;
  }
  get baseUrl() {
    return this.rec.baseUrl;
  }
  get balanceSupported() {
    return !!this.rec.balanceSupported;
  }

  protected authHeaders(): Record<string, string> {
    const h: Record<string, string> = { ...(this.rec.defaultHeaders ?? {}) };
    if (this.apiKey) h['Authorization'] = `Bearer ${this.apiKey}`;
    return h;
  }

  protected modelsUrl(): string {
    // OpenRouter models endpoint lives under a different prefix.
    if (this.rec.type === 'openrouter') {
      return `${this.baseUrl.replace(/\/$/, '')}/models`;
    }
    // Most providers expose /models.
    return `${this.baseUrl.replace(/\/$/, '')}/models`;
  }

  protected balanceUrl(): string | null {
    if (!this.balanceSupported) return null;
    switch (this.rec.type) {
      case 'openai':
        return `${this.baseUrl.replace(/\/$/, '')}/dashboard/billing/subscription`;
      case 'together':
        return `${this.baseUrl.replace(/\/$/, '')}/account/credits`;
      case 'openrouter':
        return `${this.baseUrl.replace(/\/$/, '')}/auth/credits`;
      default:
        return null;
    }
  }

  protected parseModels(json: unknown): ModelDescriptor[] {
    // OpenAI/OpenRouter/OpenAI-compat shapes — extract what we can.
    const root = json as {
      data?: Array<{
        id: string;
        owned_by?: string;
        // OpenRouter surfaces these
        context_length?: number;
        pricing?: Record<string, string | number>;
        modality?: string;
        architecture?: {
          input_modalities?: string[];
          output_modalities?: string[];
        };
        top_provider?: { max_completion_tokens?: number };
        created?: number;
      }>;
    } | null;
    const data = root?.data ?? [];
    return data.map((m) => ({
      id: m.id,
      ownedBy: m.owned_by,
      contextWindow:
        typeof m.context_length === 'number'
          ? m.context_length
          : typeof m.top_provider?.max_completion_tokens === 'number'
            ? m.top_provider.max_completion_tokens
            : undefined,
      modality: (() => {
        const ins = m.architecture?.input_modalities ?? [];
        const outs = m.architecture?.output_modalities ?? [];
        if (ins.length === 0 && outs.length === 0) return undefined;
        const left = ins.join('+') || '?';
        const right = outs.join('+') || '?';
        return `${left} -> ${right}`;
      })(),
      createdAt: typeof m.created === 'number' ? new Date(m.created * 1000).toISOString() : undefined,
    }));
  }

  protected parseBalance(json: unknown): BalanceInfo {
    const obj = json as Record<string, unknown> | null;
    if (!obj) return { balance: null };
    // Different providers return different shapes. Surface what we can.
    const candidates = [
      obj['total_credits'],
      obj['total_available'],
      obj['remaining_credits'],
      obj['credit_balance'],
      obj['balance'],
      obj['soft_limit_usd'],
    ];
    for (const c of candidates) {
      if (typeof c === 'number') return { balance: c };
      if (typeof c === 'string') {
        const n = Number(c);
        if (!Number.isNaN(n)) return { balance: n };
      }
    }
    return { balance: null, raw: obj };
  }
}
