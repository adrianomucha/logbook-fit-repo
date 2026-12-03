import type { Metadata } from 'next';
import { PastClientDetailPage } from '@/views/PastClientDetailPage';

export const metadata: Metadata = { title: 'Past client' };

export default function CoachPastClientPage() {
  return <PastClientDetailPage />;
}
