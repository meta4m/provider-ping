import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getAppSecret, loadSecrets } from './secrets-store';
import { SESSION_COOKIE, verifySessionJwt } from './auth';

/**
 * Node-only auth helpers.
 *
 * Why `.server.ts`?
 *   Next.js treats any `.server.ts`/`.server.tsx` module as forbidden
 *   to import from the Edge runtime or from client components. The
 *   finite suffix outlives transient runtime mistakes — if somebody
 *   later writes `import { hashAdminPassword } from '@/lib/auth.server'`
 *   into a future `middleware.ts` (or any Edge opt-in route), the
 *   bundler fails the build instead of crashing at runtime.
 *
 * What's inside:
 *   - Session-cookie guard helpers used by API routes and pages.
 *   - The scrypt password hasher used only by /api/auth/{setup,login}.
 *
 * What NOT to put here:
 *   - Anything the Edge middleware might need (cookies(),
 *     secrets-store reads, etc.). Those stay in `lib/auth.ts`.
 */

/* ============ Session verification (single source of truth) ============ */

/**
 * Returns true if a valid `session` cookie is present.
 *
 * Fail-closed on a missing/unprimed secret. If `getAppSecret()` throws
 * (e.g. `data/secrets.json` is unreadable or the wrong version), we
 * treat the session as invalid rather than silently letting the user
 * through. For the dashboard that's a redirect to /login; for the
 * login page that's a form re-render. The user is never bypassed by a
 * swallowed exception.
 */
async function verifySession(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  await loadSecrets();
  try {
    return await verifySessionJwt(token, getAppSecret());
  } catch {
    return false;
  }
}

/**
 * Page/server-component helper. Redirects to /login?next=<nextPath>
 * when the session is missing/expired/tampered. Use at the top of an
 * async server component: `await requireSessionForPage('/');`.
 */
export async function requireSessionForPage(nextPath = '/'): Promise<void> {
  if (!(await verifySession())) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
}

/**
 * API-route helper. Returns a `NextResponse` 401 to be returned
 * verbatim when the session is missing/invalid, or `null` when the
 * caller can proceed. Pattern in handlers:
 *
 *   const authErr = await checkApiAuth();
 *   if (authErr) return authErr;
 *   // ... handler body
 */
export async function checkApiAuth(): Promise<NextResponse | null> {
  if (await verifySession()) return null;
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

/**
 * Page helper for /login (and any future page that should NOT render
 * for already-authenticated users). If the cookie is valid, redirects
 * to `nextPath`; otherwise returns silently and lets the page render.
 *
 * Fail-closed semantics: a missing/unprimed secret is treated as
 * "not authenticated" (the page renders/login form is shown) rather
 * than a silent bypass. Same end-user UX as the prior inline behavior
 * in `app/login/page.tsx`, but now expressed at the helper.
 */
export async function redirectIfAuthenticated(nextPath = '/'): Promise<void> {
  if (await verifySession()) redirect(nextPath);
}

/* ============ Password hashing (scrypt via node:crypto) ============
 * Mirrors the proven Node-scrypt KDF pattern. Same params as before;
 * the only reason this lives in its own file (and not in lib/crypto.ts
 * alongside `deriveKey`) is so the password hashing entry points are
 * discoverable to anyone touching the auth surface. */

const SCRYPT_PARAMS = { N: 131072, r: 8, p: 1, keylen: 64 } as const;

// Node's OpenSSL 3 backend auto-computes a `maxmem` for scrypt that is too
// small for N=131072, r=8 and refuses with
// "ERR_CRYPTO_INVALID_SCRYPT_PARAMS / error:030000AC ... memory limit exceeded".
// OpenSSL requires maxmem >= 128 * N * r * p bytes — ~134 MiB at our params.
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

/** Derive a scrypt password verifier. Returns a self-describing string. */
export function hashAdminPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, SCRYPT_PARAMS.keylen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function verifyAdminPassword(password: string, stored: string): boolean {
  try {
    const [scheme, NStr, rStr, pStr, saltB64, derivedB64] = stored.split('$');
    if (scheme !== 'scrypt') return false;
    const N = Number(NStr);
    const r = Number(rStr);
    const p = Number(pStr);
    // Cap N/r/p so a maliciously huge value can't allocate crazy memory.
    if (!Number.isFinite(N) || N <= 0 || N > 1 << 20) return false;
    if (!Number.isFinite(r) || r <= 0 || r > 32) return false;
    if (!Number.isFinite(p) || p <= 0 || p > 16) return false;
    const salt = Buffer.from(saltB64, 'base64');
    const derived = Buffer.from(derivedB64, 'base64');
    const candidate = scryptSync(password, salt, derived.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    return (
      candidate.length === derived.length &&
      timingSafeEqual(Buffer.from(candidate), derived)
    );
  } catch {
    return false;
  }
}
