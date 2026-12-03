import type { Metadata } from 'next';
import { UnifiedClientProfile } from '@/views/UnifiedClientProfile';

export const metadata: Metadata = { title: 'Client' };

export default function ClientProfilePage() {
  return <UnifiedClientProfile />;
}
