import { NextResponse } from 'next/server';
import { z } from 'zod';
import { deleteProvider, getProvider, upsertProvider } from '@/lib/storage';
import { checkApiAuth } from '@/lib/auth.server';

const httpUrl = z
  .string()
  .min(1)
  .regex(/^https?:\/\//, 'URL must start with http:// or https://');

const PatchBody = z.object({
  name: z.string().min(1).max(200).optional(),
  baseUrl: httpUrl.optional(),
  websiteUrl: httpUrl.or(z.literal('')).optional().nullable(),
  apiKey: z.string().optional().nullable(),
  balanceSupported: z.boolean().optional(),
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

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  const rec = await getProvider(id);
  if (!rec) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  let body: z.infer<typeof PatchBody>;
  try {
    body = PatchBody.parse(await req.json());
  } catch (err) {
    return zodError(err);
  }

  const updated = await upsertProvider(
    {
      ...rec,
      name: body.name ?? rec.name,
      baseUrl: body.baseUrl ?? rec.baseUrl,
      websiteUrl:
        body.websiteUrl === null
          ? undefined
          : body.websiteUrl !== undefined
            ? body.websiteUrl || undefined
            : rec.websiteUrl,
      balanceSupported: body.balanceSupported ?? rec.balanceSupported,
    },
    body.apiKey !== undefined ? body.apiKey : null
  );
  return NextResponse.json({ provider: updated });
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  const ok = await deleteProvider(id);
  if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
