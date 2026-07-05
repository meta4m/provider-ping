export type ProviderType =
  | 'openai'
  | 'groq'
  | 'mistral'
  | 'together'
  | 'openrouter'
  | 'deepseek'
  | 'cohere'
  | 'xai'
  | 'fireworks'
  | 'perplexity'
  | 'anthropic'
  | 'gemini'
  | 'replicate'
  | 'ollama'
  | 'vllm'
  | 'custom';

export type AuthScheme = 'bearer' | 'x-api-key' | 'x-goog-api-key' | 'token' | 'none';

export interface ProviderSeed {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  /** Link to the provider's marketing/console page — opened from the card/row. */
  websiteUrl?: string;
  defaultHeaders?: Record<string, string>;
  /** True if the provider exposes a public balance/credit endpoint. */
  balanceSupported?: boolean;
}

export interface ProviderRecord extends ProviderSeed {
  apiKeyCiphertext?: string;
  apiKeyFingerprint: string; // sha256-derived mask, never the plaintext
  /** Local-only display field; never sent to client. */
  hasKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PingResult {
  ok: boolean;
  statusCode: number | null;
  statusText: string;
  latencyMs: number;
  description: string;
  error?: string;
  at: string; // ISO timestamp
}

/**
 * Persistent log shape written to `data/pings/<id>.jsonl` by the
 * server-side scheduler (and per-provider manual pings).
 *
 * Wider than `PingResult` so future trend queries don't need to
 * re-read `providers.json` to recover per-provider type, and so we
 * keep the wall-clock roundtrip (`durationMs`) separate from any
 * upstream-reported latency (`latencyMs`).
 */
export interface PingLogEntry extends PingResult {
  durationMs: number;
  providerType: ProviderType;
}

export interface ProviderWithStatus extends ProviderRecord {
  lastPing: PingResult | null;
  uptimePct24h: number | null;
  recentLatencies: number[]; // last N ms values
}

/**
 * Best-effort shape returned by `GET /api/providers/[id]/models`.
 *
 * Each field is optional because the underlying provider APIs return
 * wildly different shapes — see per-provider `parseModels` in
 * `lib/providers/*` for what each provider actually populates.
 *
 * Heuristic `aiCategory` is *best-effort* (derived from the model id,
 * not surfaced by the API) and may mislabel niche models.
 */
export interface ModelDescriptor {
  id: string;
  /** "openai", "meta-llama", "google" — etc. */
  ownedBy?: string;
  /** Friendly name if the API returns one (Gemini). */
  displayName?: string;
  /** Marketing description (Gemini). */
  description?: string;
  /** Max input context length (OpenRouter `context_length`, Gemini `inputTokenLimit`). */
  contextWindow?: number;
  /** Max output tokens. */
  maxTokens?: number;
  /** Size of the model file in bytes (Ollama). */
  sizeBytes?: number;
  /** E.g. "7B", "70B" — Ollama `details.parameter_size`. */
  parameterSize?: string;
  /** E.g. "llama", "qwen" — Ollama `details.family`. */
  family?: string;
  /** Quantization name from Ollama `details.quantization_level`. */
  quantizationLevel?: string;
  /** ISO 8601 creation timestamp — OpenAI `created`. */
  createdAt?: string;
  /** Input/output modality tuple (e.g. "text+image -> text"). */
  modality?: string;
  /** Methods the model can serve (Gemini). */
  supportedMethods?: string[];
  /** Heuristic category ("chat" | "embedding" | "vision" | "image" | "audio" | "code"). */
  aiCategory?: ModelCategory;
}

export type ModelCategory =
  | 'chat'
  | 'embedding'
  | 'vision'
  | 'image'
  | 'audio'
  | 'code'
  | 'reasoning'
  | 'tools'
  | 'unknown';

export interface BalanceInfo {
  balance: number | null;
  currency?: string;
  expiresAt?: string;
  raw?: Record<string, unknown>;
}

/**
 * Wire shape returned by `GET /api/ping-scheduler/{status,config,pause}` and
 * surfaced by the `useSchedulerStatus` hook. Defined here so both the
 * server (`lib/server-scheduler.ts`) and the client hook share a single
 * source of truth — drift between the two was the cause of an earlier
 * `TS2339: Property 'paused' does not exist` error in `auto-ping-control.tsx`.
 */
export interface SchedulerStatusDto {
  enabled: boolean;
  paused: boolean;
  intervalSeconds: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastDurationMs: number | null;
  lastPingedCount: number;
  lastError: string | null;
}
