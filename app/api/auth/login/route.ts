import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminHash, getAppSecret } from '@/lib/secrets-store';
import {
  issueSessionJwt,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from '@/lib/auth';
import { verifyAdminPassword } from '@/lib/auth.server';

const Body = z.object({ password: z.string().min(1) });

/**
 * POST /api/auth/login
 *
 * Compares the supplied password against the scrypt hash stored in
 * DATA_DIR/secrets.json. If no hash is set yet (first-run), returns
 * 503 with `setupRequired: true` so the client can send the user to
 * `/setup`. Successful matches set a SameSite=Lax, HttpOnly cookie
 * holding a jose JWT.
 */
export async function POST(req: Request) {
  let body: { password: string };
  try {
    body = Body.parse(await req.json().catch(() => null));
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }

  const stored = await getAdminHash();
  if (!stored) {
    return NextResponse.json(
      { error: 'Setup required', setupRequired: true },
      { status: 503 }
    );
  }

  if (!verifyAdminPassword(body.password, stored)) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
  }

  // Node-only: read the signing key straight out of secrets-store's
  // in-memory cache. This sidesteps the worker-isolation race where
  // `process.env.APP_SECRET` is never mirrored by instrumentation.
  // By this point, `getAdminHash()` above called `loadSecrets()`
  // which primed `cached`, so `getAppSecret()` is guaranteed to
  // succeed unless the secrets file disappeared mid-request.
  let token: string;
  try {
    token = await issueSessionJwt(getAppSecret());
  } catch {
    return NextResponse.json(
      {
        error: 'Server not ready',
        detail:
          'Session signing key unavailable. The password was correct, but a session could not be issued. Retry in a few seconds.',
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
