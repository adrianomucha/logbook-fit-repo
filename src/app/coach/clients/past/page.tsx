import type { Metadata } from 'next';
import { PastClientsPage } from '@/views/PastClientsPage';

export const metadata: Metadata = { title: 'Past clients' };

export default function CoachPastClientsPage() {
  return <PastClientsPage />;
}
