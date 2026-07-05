import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { checkApiAuth } from '@/lib/auth.server';

/**
 * v2 chat-test streaming endpoint placeholder. This route is gated by
 * the ENABLE_CHAT_TEST env flag (off by default). It intentionally
 * returns 404 in v1 so the UI's chat-tester drawer can show a
 * friendly feature-flag message rather than hang.
 */
export async function POST() {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  if (!env().ENABLE_CHAT_TEST) {
    return NextResponse.json(
      { error: 'Chat test is disabled in this build (v1). Set ENABLE_CHAT_TEST=1 to enable v2.' },
      { status: 404 }
    );
  }
  // v2: implement streaming chat via Vercel AI SDK across all supported providers.
  return NextResponse.json({ error: 'Not yet implemented' }, { status: 501 });
}
