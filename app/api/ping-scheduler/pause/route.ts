import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSchedulerStatus, setPaused } from '@/lib/server-scheduler';
import { checkApiAuth } from '@/lib/auth.server';

export const dynamic = 'force-dynamic';

const Body = z.object({ paused: z.boolean() });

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
 * POST /api/ping-scheduler/pause — toggles the `paused` flag on the
 * in-process server scheduler. The loop keeps firing but skips the
 * ping sweep while paused, so the next un-pause picks up instantly.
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
  setPaused(body.paused);
  return NextResponse.json(getSchedulerStatus());
}
