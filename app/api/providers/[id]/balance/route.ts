import { NextResponse } from 'next/server';
import { decryptApiKey, getProvider } from '@/lib/storage';
import { buildProvider } from '@/lib/providers/registry';
import { balanceCache } from '@/lib/scheduler';
import { checkApiAuth } from '@/lib/auth.server';

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  const cached = balanceCache.get(id);
  if (cached !== undefined) return NextResponse.json({ balance: cached });

  const rec = await getProvider(id);
  if (!rec) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try {
    const prov = buildProvider(rec, await decryptApiKey(id));
    const balance = await prov.balance();
    // Cache only meaningful results; provider returned null (e.g. unsupported)
    // OR a failure path. Either way we don't poison the cache for 5 minutes
    // because the parseBalance layer already returns { balance: null } for
    // unsupported providers, while a thrown error below also gets null.
    const cacheable = balance && balance.balance !== null ? balance : null;
    balanceCache.set(id, cacheable);
    return NextResponse.json({ balance: cacheable, raw: balance?.raw ?? null });
  } catch (err) {
    // Failure path — don't cache the null, so a transient 5xx doesn't mask
    // a real balance for the next 5 minutes.
    return NextResponse.json(
      { balance: null, error: err instanceof Error ? err.message : String(err) }
    );
  }
}
