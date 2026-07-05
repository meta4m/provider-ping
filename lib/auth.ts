import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

/* ============ Session cookie ============
 * Single source of truth: exported here so `lib/auth.server.ts` can
 * re-use them via a normal import. The `.server.ts` file is forbidden
 * from entering the Edge bundle, so this direction (auth → auth.server)
 * is runtime-safe. If a future helper is added that goes the other way,
 * it belongs in `lib/auth.ts`, not here. */
export const SESSION_COOKIE = 'pp_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

/* ============ JWT (jose) ============
 * Pure helpers. The signing/verification key is passed by the caller,
 * so this file does no I/O and has no `node:`-prefixed imports — it
 * is safe for the Edge bundle that `middleware.ts` ships with. */
interface SessionClaims extends JWTPayload {
  sub: string;
  iat: number;
  exp: number;
}

function encodeSecret(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

/**
 * Sign a short-lived session JWT.
 *
 * IMPORTANT: This file is the ONLY auth module the Edge middleware is
 * allowed to import. Anything that needs `node:crypto`,
 * `next/headers`/`next/navigation`, secrets-store, or the request
 * cookies lives in `lib/auth.server.ts`. Do not re-collapse them into
 * one file — the bundler hoists top-level `node:`/`fs`/`crypto`
 * imports during module evaluation regardless of which named exports
 * are used downstream, which is exactly what produced the
 * `Native module not found: node:crypto` runtime crash.
 */
export async function issueSessionJwt(secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject('admin')
    .setIssuedAt(now)
    .setExpirationTime(now + SESSION_MAX_AGE_SECONDS)
    .sign(encodeSecret(secret));
}

export async function verifySessionJwt(
  token: string,
  secret: string
): Promise<boolean> {
  try {
    const { payload } = await jwtVerify<SessionClaims>(token, encodeSecret(secret));
    return payload.sub === 'admin';
  } catch {
    return false;
  }
}
