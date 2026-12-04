import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CoachDashboard } from '@/views/CoachDashboard';
import { InstallPrompt } from '@/components/InstallPrompt';

export const metadata: Metadata = { title: 'Clients' };

export default function CoachPage() {
  return (
    <>
      <Suspense>
        <CoachDashboard />
      </Suspense>
      {/* Home surface only — never over the plan editor or a check-in review. */}
      <InstallPrompt audience="coach" />
    </>
  );
}
