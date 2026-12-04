import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CoachSettingsPage } from '@/views/CoachSettingsPage';

export const metadata: Metadata = { title: 'Settings' };

export default function CoachSettingsRoute() {
  // Suspense boundary for useSearchParams (?section=) — same pattern as /coach
  return (
    <Suspense>
      <CoachSettingsPage />
    </Suspense>
  );
}
