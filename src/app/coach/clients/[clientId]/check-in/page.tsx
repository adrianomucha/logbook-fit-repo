import type { Metadata } from 'next';
import { ClientCheckIn } from '@/views/ClientCheckIn';

export const metadata: Metadata = { title: 'Check-in review' };

export default function CheckInPage() {
  return <ClientCheckIn />;
}
