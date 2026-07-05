/**
 * Render a fingerprint as a visually-meaningful "sk-••••LAST4" string,
 * purely for display. Never exposes the plaintext or even actual key
 * prefix — only the deterministic 8-byte fingerprint, hex-truncated.
 */
export function mask(fingerprintHex: string, hintPrefix = 'sk'): string {
  if (!fingerprintHex) return '••••';
  const last4 = fingerprintHex.slice(-4);
  if (hintPrefix) return `${hintPrefix}-••••••••${last4}`;
  return `••••••••${last4}`;
}

/** Cheap client-side hint about the kind of key — useful only for display. */
export function hintProvider(type: string): string {
  switch (type) {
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
      return 'sk';
    case 'anthropic':
      return 'ant';
    case 'gemini':
      return 'gem';
    case 'replicate':
      return 'r8';
    case 'ollama':
      return '—';
    default:
      return '••';
  }
}
