import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getSchedulerStatus,
  setIntervalSeconds,
  setPaused,
} from '@/lib/server-scheduler';
import { checkApiAuth } from '@/lib/auth.server';

export const dynamic = 'force-dynamic';

const Body = z.object({
  intervalSeconds: z.number().int().nonnegative().max(86_400),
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
      },
      { status: 400 }
    );
  }
  return NextResponse.json({ error: 'Bad request', detail: String(err) }, { status: 400 });
}

/**
 * POST /api/ping-scheduler/config — sets the sweep cadence. When
 * `intervalSeconds === 0` we ALSO mark the scheduler paused so the
 * "Off" choice in the dropdown behaves as a true stop. Any positive
 * value un-pauses the loop so a staggered dropdown toggle restores
 * pings without a second click.
 */
export async function POST(req: Request) {
  const authErr = await checkApiAuth();
  if (authErr) return authErr;
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (err) {
    return zodError(err);
  }
  setPaused(body.intervalSeconds === 0);
  setIntervalSeconds(body.intervalSeconds);
  return NextResponse.json(getSchedulerStatus());
}
