import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { format } from 'date-fns';
import type { CheckIn, WorkoutCompletion, WorkoutPlan } from '@logbook/shared/types';
import { apiCheckInToCheckIn, apiPlanToWorkoutPlan, apiProgressToWorkoutCompletions } from '@logbook/shared/adapters/api';
import {
  getActiveWorkout,
  getWeekDays,
  unfinishedInEarlierWeeks,
  weekStep,
  withEarlierCompletions,
  type WeekDayInfo,
} from '@logbook/shared/workout-week-helpers';
import { EMPTY_WEEK_COPY, LOAD_ERROR_COPY, WEEK_NOT_BUILT_COPY } from '@logbook/shared/client-empty-states';
import { PLAN_STARTS_COPY } from '@logbook/shared/plan-start';
import { RESTART_WORKOUT_COPY } from '@logbook/shared/client-copy';
import { ApiError, apiFetch } from '@/lib/api';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useClientPlan, useClientWeekOverview } from '@/hooks/useClientWeek';
import { useClientCheckIns, useClientProgress } from '@/hooks/useCheckIns';
import { useMessages } from '@/hooks/useMessages';
import { Screen } from '@/components/Screen';
import { Button, EmptyState, Eyebrow, LoadingScreen } from '@/components/ui';
import { SessionCard } from '@/components/today/SessionCard';
import { SessionCompleteCard } from '@/components/today/SessionCompleteCard';
import { PlanCompleteCard } from '@/components/today/PlanCompleteCard';
import { CoachContextStrip } from '@/components/today/CoachContextStrip';
import { WelcomeAwaitingPlan } from '@/components/today/WelcomeAwaitingPlan';
import { ViewToggle, type WorkoutViewMode } from '@/components/today/ViewToggle';
import { WeekOverview } from '@/components/today/WeekOverview';
import { PendingCheckInBanner } from '@/components/checkin/PendingCheckInBanner';
import { CoachFeedbackCard } from '@/components/checkin/CoachFeedbackCard';
import { freshCheckInReply } from '@logbook/shared/checkin-reply';
import { useDismissedCheckInReply } from '@/hooks/useDismissedCheckInReply';
import { CheckInDetailSheet } from '@/components/checkin/CheckInDetailSheet';
import { NoCoachState } from '@/components/NoCoachState';
import { useAuth } from '@/lib/auth';
import { haptic } from '@/lib/haptics';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;

/**
 * Today: the greeting, the one session that matters, and the week around it.
 * The server's week-overview decides which week the client is in; the plan
 * detail supplies the exercises. Same joins as the web's ClientDashboard.
 */
export default function TodayScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const [view, setView] = useState<WorkoutViewMode>('today');
  const [showCheckInDetail, setShowCheckInDetail] = useState(false);
  // The workout whose effort rating was just sent. Keyed by completion so a
  // second workout in the same session asks its own question.
  const [feedbackSentFor, setFeedbackSentFor] = useState<string | null>(null);
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const { user, coach, clientProfileId, isLoading: loadingUser } = useCurrentUser();
  const { weekOverview, error: weekError, isLoading: loadingWeek, refresh: refreshWeek } = useClientWeekOverview();
  const { plan: planDetail, error: planError, isLoading: loadingPlan, refresh: refreshPlan } = useClientPlan();
  const { checkIns: apiCheckIns, refresh: refreshCheckIns } = useClientCheckIns();
  const { sendMessage } = useMessages(coach?.user.id ?? null);
  const { progress } = useClientProgress();

  const plan: WorkoutPlan | null = useMemo(() => (planDetail ? apiPlanToWorkoutPlan(planDetail) : null), [planDetail]);

  const completions: WorkoutCompletion[] = useMemo(() => {
    if (!weekOverview || !clientProfileId) return [];
    return weekOverview.days
      .filter((d) => d.status !== 'NOT_STARTED')
      .map((d) => ({
        id: d.completionId ?? `wc-${d.dayId}`,
        clientId: clientProfileId,
        planId: weekOverview.plan.id,
        weekId: weekOverview.weekId,
        dayId: d.dayId,
        status: d.status,
        completionPct: d.completionPct ?? 0,
        exercisesDone: d.exercisesDone ?? 0,
        exercisesTotal: d.exerciseCount,
        startedAt: d.startedAt ?? undefined,
        completedAt: d.completedAt ?? undefined,
        durationSec: d.durationSec ?? undefined,
        effortRating: (d.effortRating as WorkoutCompletion['effortRating']) ?? undefined,
      }));
  }, [weekOverview, clientProfileId]);

  const checkIns: CheckIn[] = useMemo(
    () => apiCheckIns.map((ci) => apiCheckInToCheckIn(ci, clientProfileId ?? '', coach?.user.id ?? '')),
    [apiCheckIns, clientProfileId, coach]
  );
  const pendingCheckIn = useMemo(() => checkIns.find((c) => c.status === 'pending') ?? null, [checkIns]);
  // The coach's reply leads on Today for a week after it arrives (where the
  // "replied to your check-in" push lands), then steps aside; the full
  // history lives in Progress. Same rule as the web.
  const freshReplyCheckIn = useMemo(() => freshCheckInReply(checkIns), [checkIns]);
  // The client can put it away sooner: the close button, or reading it in
  // full. Remembered per device by check-in id, so the next reply shows.
  const dismissedReply = useDismissedCheckInReply();
  const showReply =
    !!freshReplyCheckIn && dismissedReply.ready && dismissedReply.dismissedId !== freshReplyCheckIn.id;
  const allCompletions: WorkoutCompletion[] = useMemo(
    () => (progress?.allCompletions ? apiProgressToWorkoutCompletions(progress.allCompletions) : completions),
    [progress, completions]
  );

  const { weekDays, today } = useMemo(() => {
    if (!plan || !weekOverview || !clientProfileId) return { weekDays: [] as WeekDayInfo[], today: null };
    const week = plan.weeks.find((w) => w.weekNumber === weekOverview.weekNumber);
    if (!week) return { weekDays: [] as WeekDayInfo[], today: null };
    const days = getWeekDays(week, completions, clientProfileId);
    return { weekDays: days, today: getActiveWorkout(days) };
  }, [plan, weekOverview, completions, clientProfileId]);

  // The week on the "This week" view. Starts on the current one; the client
  // can step back to finish a workout an earlier week left open.
  const currentWeekNumber = weekOverview?.weekNumber ?? 1;
  const [viewedWeek, setViewedWeek] = useState(currentWeekNumber);
  useEffect(() => setViewedWeek(currentWeekNumber), [currentWeekNumber]);
  // Earlier weeks need the finished workouts from every week, not just this one
  const historyReady = !!progress;
  const step = weekStep(viewedWeek, currentWeekNumber, historyReady);
  const { viewedDays, leftBehind } = useMemo(() => {
    if (!plan || !clientProfileId) return { viewedDays: [] as WeekDayInfo[], leftBehind: null };
    const week = plan.weeks.find((w) => w.weekNumber === step.viewed);
    const everything = withEarlierCompletions(completions, allCompletions);
    return {
      viewedDays: week ? getWeekDays(week, everything, clientProfileId) : [],
      leftBehind: historyReady
        ? unfinishedInEarlierWeeks(plan.weeks, everything, clientProfileId, currentWeekNumber)
        : null,
    };
  }, [plan, completions, allCompletions, clientProfileId, step.viewed, currentWeekNumber, historyReady]);

  const refresh = () => {
    void refreshWeek();
    void refreshPlan();
    void refreshCheckIns();
  };
  const refreshing = (loadingWeek || loadingPlan) && !!weekOverview;

  if (loadingUser || (!weekOverview && loadingWeek) || (!planDetail && loadingPlan)) return <LoadingScreen />;

  const firstName = user?.name?.split(' ')[0];
  const header = (
    <View className="pt-2">
      <Eyebrow>{format(new Date(), 'EEEE, MMMM d')}</Eyebrow>
      <Text accessibilityRole="header" className="mt-1.5 font-sans-bold text-2xl leading-7 tracking-tight text-foreground" numberOfLines={1}>
        {firstName ? `${greeting()}, ${firstName}` : greeting()}
      </Text>
    </View>
  );

  // No coach yet → nothing can be assigned; no plan yet → the coach is on it.
  if (!coach) {
    return (
      <Screen withHeader onRefresh={refresh} refreshing={false}>
        {header}
        <NoCoachState fill />
      </Screen>
    );
  }
  // No plan yet: the coach is on it. Welcome them, as the web does.
  if (planError && isNotFound(planError)) {
    return (
      <Screen withHeader onRefresh={refresh} refreshing={false}>
        <WelcomeAwaitingPlan
          clientName={user?.name ?? ''}
          coachName={coach.user.name ?? 'Your coach'}
          onMessageCoach={() => router.push('/client/chat')}
          hasPhoto={!!user?.avatarUrl}
          onAddPhoto={() => router.push('/client/settings?section=profile')}
          onLeaveCoach={() => router.push('/client/settings?section=account')}
        />
      </Screen>
    );
  }
  // A plan, but this week isn't built yet
  if (weekError && isNotFound(weekError)) {
    return (
      <Screen withHeader onRefresh={refresh} refreshing={false}>
        {header}
        <EmptyState fill art={WEEK_NOT_BUILT_COPY.art} title={WEEK_NOT_BUILT_COPY.title} tail={WEEK_NOT_BUILT_COPY.tail(coach.user.name)}>
          <Button variant="primary" className="min-h-11 w-full" onPress={() => router.push('/client/chat')}>
            {WEEK_NOT_BUILT_COPY.message(coach.user.name)}
          </Button>
        </EmptyState>
      </Screen>
    );
  }
  if (weekError || planError) {
    return (
      <Screen withHeader onRefresh={refresh} refreshing={false}>
        {header}
        <EmptyState fill art={LOAD_ERROR_COPY.art} title={LOAD_ERROR_COPY.title} tail={LOAD_ERROR_COPY.tail}>
          <Button variant="primary" className="min-h-11 w-full" onPress={refresh}>
            {LOAD_ERROR_COPY.retry}
          </Button>
          <Button variant="ghost" className="min-h-11 w-full" onPress={() => void signOut()}>
            {LOAD_ERROR_COPY.signOut}
          </Button>
        </EmptyState>
      </Screen>
    );
  }

  const state: 'scheduled' | 'in-progress' | 'completed' =
    today?.completion?.status === 'COMPLETED' ? 'completed' : today?.completion?.status === 'IN_PROGRESS' ? 'in-progress' : 'scheduled';

  const todayCoachNote = today?.workoutDay?.exercises.find((e) => e.notes?.trim())?.notes;

  // Effort feedback goes through the finish endpoint (already completed; the
  // server just records the rating); a note rides along as a chat message.
  const sendFeedback = async (rating: 'EASY' | 'MEDIUM' | 'HARD', notes?: string) => {
    const completionId = today?.completion?.id;
    if (!completionId) return;
    setIsSendingFeedback(true);
    try {
      await apiFetch(`/api/client/workout/${completionId}/finish`, { method: 'POST', body: JSON.stringify({ effortRating: rating }) });
      if (notes) {
        try {
          await sendMessage(`Workout feedback: ${rating.toLowerCase()}. ${notes}`);
        } catch {
          haptic.error();
          Alert.alert('Feedback saved', 'Your note didn’t send. Try it from Chat.');
        }
      }
      setFeedbackSentFor(completionId);
      haptic.success();
      await refreshWeek();
    } catch {
      haptic.error();
      Alert.alert("Couldn't send feedback", 'Please try again.');
    } finally {
      setIsSendingFeedback(false);
    }
  };

  const restartWorkout = () => {
    const completionId = today?.completion?.id;
    const dayId = today?.workoutDay?.id;
    if (!completionId || !dayId) return;
    haptic.warning();
    Alert.alert(RESTART_WORKOUT_COPY.title, `${RESTART_WORKOUT_COPY.message} ${RESTART_WORKOUT_COPY.warning}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: RESTART_WORKOUT_COPY.confirm,
        style: 'destructive',
        onPress: async () => {
          setIsRestarting(true);
          try {
            await apiFetch(`/api/client/workout/${completionId}/restart`, { method: 'POST' });
            await refreshWeek();
            router.push({ pathname: '/client/workout/[dayId]', params: { dayId } });
          } catch {
            haptic.error();
            Alert.alert("Couldn't restart", 'Please try again.');
          } finally {
            setIsRestarting(false);
          }
        },
      },
    ]);
  };

  const openDay = (day: WeekDayInfo) => {
    if (day.workoutDay) router.push({ pathname: '/client/workout/[dayId]', params: { dayId: day.workoutDay.id } });
  };

  // "Start workout" is the client saying they're training now, so the session
  // clock starts here. It used to start on the first logged set, which left
  // the warm-up and the whole first exercise out of the duration the client,
  // the coach and the history all see. Opening a day from the week view is
  // still just a look and starts nothing. Idempotent on the server, so a
  // second tap (or a day started on the web) is harmless; if the request
  // fails, open the workout anyway: the first logged set still starts it.
  const startToday = async () => {
    if (!today?.workoutDay) return;
    // Start, resume or review: the day's one big button lands with some weight
    haptic.press();
    if (state === 'scheduled') {
      setIsStarting(true);
      try {
        await apiFetch('/api/client/workout/start', { method: 'POST', body: JSON.stringify({ dayId: today.workoutDay.id }) });
        void refreshWeek();
      } catch {
        // Fall through to the workout; the first set starts it.
      } finally {
        setIsStarting(false);
      }
    }
    openDay(today);
  };

  // The coach's fresh check-in reply, on Today under the day's cards
  const checkInReply = showReply && freshReplyCheckIn ? (
    <CoachFeedbackCard
      checkIn={freshReplyCheckIn}
      coachName={coach.user.name ?? 'Your coach'}
      coachAvatar={coach.user.avatarUrl}
      onViewDetails={() => setShowCheckInDetail(true)}
      onDismiss={() => dismissedReply.dismiss(freshReplyCheckIn.id)}
    />
  ) : null;

  return (
    <Screen withHeader onRefresh={refresh} refreshing={refreshing}>
      {header}

      {pendingCheckIn ? (
        <PendingCheckInBanner onComplete={() => router.push({ pathname: '/client/checkin/[checkinId]', params: { checkinId: pendingCheckIn.id } })} />
      ) : null}

      {/* A finished plan has no week to toggle to: same as the web */}
      {!weekOverview?.planEnded ? <ViewToggle value={view} onChange={setView} /> : null}

      {weekOverview?.planEnded && plan ? (
        <PlanCompleteCard
          plan={plan}
          completions={allCompletions}
          coachName={coach.user.name}
          onMessageCoach={() => router.push('/client/chat')}
          onViewProgress={() => router.push('/client/progress')}
        />
      ) : view === 'weekly' && plan && weekOverview ? (
        <>
          <WeekOverview
            planName={plan.name}
            step={step}
            onStep={(week) => {
              // A choice changed, like the Today / This week toggle
              haptic.select();
              setViewedWeek(week);
            }}
            currentWeekNumber={currentWeekNumber}
            leftBehind={leftBehind}
            durationWeeks={weekOverview.plan.durationWeeks}
            days={viewedDays}
            onOpenDay={openDay}
            coachName={coach.user.name}
            onMessageCoach={() => router.push('/client/chat')}
          />
        </>
      ) : weekOverview?.startsOn ? (
        // Set to start next Monday: say when, and let them look ahead
        <View className="items-center py-12">
          <Eyebrow className="mb-2">{PLAN_STARTS_COPY.eyebrow}</Eyebrow>
          <Text accessibilityRole="header" className="text-center font-sans-bold text-lg text-foreground">{PLAN_STARTS_COPY.title(weekOverview.startsOn)}</Text>
          <Text className="mb-5 mt-1 text-center font-sans text-sm text-muted-foreground">
            {PLAN_STARTS_COPY.body(coach.user.name, weekDays.length)}
          </Text>
          <Button variant="primary" onPress={() => setView('weekly')}>
            {PLAN_STARTS_COPY.action}
          </Button>
        </View>
      ) : today?.workoutDay ? (
        state === 'completed' && today.completion ? (
          <>
            <SessionCompleteCard
              workoutName={today.workoutDay.name}
              completion={today.completion}
              coachName={coach.user.name}
              feedbackSubmitted={feedbackSentFor === today.completion.id || !!today.completion.effortRating}
              isSubmittingFeedback={isSendingFeedback}
              onSubmitFeedback={(rating, notes) => void sendFeedback(rating, notes)}
            />
            {todayCoachNote && coach.user.name ? (
              <CoachContextStrip coachName={coach.user.name} coachAvatar={coach.user.avatarUrl} note={todayCoachNote} />
            ) : null}
            {checkInReply}
            {/* Restart: rare, deliberate action. A hairline footer row with a
                reason on the left gives the quiet ghost button a place to
                belong, instead of floating alone under the cards */}
            <View className="flex-row items-center justify-between gap-4 border-t border-border/60 px-1 pt-4">
              <Text className="font-sans text-xs text-muted-foreground">Logged by mistake?</Text>
              <Pressable
                onPress={restartWorkout}
                disabled={isRestarting}
                accessibilityRole="button"
                className="-mr-2 min-h-[36px] flex-row items-center gap-1.5 rounded-md px-2 active:opacity-70"
              >
                <Feather name="rotate-ccw" size={14} color="#737373" />
                <Text className="font-sans-medium text-sm text-muted-foreground">{isRestarting ? 'Restarting…' : 'Restart workout'}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <SessionCard
            workoutDay={today.workoutDay}
            coachName={coach.user.name}
            state={state}
            completionPct={today.completion?.completionPct ?? 0}
            isStarting={isStarting}
            onAction={() => void startToday()}
          />
        )
      ) : (
        <EmptyState fill art={EMPTY_WEEK_COPY.art} title={EMPTY_WEEK_COPY.title} tail={EMPTY_WEEK_COPY.tail}>
          <Button variant="primary" className="min-h-11 w-full" onPress={() => router.push('/client/chat')}>
            {EMPTY_WEEK_COPY.message(coach.user.name)}
          </Button>
        </EmptyState>
      )}

      {/* Below the day's card; when the workout is done it sits above the
          restart footer instead (inside the completed branch) */}
      {view === 'today' && !weekOverview?.planEnded && !(today?.workoutDay && state === 'completed' && today.completion)
        ? checkInReply
        : null}

      <CheckInDetailSheet
        checkIn={freshReplyCheckIn}
        visible={showCheckInDetail}
        onClose={() => {
          setShowCheckInDetail(false);
          // Read in full: it's done its job on Today
          if (freshReplyCheckIn) dismissedReply.dismiss(freshReplyCheckIn.id);
        }}
        completedWorkouts={allCompletions}
        plan={plan}
      />
    </Screen>
  );
}
