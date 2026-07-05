import { NextResponse } from 'next/server';
import { decryptApiKey, getProvider } from '@/lib/storage';
import { checkApiAuth } from '@/lib/auth.server';

/**
 * POST /api/providers/[id]/reveal-key
 *
 * Returns the provider's plaintext API key. Used by the dashboard's
 * "copy" + "show" actions — the key never travels to the client until
 * the user explicitly requests it.
 *
 * Middleware does presence-only; this handler verifies the JWT on
 * Node via `checkApiAuth()` then decrypts via `decryptApiKey`.
 *
 * Response: `{ key: string }` when set, `{ key: null }` otherwise.
 */
export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  const { id } = await ctx.params;
  const rec = await getProvider(id);
  if (!rec) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const key = await decryptApiKey(id);
  return NextResponse.json({ key });
}
