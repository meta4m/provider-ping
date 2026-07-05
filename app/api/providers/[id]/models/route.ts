import { NextResponse } from 'next/server';
import { decryptApiKey, getProvider } from '@/lib/storage';
import { buildProvider } from '@/lib/providers/registry';
import { modelsCache } from '@/lib/scheduler';
import { checkApiAuth } from '@/lib/auth.server';

/**
 * GET /api/providers/[id]/models
 *
 *   ?refresh=1   skip the in-memory cache and fetch upstream, then
 *                 overwrite the entry so subsequent reads see fresh data.
 *
 * Default behavior:
 *   - If a per-provider cache entry exists in `modelsCache`, return
 *     its contents without hitting the upstream provider.
 *   - On cache miss, hit upstream once, write the cache, return.
 *
 * The cache is in-process only (5-min TTL). On server restart it
 * repopulates from upstream on the next open — acceptable because
 * upstream catalogs churn slowly and the dialog's Refresh button
 * always re-fetches on demand.
 */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const force = url.searchParams.get('refresh') === '1';

  if (!force) {
    const cached = modelsCache.get(id);
    if (cached) {
      return NextResponse.json({
        models: cached.models,
        fetchedAt: cached.fetchedAt,
        source: 'cache',
      });
    }
  }

  const rec = await getProvider(id);
  if (!rec) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  try {
    const prov = buildProvider(rec, await decryptApiKey(id));
    const models = await prov.listModels();
    const fetchedAt = new Date().toISOString();
    modelsCache.set(id, { models, fetchedAt });
    return NextResponse.json({
      models,
      fetchedAt,
      source: 'upstream',
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Could not list models',
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502 }
    );
  }
}

/**
 * DELETE /api/providers/[id]/models — drops the in-memory cache entry
 * for this provider. The cache self-expires in 5 min, so this is
 * effectively a force-refresh trigger for the current server lifetime.
 * Not part of the dashboard UI yet; useful for ops tooling.
 */
export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  modelsCache.delete(id);
  return NextResponse.json({ ok: true });
}
