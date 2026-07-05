import type { ProviderType } from './types';

/**
 * Slugify a display name down to a stable provider id:
 *   "My OpenAI!" → "my-openai"
 *   "  Groq   Cloud  " → "groq-cloud"
 *
 * Lowercase, ASCII letters / digits only, runs of non-alphanum collapsed to
 * single `-`, leading/trailing `-` stripped. Empty input → ''.
 */
export function slugifyProviderId(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Best-effort host detection from a base URL.
 *
 * Returns `null` when the URL doesn't match a known provider — the dialog
 * falls back to `custom`. Order matters: more specific patterns first.
 *
 * Port-based matches for local model servers (Ollama :11434, vLLM :8000)
 * are intentionally scoped to `localhost` / `127.0.0.1` — matching ANY
 * URL by port (`foo.example:8000`) misclassifies unrelated services
 * just because they happen to share the port.
 */
export function detectProviderHost(rawUrl: string): ProviderType | null {
  const u = rawUrl.trim().toLowerCase();
  if (!u) return null;
  if (u.includes('api.anthropic.com')) return 'anthropic';
  if (u.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (u.includes('api.openai.com')) return 'openai';
  if (u.includes('api.groq.com')) return 'groq';
  if (u.includes('api.mistral.ai')) return 'mistral';
  if (u.includes('api.together.xyz') || u.includes('together.ai')) return 'together';
  if (u.includes('openrouter.ai')) return 'openrouter';
  if (u.includes('api.deepseek.com')) return 'deepseek';
  if (u.includes('api.cohere.com')) return 'cohere';
  if (u.includes('api.x.ai')) return 'xai';
  if (u.includes('api.fireworks.ai')) return 'fireworks';
  if (u.includes('api.perplexity.ai')) return 'perplexity';
  if (u.includes('api.replicate.com')) return 'replicate';
  if (/^(https?:\/\/)?(localhost|127\.0\.0\.1):11434\b/.test(u)) return 'ollama';
  if (/^(https?:\/\/)?(localhost|127\.0\.0\.1):8000\b/.test(u)) return 'vllm';
  return null;
}
