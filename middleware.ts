import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE } from './lib/auth';

const PUBLIC_EXACT = [
  '/login',
  '/api/auth/login',
  '/setup',
  '/api/auth/setup',
];
const PUBLIC_PREFIXES = [
  '/_next',
  '/favicon',
  '/api/auth/login',
  '/api/auth/setup',
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }
  if (PUBLIC_EXACT.includes(pathname)) {
    return NextResponse.next();
  }

  // Presence-only check. Real JWT verification lives on Node, in
  // `lib/auth-guard.ts`, so the auth race against the Edge isolate
  // not seeing `process.env.APP_SECRET` cannot recur. An attacker who
  // forges the cookie still gets rejected by the route handler (or
  // the page's `requireSessionForPage`) on the Node side.
  const hasCookie = req.cookies.has(SESSION_COOKIE);
  if (!hasCookie) return redirectOrJson(req, pathname);
  return NextResponse.next();
}

function redirectOrJson(req: NextRequest, pathname: string) {
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.searchParams.set('next', pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
