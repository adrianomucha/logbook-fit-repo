import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ClientDashboard } from '@/views/ClientDashboard';
import { InstallPrompt } from '@/components/InstallPrompt';

export const metadata: Metadata = { title: 'Your training' };

export default function ClientPage() {
  return (
    <>
      <Suspense>
        <ClientDashboard />
      </Suspense>
      {/* Home surface only — never over a live workout or a check-in form. */}
      <InstallPrompt audience="client" />
    </>
  );
}
