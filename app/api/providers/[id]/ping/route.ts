import { NextResponse } from 'next/server';
import { pingOne, ProviderNotFoundError } from '@/lib/server-scheduler';
import { getRing } from '@/lib/storage';
import { checkApiAuth } from '@/lib/auth.server';

export const dynamic = 'force-dynamic';

/** POST /api/providers/[id]/ping — pings this provider once. */
export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  try {
    const { id } = await ctx.params;
    const { result } = await pingOne(id);
    return NextResponse.json({ result });
  } catch (err) {
    if (err instanceof ProviderNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const msg = err instanceof Error ? err.message : 'Ping failed';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/** GET /api/providers/[id]/ping — returns the last cached ping (no fetch). */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  const ring = getRing(id);
  return NextResponse.json({ result: ring[ring.length - 1] ?? null });
}
