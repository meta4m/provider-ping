import type { ModelDescriptor, ModelCategory } from './types';

/**
 * Order matters — first match wins. Heuristics are intentionally
 * conservative; anything not matched falls back to `chat` (most
 * LLM-shaped responses are chat completions).
 */
const ID_HINTS: Array<[ModelCategory, RegExp]> = [
  ['embedding', /(?:^text-embedding|embedding-|^embed-)/i],
  ['image', /(?:dall-e|^sdxl|stable-?diffusion|sd-?xl|^imagen|^flux|^midjourney)/i],
  ['audio', /(?:whisper|tts-|^audio|^elevenlabs)/i],
  ['code', /(?:codex|code-|coder|codestral|deepseek-?coder)/i],
  ['reasoning', /(?:o1-preview|o1-mini|o3-|^o1|qwq|deepseek-?r1|reasoning-?model)/i],
  ['tools', /(?:function-?call|tool-?use)/i],
  ['vision', /(?:vision|--vision|gpt-4o|sight)/i],
];

export function classifyModel(m: ModelDescriptor): ModelCategory {
  const id = m.id ?? '';
  for (const [cat, rx] of ID_HINTS) {
    if (rx.test(id)) return cat;
  }
  // Gemini attaches supported methods; map a few of them.
  const methods = (m.supportedMethods ?? m.modality?.split(',') ?? []).map((s: string) => s.trim());
  if (methods.includes('embedContent') || methods.includes('embedText')) return 'embedding';
  if (methods.includes('generateContent')) return 'chat';
  return 'chat';
}
