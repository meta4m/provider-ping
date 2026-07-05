import type { ProviderSeed } from '../lib/types';

/**
 * Prebuilt editable provider seed. Edit this file (or its JSON mirror
 * at data/seed.json) to add or remove providers. On first boot, the
 * encrypted store at DATA_DIR/providers.json is bootstrapped from
 * this list. Keys are intentionally empty here — fill via the UI.
 */
export const seedProviders: ProviderSeed[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    type: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    balanceSupported: true,
  },
  {
    id: 'groq',
    name: 'Groq',
    type: 'groq',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    type: 'mistral',
    baseUrl: 'https://api.mistral.ai/v1',
  },
  {
    id: 'together',
    name: 'Together AI',
    type: 'together',
    baseUrl: 'https://api.together.xyz/v1',
    balanceSupported: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    type: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    balanceSupported: true,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    type: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    type: 'cohere',
    baseUrl: 'https://api.cohere.com/v1',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    type: 'xai',
    baseUrl: 'https://api.x.ai/v1',
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    type: 'fireworks',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    type: 'perplexity',
    baseUrl: 'https://api.perplexity.ai',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    defaultHeaders: { 'anthropic-version': '2023-06-01' },
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    type: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  {
    id: 'replicate',
    name: 'Replicate',
    type: 'replicate',
    baseUrl: 'https://api.replicate.com/v1',
    balanceSupported: true,
  },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    type: 'ollama',
    baseUrl: 'http://localhost:11434',
  },
  {
    id: 'vllm',
    name: 'vLLM (local)',
    type: 'vllm',
    baseUrl: 'http://localhost:8000/v1',
  },
];
