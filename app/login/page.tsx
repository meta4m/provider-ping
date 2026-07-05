import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { isFirstBoot } from '@/lib/secrets-store';
import { redirectIfAuthenticated } from '@/lib/auth.server';
import { LoginForm } from '@/components/auth/login-form';

export const metadata = {
  title: 'Sign in · provider-ping',
};

export default async function LoginPage() {
  // First-boot: bootstrap path -> send to /setup so the user can
  // create the admin password and persist APP_SECRET to secrets.json.
  if (await isFirstBoot()) {
    redirect('/setup');
  }

  // Already authenticated -> go straight to the dashboard.
  //
  // `redirectIfAuthenticated` reads the signing key directly out of
  // secrets-store, so this verification doesn't depend on
  // `process.env.APP_SECRET`. Internally it fails *open* on missing
  // key (so the user can re-submit) — that semantic is preserved here.
  await redirectIfAuthenticated('/');

  return (
    <div className="min-h-svh flex items-center justify-center p-6 bg-gradient-to-br from-background to-muted/40">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
