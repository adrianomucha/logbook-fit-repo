import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ClientSettingsPage } from '@/views/ClientSettingsPage';

export const metadata: Metadata = { title: 'Settings' };

export default function ClientSettingsRoute() {
  // Suspense boundary for useSearchParams (?section=) — same pattern as /coach
  return (
    <Suspense>
      <ClientSettingsPage />
    </Suspense>
  );
}
