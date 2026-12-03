import { useRouter } from 'expo-router';
import { NO_COACH_COPY, noCoachBody } from '@logbook/shared/client-empty-states';
import { useAuth } from '@/lib/auth';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Button, EmptyState } from '@/components/ui';

/**
 * Not connected to a coach: say so (and why, when the coach ended it or
 * closed their account), and give the ways out the web's
 * no-coach screen gives (settings, sign out). Used on Today and Chat.
 */
export function NoCoachState({ fill = false }: { fill?: boolean }) {
  const router = useRouter();
  const { signOut } = useAuth();
  const { coachGone } = useCurrentUser();
  return (
    <EmptyState fill={fill} art={NO_COACH_COPY.art} title={NO_COACH_COPY.title} tail={NO_COACH_COPY.tail} body={noCoachBody(coachGone)}>
      <Button variant="primary" className="min-h-11 w-full" onPress={() => router.push('/client/settings')}>
        {NO_COACH_COPY.settings}
      </Button>
      <Button variant="ghost" className="min-h-11 w-full" onPress={() => void signOut()}>
        {NO_COACH_COPY.signOut}
      </Button>
    </EmptyState>
  );
}
