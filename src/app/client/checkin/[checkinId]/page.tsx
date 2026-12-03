import type { Metadata } from 'next';
import { ClientCheckInForm } from '@/views/ClientCheckInForm';

export const metadata: Metadata = { title: 'Check-in' };

export default function CheckInFormPage() {
  return <ClientCheckInForm />;
}
