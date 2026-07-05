import { BaseProvider } from './base';
import { OpenAICompatProvider } from './openai-compat';
import { AnthropicProvider } from './anthropic';
import { GeminiProvider } from './gemini';
import { ReplicateProvider } from './replicate';
import { OllamaProvider } from './ollama';
import type { ProviderRecord } from '../types';

export function buildProvider(
  rec: ProviderRecord,
  plaintextKey: string | null
): BaseProvider {
  const key = plaintextKey ?? '';
  switch (rec.type) {
    case 'anthropic':
      return new AnthropicProvider(rec, key);
    case 'gemini':
      return new GeminiProvider(rec, key);
    case 'replicate':
      return new ReplicateProvider(rec, key);
    case 'ollama':
      return new OllamaProvider(rec, key);
    case 'openai':
    case 'groq':
    case 'mistral':
    case 'together':
    case 'openrouter':
    case 'deepseek':
    case 'cohere':
    case 'xai':
    case 'fireworks':
    case 'perplexity':
    case 'vllm':
    case 'custom':
    default:
      return new OpenAICompatProvider(rec, key);
  }
}
