import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getAdminHash,
  getAppSecret,
  setAdminHash,
} from '@/lib/secrets-store';
import {
  issueSessionJwt,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from '@/lib/auth';
import { hashAdminPassword } from '@/lib/auth.server';

const Body = z.object({
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(256),
});

/**
 * POST /api/auth/setup — only callable on first boot, when no admin
 * hash is set. Writes the scrypt hash to secrets.json (chmod 600) and
 * returns a session cookie so the user lands inside the dashboard.
 */
export async function POST(req: Request) {
  // Fail fast on second+ call.
  if (await getAdminHash()) {
    return NextResponse.json(
      { error: 'Setup already completed; use /api/auth/login' },
      { status: 409 }
    );
  }

  let body: { password: string };
  try {
    body = Body.parse(await req.json().catch(() => null));
  } catch (err) {
    return NextResponse.json(
      {
        error: 'Bad request',
        detail: err instanceof z.ZodError ? err.issues : String(err),
      },
      { status: 400 }
    );
  }

  // Hash is expensive (~300ms at scrypt N=131072); close the TOCTOU
  // window by re-checking right before the write.
  const newHash = hashAdminPassword(body.password);
  if (await getAdminHash()) {
    return NextResponse.json(
      { error: 'Setup already completed; use /api/auth/login' },
      { status: 409 }
    );
  }

  await setAdminHash(newHash);

  // Node-only: secrets-store has just written adminHash to disk; the
  // signing key is still cached in module state. Read it directly
  // rather than rely on `process.env.APP_SECRET` (which can race).
  let token: string;
  try {
    token = await issueSessionJwt(getAppSecret());
  } catch {
    return NextResponse.json(
      {
        error: 'Server not ready',
        detail:
          'Setup succeeded but the session could not be issued. Reload and log in.',
      },
      { status: 503 }
    );
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}

/** GET /api/auth/setup — used by the /setup page to confirm it's still first-run. */
export async function GET() {
  return NextResponse.json({ setupRequired: !(await getAdminHash()) });
}
