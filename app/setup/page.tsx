import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { isFirstBoot } from '@/lib/secrets-store';
import { SetupForm } from '@/components/auth/setup-form';

export const metadata = {
  title: 'First-run setup · provider-ping',
};

export default async function SetupPage() {
  const setupRequired = await isFirstBoot();
  if (!setupRequired) {
    redirect('/login');
  }
  return (
    <div className="min-h-svh flex items-center justify-center p-6 bg-gradient-to-br from-background to-muted/40">
      <Suspense fallback={null}>
        <SetupForm />
      </Suspense>
    </div>
  );
}
