import type { Metadata } from 'next';
import { ClientWorkoutExecution } from '@/views/ClientWorkoutExecution';

export const metadata: Metadata = { title: 'Workout' };

export default function WorkoutPage() {
  return <ClientWorkoutExecution />;
}
