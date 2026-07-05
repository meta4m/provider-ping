import { NextResponse } from 'next/server';
import { pingAllOnce } from '@/lib/server-scheduler';
import { checkApiAuth } from '@/lib/auth.server';

export const dynamic = 'force-dynamic';

/**
 * POST /api/providers/ping-all
 *
 * Pings every stored provider once, records results in-memory AND
 * persists a JSONL line per provider to `data/pings/<id>.jsonl`. Honors
 * `PING_CONCURRENCY` (default 5) via the scheduler helper.
 *
 * Body: optional `{ skipWithoutKey?: boolean }`.
 */
export async function POST(req: Request) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  let opts: { skipWithoutKey?: boolean } = {};
  try {
    const txt = await req.text();
    if (txt) opts = JSON.parse(txt) as typeof opts;
  } catch {
    /* empty body is fine */
  }
  const { pinged, results } = await pingAllOnce(opts);
  return NextResponse.json({ pinged, results });
}
