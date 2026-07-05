import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  decryptApiKey,
  deriveUpTimePct24h,
  getRing,
  listProviders,
  recordPing,
  toPublic,
  upsertProvider,
} from '@/lib/storage';
import { buildProvider } from '@/lib/providers/registry';
import { checkApiAuth } from '@/lib/auth.server';

export async function GET() {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const recs = await listProviders();
  const dtos = recs.map((r) => {
    const ring = getRing(r.id);
    return toPublic(r, {
      lastPing: ring[ring.length - 1] ?? null,
      uptimePct24h: deriveUpTimePct24h(r.id),
      recentLatencies: ring.slice(-20).map((p) => p.latencyMs),
    });
  });
  return NextResponse.json({ providers: dtos });
}

/**
 * `https?://` accepts `http://localhost:11434` (OLLama) too — important for
 * local-model workflows that surface from `add-provider-dialog`.
 *
 * We avoid `z.string().url()` because some versions of Zod reject
 * localhost hosts, and the previous `.url().or(regex)` chain caused
 * opaque 400s the user couldn't read.
 */
const httpUrl = z
  .string()
  .min(1)
  .regex(/^https?:\/\//, 'URL must start with http:// or https://');

const CreateBody = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'lowercase letters, digits, hyphens only'),
  name: z.string().min(1).max(200),
  type: z.string().min(1),
  baseUrl: httpUrl,
  websiteUrl: httpUrl.or(z.literal('')).optional().nullable(),
  apiKey: z.string().optional().nullable(),
  balanceSupported: z.boolean().optional(),
  defaultHeaders: z.record(z.string(), z.string()).optional(),
});

function zodError(err: unknown): NextResponse {
  if (err instanceof z.ZodError) {
    const first = err.issues[0];
    return NextResponse.json(
      {
        error: first?.message ?? 'Bad request',
        detail: err.issues
          .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
          .join('; '),
        field: first?.path.join('.') ?? null,
      },
      { status: 400 }
    );
  }
  return NextResponse.json(
    { error: 'Bad request', detail: String(err) },
    { status: 400 }
  );
}

export async function POST(req: Request) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  let body: z.infer<typeof CreateBody>;
  try {
    body = CreateBody.parse(await req.json());
  } catch (err) {
    return zodError(err);
  }
  const rec = await upsertProvider(
    {
      id: body.id,
      name: body.name,
      type: body.type as never,
      baseUrl: body.baseUrl,
      websiteUrl: body.websiteUrl || undefined,
      balanceSupported: body.balanceSupported,
      defaultHeaders: body.defaultHeaders,
    },
    body.apiKey ?? ''
  );
  // Optional first ping so the new card lights up immediately. We log
  // failures rather than silently swallowing — a misconfigured provider
  // should surface as a "fail" status on next refetch anyway.
  if (body.apiKey) {
    try {
      const prov = buildProvider(rec, await decryptApiKey(rec.id));
      const result = await prov.ping();
      recordPing(rec.id, result);
    } catch (err) {
      console.warn('[providers.POST] initial ping failed', rec.id, err);
    }
  }
  return NextResponse.json({ provider: toPublic(rec) }, { status: 201 });
}
