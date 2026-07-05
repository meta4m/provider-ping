import { Header } from '@/components/dashboard/header';
import { ProviderGrid } from '@/components/dashboard/provider-grid';
import { requireSessionForPage } from '@/lib/auth.server';

export const metadata = {
  title: 'provider-ping · dashboard',
};

export default async function Page() {
  // Edge middleware now does presence-only; real JWT verification
  // runs here on Node so the dashboard SSR redirects to /login
  // when the session is missing/expired/tampered.
  await requireSessionForPage('/');

  return (
    <div className="min-h-svh bg-gradient-to-br from-background via-background to-muted/30">
      <Header />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <section className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">Providers</h2>
          <p className="text-sm text-muted-foreground">
            Live status, models, and balances for every configured inference endpoint.
          </p>
        </section>
        <ProviderGrid />
      </main>
    </div>
  );
}
