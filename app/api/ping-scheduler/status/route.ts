import { NextResponse } from 'next/server';
import { getSchedulerStatus } from '@/lib/server-scheduler';
import { checkApiAuth } from '@/lib/auth.server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ping-scheduler/status — snapshot of the in-process
 * server-side ping scheduler. The dashboard polls this every 30s to
 * render the auto-ping pill and decide whether to start its own
 * client-side fallback loop. Auth-required: only used after login.
 */
export async function GET() {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  return NextResponse.json(getSchedulerStatus());
}
