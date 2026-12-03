'use client';

import { useState, useMemo, useEffect, type CSSProperties } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useSWRConfig } from 'swr';
import type { Client, CheckIn, WorkoutPlan, WorkoutCompletion, Message } from '@/types';
import { getWeekDays, getActiveWorkout, withEarlierCompletions } from '@/lib/workout-week-helpers';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useClientWeekOverview } from '@/hooks/api/useClientWeekOverview';
import { useClientProgress } from '@/hooks/api/useClientProgress';
import { useClientCheckIns } from '@/hooks/api/useClientCheckIns';
import { useMessages } from '@/hooks/api/useMessages';
import { useClientPlan } from '@/hooks/api/useClientPlan';
import { apiFetch, ApiError } from '@/lib/api-client';
import {
  apiPlanToWorkoutPlan,
  apiCheckInToCheckIn,
  apiMessagesToMessages,
  apiProgressToWorkoutCompletions,
} from '@/lib/adapters/api';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { WeeklyOverview } from '@/components/client/weekly/WeeklyOverview';
import { TodayFocusView } from '@/components/client/today/TodayFocusView';
import { StatusHeader } from '@/components/client/today/StatusHeader';
import { ChatView } from '@/components/chat/ChatView';
import { ProgressHistory } from '@/components/client/ProgressHistory';
import { CoachFeedbackCard } from '@/components/client/CoachFeedbackCard';
import { freshCheckInReply } from '@logbook/shared/checkin-reply';
import { useDismissedCheckInReply } from '@/hooks/useDismissedCheckInReply';
import { CheckInDetailModal } from '@/components/client/CheckInDetailModal';
import { ClientNav } from '@/components/client/ClientNav';
import { ClientChatHeader } from '@/components/client/ClientChatHeader';
import { WelcomeAwaitingPlan } from '@/components/client/WelcomeAwaitingPlan';
import { PlanCompleteCard } from '@/components/client/PlanCompleteCard';
import { WorkoutViewToggle } from '@/components/client/WorkoutViewToggle';
import { PlanStartsCard } from '@/components/client/today/PlanStartsCard';
import { ConfirmationModal } from '@/components/coach/ConfirmationModal';
import { RESTART_WORKOUT_COPY } from '@logbook/shared/client-copy';
import { Button } from '@/components/ui/button';
import { Loader2, RotateCcw, UserMinus } from 'lucide-react';
import { LEAVE_COACH_COPY } from '@logbook/shared/leave-coach';
import {
  LOAD_ERROR_COPY,
  NO_COACH_COPY,
  noCoachBody,
  PROGRESS_BEFORE_PLAN_COPY,
  WEEK_NOT_BUILT_COPY,
  WELCOME_COPY,
} from '@logbook/shared/client-empty-states';
import { StateView } from '@/components/states/StateView';

// ---- Component ----

type View = 'workout' | 'chat' | 'progress';
type WorkoutViewMode = 'today' | 'weekly';

export function ClientDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [currentView, setCurrentView] = useState<View>('workout');
  const [workoutViewMode, setWorkoutViewMode] = useState<WorkoutViewMode>('today');
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);
  // The workout whose effort rating was just sent. Keyed by completion so a
  // second workout in the same session asks its own question.
  const [feedbackSentFor, setFeedbackSentFor] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const { mutate } = useSWRConfig();

  // On mobile the chat is a fixed full-screen column. Left anchored to the
  // layout viewport it would keep reserving the full screen height once the
  // keyboard is up, iOS doesn't shrink that viewport, and the composer
  // would float above the keys with a band of blank page between them. Pin
  // the column to the area that's actually visible instead, and drop the
  // tab-bar clearance for as long as the bar is hiding itself.
  const keyboard = useKeyboardInset();
  const chatShellClass = cn(
    'fixed left-0 right-0 top-[var(--kb-top,0px)] bottom-[var(--kb-bottom,0px)] flex flex-col overflow-hidden',
    keyboard.isOpen ? 'pb-0' : 'pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom))]',
    'sm:relative sm:left-auto sm:right-auto sm:top-auto sm:bottom-auto sm:pb-0 sm:min-h-dvh'
  );
  const chatShellStyle = {
    '--kb-top': `${keyboard.top}px`,
    '--kb-bottom': `${keyboard.bottom}px`,
  } as CSSProperties;

  // ---- API Hooks ----
  const { user, coach, coachGone, isLoading: isLoadingUser, error: userError } = useCurrentUser();
  const { weekOverview, isLoading: isLoadingWeek, refresh: refreshWeek, error: weekError } = useClientWeekOverview();
  const { progress } = useClientProgress();
  const { checkIns: apiCheckIns } = useClientCheckIns();
  const coachUserId = coach?.user.id ?? null;
  const {
    messages: apiMessages,
    sendMessage,
    hasMore: hasEarlierMessages,
    loadOlder: loadEarlierMessages,
  } = useMessages(coachUserId, {
    // Only the chat tab counts as "read": the poll runs from every tab
    markRead: currentView === 'chat',
    // …and only the chat tab polls at conversation speed
    active: currentView === 'chat',
  });

  // Fetch full plan detail for sub-components that need the full plan structure
  const { plan: planDetail, error: planError, isLoading: isLoadingPlan } = useClientPlan();

  // A 404 from the plan endpoints means "no plan assigned yet": an expected
  // state, not a failure. Anything else is a real error.
  const isNotFound = (e: unknown): boolean =>
    e instanceof ApiError && e.status === 404;
  const hasFatalError = !!(
    (userError && !user) ||
    (planError && !isNotFound(planError) && !planDetail)
  );

  // Handle URL tab parameter
  useEffect(() => {
    const tab = searchParams?.get('tab');
    if (tab === 'chat') setCurrentView('chat');
    else if (tab === 'progress') setCurrentView('progress');
    else if (tab === 'workout') setCurrentView('workout');
  }, [searchParams]);

  // Tab changes update the URL too, so refresh and back/forward keep the tab
  const handleTabChange = (tab: View) => {
    setCurrentView(tab);
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.set('tab', tab);
    router.replace(`/client?${params.toString()}`, { scroll: false });
    window.scrollTo(0, 0);
  };

  // ---- Adapted Data ----

  const client: Client | null = useMemo(() => {
    if (!user?.clientProfile) return null;
    return {
      id: user.clientProfile.id,
      name: user.name ?? 'Unknown',
      email: user.email,
      currentPlanId: user.clientProfile.activePlanId ?? undefined,
      status: 'active' as const,
      planStartDate: user.clientProfile.planStartDate ?? undefined,
    };
  }, [user]);

  const plan: WorkoutPlan | null = useMemo(
    () => (planDetail ? apiPlanToWorkoutPlan(planDetail) : null),
    [planDetail]
  );

  const checkIns: CheckIn[] = useMemo(
    () =>
      apiCheckIns.map((ci) =>
        apiCheckInToCheckIn(ci, client?.id ?? '', coachUserId ?? '')
      ),
    [apiCheckIns, client, coachUserId]
  );

  const pendingCheckIn = useMemo(
    () => checkIns.find((c) => c.status === 'pending'),
    [checkIns]
  );

  // The coach's reply leads on Today for a week after it arrives (where the
  // "replied to your check-in" push lands), then steps aside; the full
  // history lives in Progress. Not tied to the calendar week, so a reply
  // sent on Sunday night is still there on Monday.
  const freshReplyCheckIn = useMemo(() => freshCheckInReply(checkIns), [checkIns]);
  // The client can put it away sooner: the close button, or reading it in
  // full. Remembered per device by check-in id, so the next reply shows.
  const dismissedReply = useDismissedCheckInReply();
  const showReply =
    !!freshReplyCheckIn && dismissedReply.ready && dismissedReply.dismissedId !== freshReplyCheckIn.id;
  const checkInReply =
    showReply && freshReplyCheckIn ? (
      <CoachFeedbackCard
        checkIn={freshReplyCheckIn}
        coachName={coach?.user.name ?? 'Your coach'}
        coachAvatar={coach?.user.avatarUrl ?? undefined}
        onViewDetails={() => setShowCheckInModal(true)}
        onDismiss={() => dismissedReply.dismiss(freshReplyCheckIn.id)}
      />
    ) : null;

  // Build adapted workout completions from week overview
  const clientWorkoutCompletions: WorkoutCompletion[] = useMemo(() => {
    if (!weekOverview || !client) return [];
    return weekOverview.days
      .filter((d) => d.status !== 'NOT_STARTED')
      .map((d) => ({
        id: d.completionId ?? `wc-${d.dayId}`,
        clientId: client.id,
        planId: weekOverview.plan.id,
        weekId: weekOverview.weekId,
        dayId: d.dayId,
        status: d.status as WorkoutCompletion['status'],
        completionPct: d.completionPct ?? 0,
        exercisesDone: d.exercisesDone ?? 0,
        exercisesTotal: d.exerciseCount,
        startedAt: d.startedAt ?? undefined,
        completedAt: d.completedAt ?? undefined,
        durationSec: d.durationSec ?? undefined,
        effortRating: (d.effortRating as WorkoutCompletion['effortRating']) ?? undefined,
      }));
  }, [weekOverview, client]);

  // All workout completions from progress API (for full history on progress page)
  const allWorkoutCompletions: WorkoutCompletion[] = useMemo(() => {
    if (!progress?.allCompletions) return clientWorkoutCompletions;
    return apiProgressToWorkoutCompletions(progress.allCompletions);
  }, [progress, clientWorkoutCompletions]);

  // Today's workout data for TodayFocusView. The server's week-overview is
  // the single source of truth for which week the client is in: recomputing
  // it here with the browser clock can disagree with the server (timezones),
  // which would break the completion join below for the whole plan.
  const { todayWorkout, todayCompletion, todayCoachNote, currentWeek } = useMemo(() => {
    if (!client || !plan || !weekOverview) {
      return { todayWorkout: null, todayCompletion: null, todayCoachNote: undefined, currentWeek: null };
    }

    const currentWeek = plan.weeks.find(
      (w) => w.weekNumber === weekOverview.weekNumber
    );

    if (!currentWeek) {
      return { todayWorkout: null, todayCompletion: null, todayCoachNote: undefined, currentWeek: null };
    }

    const weekDays = getWeekDays(
      currentWeek,
      clientWorkoutCompletions,
      client.id
    );

    const today = getActiveWorkout(weekDays);
    const completion = today?.completion || null;

    const exercises = today?.workoutDay?.exercises || [];
    const firstNote = exercises.find((e) => e.notes?.trim())?.notes;

    return {
      todayWorkout: today,
      todayCompletion: completion,
      todayCoachNote: firstNote,
      currentWeek,
    };
  }, [client, plan, weekOverview, clientWorkoutCompletions]);

  // "New plan" pill: on while the client is in week 1 and hasn't started
  // anything yet; off the moment they begin (so it can't claim "updated"
  // week-round on a plan nobody touched changed)
  const showNewPlan = useMemo(() => {
    if (!weekOverview) return false;
    if (weekOverview.weekNumber !== 1) return false;
    return weekOverview.days.every((d) => d.status === 'NOT_STARTED');
  }, [weekOverview]);

  // Messages adapted for ChatView
  const messages: Message[] = useMemo(
    () => apiMessagesToMessages(apiMessages, client?.id ?? ''),
    [apiMessages, client]
  );

  // Plan has run its course: celebrate instead of replaying the last week.
  // Server-computed only: deriving it locally can disagree across timezones.
  const planEnded = weekOverview?.planEnded ?? false;

  // ---- Handlers ----
  // Errors intentionally propagate: ChatView owns send-failure UX (it restores
  // the draft and shows a toast). Swallowing here would eat the user's message.
  const handleSendMessage = async (content: string) => {
    await sendMessage(content);
  };

  // "Start workout" is the client saying they're training now, so the session
  // clock starts here. It used to start on the first logged set, which left
  // the warm-up and the whole first exercise out of the duration the client,
  // the coach and the history all see. Opening a day from the week view is
  // still just a look and starts nothing. Idempotent on the server, so a
  // second click (or a day started on the phone) is harmless; if the request
  // fails, open the workout anyway: the first logged set still starts it.
  const [isStartingWorkout, setIsStartingWorkout] = useState(false);
  const handleStartWorkout = async () => {
    if (!todayWorkout?.workoutDay || !currentWeek) return;
    setIsStartingWorkout(true);
    try {
      await apiFetch('/api/client/workout/start', {
        method: 'POST',
        body: JSON.stringify({ dayId: todayWorkout.workoutDay.id }),
      });
      void refreshWeek();
    } catch {
      // Fall through to the workout; the first set starts it.
    } finally {
      setIsStartingWorkout(false);
    }
    router.push(`/client/workout/${currentWeek.id}/${todayWorkout.workoutDay.id}`);
  };

  const handleResumeWorkout = () => {
    if (todayWorkout?.workoutDay && currentWeek) {
      router.push(`/client/workout/${currentWeek.id}/${todayWorkout.workoutDay.id}`);
    }
  };

  const handleSendFeedback = async (rating: 'EASY' | 'MEDIUM' | 'HARD', notes?: string) => {
    if (!todayCompletion?.id) return;
    setIsSendingFeedback(true);
    try {
      await apiFetch(`/api/client/workout/${todayCompletion.id}/finish`, {
        method: 'POST',
        body: JSON.stringify({ effortRating: rating }),
      });
      if (notes) {
        try {
          await sendMessage(`Workout feedback: ${rating.toLowerCase()}. ${notes}`);
        } catch {
          // The rating itself saved: only the note failed
          toast.error('Feedback saved, but your note failed to send.');
        }
      }
      setFeedbackSentFor(todayCompletion.id);
      await refreshWeek();
    } catch {
      toast.error('Failed to send feedback. Please try again.');
    } finally {
      setIsSendingFeedback(false);
    }
  };

  const [isRestartingWorkout, setIsRestartingWorkout] = useState(false);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);

  const handleRestartWorkout = async () => {
    if (!todayCompletion?.id || !todayWorkout?.workoutDay || !currentWeek) return;
    setIsRestartingWorkout(true);
    try {
      await apiFetch(`/api/client/workout/${todayCompletion.id}/restart`, {
        method: 'POST',
      });
      router.push(`/client/workout/${currentWeek.id}/${todayWorkout.workoutDay.id}`);
    } catch {
      toast.error('Failed to restart workout. Please try again.');
      setIsRestartingWorkout(false);
      setShowRestartConfirm(false);
    }
  };

  const handleMessageCoach = () => {
    setCurrentView('chat');
    requestAnimationFrame(() => window.scrollTo(0, 0));
  };

  const handleLeaveCoach = async () => {
    try {
      await apiFetch('/api/client/coach', { method: 'DELETE' });
      setShowLeaveConfirm(false);
      toast.success(LEAVE_COACH_COPY.done);
      // Refetch the profile: the dashboard re-renders into the no-coach state
      await mutate('/api/me');
    } catch {
      toast.error(`${LEAVE_COACH_COPY.failedTitle}. ${LEAVE_COACH_COPY.failed}`);
    }
  };

  // The awaiting-plan screen's quiet exit; once training, leaving lives in
  // Settings → Account (the shared wording keeps the two dialogs identical)
  const leaveCoachModal = (
    <ConfirmationModal
      isOpen={showLeaveConfirm}
      onClose={() => setShowLeaveConfirm(false)}
      onConfirm={handleLeaveCoach}
      title={LEAVE_COACH_COPY.title}
      message={LEAVE_COACH_COPY.message(coach?.user.name)}
      warningMessage={LEAVE_COACH_COPY.warning}
      confirmLabel={LEAVE_COACH_COPY.confirm}
      confirmVariant="destructive"
      icon={UserMinus}
    />
  );

  // ---- Loading/Empty States ----
  // Wait for the plan too: otherwise a client with a plan briefly sees the
  // "awaiting plan" welcome screen on every cold load while the plan loads
  if (isLoadingUser || isLoadingWeek || isLoadingPlan) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center animate-enter">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (hasFatalError) {
    return (
      <div className="min-h-dvh bg-background p-3 sm:p-4 flex items-center justify-center">
        <StateView art={LOAD_ERROR_COPY.art} title={LOAD_ERROR_COPY.title} tail={LOAD_ERROR_COPY.tail}>
          <Button onClick={() => window.location.reload()}>
            {LOAD_ERROR_COPY.retry}
          </Button>
          <Button variant="ghost" onClick={() => signOut({ callbackUrl: '/login' })}>
            {LOAD_ERROR_COPY.signOut}
          </Button>
        </StateView>
      </div>
    );
  }

  // No coach: either side ended the relationship (or there's no client
  // profile to hang one on, which the app treats the same way). History
  // stays on the account; there's nothing coached to show.
  if (!client || !coach) {
    return (
      <div className="min-h-dvh bg-background p-3 sm:p-4 flex items-center justify-center">
        <StateView
          as="h1"
          art={NO_COACH_COPY.art}
          title={NO_COACH_COPY.title}
          tail={NO_COACH_COPY.tail}
          body={noCoachBody(coachGone)}
        >
          {/* This screen replaces the whole dashboard, nav included, so it
              carries its own ways out */}
          <Button onClick={() => router.push('/client/settings')}>
            {NO_COACH_COPY.settings}
          </Button>
          <Button variant="ghost" onClick={() => signOut({ callbackUrl: '/login' })}>
            {NO_COACH_COPY.signOut}
          </Button>
        </StateView>
      </div>
    );
  }

  // Signed up, no plan assigned yet: welcome them and keep chat open so the
  // wait isn't a dead end (and the coach gets nudged)
  if (!plan) {
    const isChat = currentView === 'chat' && !!coachUserId;
    return (
      <div
        className={cn('bg-background', isChat ? chatShellClass : 'min-h-dvh sm:pb-4')}
        style={isChat ? chatShellStyle : undefined}
      >
        <ClientNav activeTab={isChat ? 'chat' : currentView === 'progress' ? 'progress' : 'workout'} onTabChange={handleTabChange} />
        <div className={cn(
          'max-w-2xl mx-auto w-full px-4 pt-4 sm:pt-7',
          isChat
            ? 'flex-1 flex flex-col min-h-0 sm:gap-4'
            : 'space-y-5 sm:space-y-6 pb-[calc(var(--tabbar-h)+1.25rem+env(safe-area-inset-bottom))] sm:pb-8'
        )}>
          {isChat ? (
            <>
              <ClientChatHeader coachName={coach?.user.name ?? 'Coach'} coachAvatar={coach?.user.avatarUrl} />
              <div className="flex-1 min-h-0 sm:flex-none sm:h-[600px] flex flex-col -mx-4 sm:mx-0 sm:rounded-2xl sm:bg-card sm:border sm:border-border/70 overflow-hidden sm:mb-8">
                <ChatView
                  client={client}
                  messages={messages}
                  currentUserId={user?.id ?? ''}
                  currentUserName={client.name}
                  onSendMessage={handleSendMessage}
                  hasEarlier={hasEarlierMessages}
                  onLoadEarlier={loadEarlierMessages}
                  heightClass="flex-1 min-h-0"
                  peerName={coach?.user.name ?? 'Coach'}
                  peerAvatarUrl={coach?.user.avatarUrl}
                  conversationStarters={[
                    'Hi! Just signed up 👋',
                    'Here’s what I want to work on…',
                    'Anything you need from me?',
                  ]}
                  variant="brand"
                />
              </div>
            </>
          ) : currentView === 'progress' ? (
            // No plan assigned: the history still shows (a coach may have
            // unassigned one); only a client with none yet sees the empty state
            <>
              <div className="py-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground mb-1">Your training</p>
                <h1 className="text-[24px] sm:text-2xl font-bold tracking-tight">Progress</h1>
              </div>
              {allWorkoutCompletions.some((c) => c.status === 'COMPLETED') ? (
                <ProgressHistory
                  plans={[]}
                  plan={null}
                  workoutCompletions={allWorkoutCompletions}
                  personalBests={progress?.personalBests}
                  checkIns={checkIns}
                  coachName={coach?.user.name}
                  totalWorkouts={progress?.stats.totalWorkouts}
                  weekNumber={null}
                />
              ) : (
                <StateView
                  fill
                  art={PROGRESS_BEFORE_PLAN_COPY.art}
                  title={PROGRESS_BEFORE_PLAN_COPY.title}
                  tail={PROGRESS_BEFORE_PLAN_COPY.tail}
                >
                  {coachUserId && (
                    <Button onClick={handleMessageCoach}>
                      {PROGRESS_BEFORE_PLAN_COPY.message(coach?.user.name)}
                    </Button>
                  )}
                </StateView>
              )}
            </>
          ) : (
            <>
              <WelcomeAwaitingPlan
                clientName={client.name}
                coachName={coach?.user.name ?? 'Your coach'}
                canMessage={!!coachUserId}
                onMessageCoach={handleMessageCoach}
                hasPhoto={!!user?.avatarUrl}
                onAddPhoto={() => router.push('/client/settings?section=profile')}
              />
              {/* Quiet exit: wrong coach or changed your mind before day one */}
              <div className="flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowLeaveConfirm(true)}
                  className="text-muted-foreground hover:text-destructive-text"
                >
                  <UserMinus className="w-3.5 h-3.5 mr-1.5" />
                  {WELCOME_COPY.leave}
                </Button>
              </div>
            </>
          )}
        </div>
        {leaveCoachModal}
      </div>
    );
  }

  return (
    <div
      className={cn('bg-background', currentView === 'chat' ? chatShellClass : 'sm:pb-4')}
      style={currentView === 'chat' ? chatShellStyle : undefined}
    >
      <ClientNav
        activeTab={currentView}
        onTabChange={handleTabChange}
      />

      <div className={cn(
        'max-w-2xl mx-auto w-full px-4 pt-4 sm:pt-7',
        currentView === 'chat'
          ? 'flex-1 flex flex-col min-h-0 sm:gap-4'
          : 'space-y-5 sm:space-y-6 pb-[calc(var(--tabbar-h)+1.25rem+env(safe-area-inset-bottom))] sm:pb-8'
      )}>

        {/* The greeting heads the whole Workout tab, Today, This week and plan
            complete alike, with the check-in prompt under it. The app does the same. */}
        {currentView === 'workout' && (
          <div className="animate-fade-in-up">
            <StatusHeader showNewPlan={showNewPlan} clientName={client.name} />
          </div>
        )}

        {/* Check-in prompt banner: on the Workout tab only, like the app */}
        {currentView === 'workout' && pendingCheckIn && (
          <section aria-label="Pending check-in">
            <div className="rounded-2xl border border-border/70 bg-card px-4 py-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground mb-2 antialiased flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-brand" aria-hidden="true" />
                Check-in
              </p>
              <p className="text-[15px] font-bold tracking-tight antialiased">Your coach wants to hear how training is going</p>
              <Button
                onClick={() => router.push(`/client/checkin/${pendingCheckIn.id}`)}
                className="w-full h-11 text-sm font-bold uppercase tracking-wider bg-foreground text-background hover:bg-foreground/90 mt-3"
                size="sm"
              >
                Complete check-in
              </Button>
            </div>
          </section>
        )}

        {/* No banner between submitting a check-in and the coach replying:
            the form's own "Sent" screen is the confirmation, and the reply
            arrives as CoachFeedbackCard on Today. A card that only says "waiting" sat
            at the top of the dashboard for days with nothing to act on. */}

        {/* Plan complete: the last week must not replay as if un-started */}
        {currentView === 'workout' && planEnded && (
          <PlanCompleteCard
            plan={plan}
            completions={allWorkoutCompletions}
            coachName={coach?.user.name ?? undefined}
            onMessageCoach={handleMessageCoach}
            onViewProgress={() => handleTabChange('progress')}
          />
        )}

        {/* This week couldn't be loaded: say so instead of rendering a blank
            Today tab or a mislabeled week (chat and progress still work) */}
        {currentView === 'workout' && !planEnded && !weekOverview && (
          <section aria-label="Week unavailable">
            {isNotFound(weekError) ? (
              <StateView
                fill
                art={WEEK_NOT_BUILT_COPY.art}
                title={WEEK_NOT_BUILT_COPY.title}
                tail={WEEK_NOT_BUILT_COPY.tail(coach?.user.name)}
              >
                <Button onClick={handleMessageCoach}>
                  {WEEK_NOT_BUILT_COPY.message(coach?.user.name)}
                </Button>
              </StateView>
            ) : (
              <StateView fill art={LOAD_ERROR_COPY.art} title={LOAD_ERROR_COPY.title} tail={LOAD_ERROR_COPY.tail}>
                <Button onClick={() => refreshWeek()}>
                  {LOAD_ERROR_COPY.retry}
                </Button>
              </StateView>
            )}
          </section>
        )}

        {/* Workout Views */}
        {/* Set to start next Monday: say when, and let them look ahead */}
        {currentView === 'workout' && !planEnded && !!weekOverview?.startsOn && workoutViewMode === 'today' && (
          <PlanStartsCard
            clientName={client.name}
            startsOn={weekOverview.startsOn}
            coachName={coach?.user.name ?? undefined}
            workoutCount={weekOverview.days.length}
            onPreviewWeek={() => setWorkoutViewMode('weekly')}
          />
        )}
        {/* The reply still reaches a client whose next plan hasn't started */}
        {currentView === 'workout' && !planEnded && !!weekOverview?.startsOn && workoutViewMode === 'today' && checkInReply}

        {currentView === 'workout' && !planEnded && !!weekOverview && !weekOverview.startsOn && workoutViewMode === 'today' && (
          <TodayFocusView
            todayWorkout={todayWorkout}
            todayCompletion={todayCompletion}
            coachNote={todayCoachNote}
            coachName={coach?.user.name ?? undefined}
            coachAvatar={coach?.user.avatarUrl ?? undefined}
            feedbackSubmitted={(!!todayCompletion && feedbackSentFor === todayCompletion.id) || !!todayCompletion?.effortRating}
            isSendingFeedback={isSendingFeedback}
            onStartWorkout={handleStartWorkout}
            isStartingWorkout={isStartingWorkout}
            onResumeWorkout={handleResumeWorkout}
            onRestartWorkout={() => setShowRestartConfirm(true)}
            isRestarting={isRestartingWorkout}
            onSendFeedback={handleSendFeedback}
            onViewWeekly={() => setWorkoutViewMode('weekly')}
            onMessageCoach={coachUserId ? handleMessageCoach : undefined}
            checkInReply={checkInReply}
          />
        )}

        {/* Restart wipes the logged sets, so it asks first: the same dialog
            the workout screen shows */}
        <ConfirmationModal
          isOpen={showRestartConfirm}
          onClose={() => setShowRestartConfirm(false)}
          onConfirm={handleRestartWorkout}
          title={RESTART_WORKOUT_COPY.title}
          message={RESTART_WORKOUT_COPY.message}
          warningMessage={RESTART_WORKOUT_COPY.warning}
          confirmLabel={RESTART_WORKOUT_COPY.confirm}
          confirmVariant="destructive"
          icon={RotateCcw}
        />

        {currentView === 'workout' && !planEnded && !!weekOverview && workoutViewMode === 'weekly' && (
          <>
            <WorkoutViewToggle
              value="weekly"
              onChange={(m) => {
                setWorkoutViewMode(m);
                window.scrollTo(0, 0);
              }}
            />

            <WeeklyOverview
              client={client}
              plan={plan}
              currentWeekNumber={weekOverview.weekNumber}
              completions={withEarlierCompletions(clientWorkoutCompletions, allWorkoutCompletions)}
              historyReady={!!progress}
              coachName={coach?.user.name}
              onMessageCoach={coachUserId ? handleMessageCoach : undefined}
            />
          </>
        )}

        {currentView === 'chat' && coachUserId && (
          <>
            <ClientChatHeader coachName={coach?.user.name ?? 'Coach'} coachAvatar={coach?.user.avatarUrl} />
            {/* On a phone the thread runs edge to edge like the native app;
                from sm up it is a contained hairline card like the other pages */}
            <div className="flex-1 min-h-0 sm:flex-none sm:h-[600px] flex flex-col -mx-4 sm:mx-0 sm:rounded-2xl sm:bg-card sm:border sm:border-border/70 overflow-hidden sm:mb-8">
              <ChatView
                client={client}
                messages={messages}
                currentUserId={user?.id ?? ''}
                currentUserName={client.name}
                onSendMessage={handleSendMessage}
                hasEarlier={hasEarlierMessages}
                onLoadEarlier={loadEarlierMessages}
                heightClass="flex-1 min-h-0"
                peerName={coach?.user.name ?? 'Coach'}
                peerAvatarUrl={coach?.user.avatarUrl}
                conversationStarters={[
                  'How should I warm up?',
                  'Feeling sore today',
                  'Can we adjust my plan?',
                ]}
                variant="brand"
              />
            </div>
          </>
        )}

        {currentView === 'progress' && (
          <>
            <div className="py-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground mb-1">Your training</p>
              <h1 className="text-[24px] sm:text-2xl font-bold tracking-tight">Progress</h1>
            </div>
            <ProgressHistory
              plans={plan ? [plan] : []}
              plan={plan}
              workoutCompletions={allWorkoutCompletions}
              personalBests={progress?.personalBests}
              checkIns={checkIns}
              coachName={coach?.user.name}
              totalWorkouts={progress?.stats.totalWorkouts}
              // Once the plan has ended the week overview stays on its final week; that isn't this week
              weekNumber={weekOverview && !weekOverview.planEnded ? weekOverview.weekNumber : null}
              onOpenWorkout={() => handleTabChange('workout')}
              // A workout started but not finished (the progress history only holds finished ones)
              startedDayId={
                weekOverview && !weekOverview.planEnded
                  ? weekOverview.days.find((d) => d.status === 'IN_PROGRESS')?.dayId ?? null
                  : null
              }
            />
          </>
        )}
      </div>

      {/* Check-in detail modal */}
      <CheckInDetailModal
        isOpen={showCheckInModal}
        onClose={() => {
          setShowCheckInModal(false);
          // Read in full: it's done its job on Today
          if (freshReplyCheckIn) dismissedReply.dismiss(freshReplyCheckIn.id);
        }}
        checkIn={freshReplyCheckIn}
        completedWorkouts={allWorkoutCompletions}
        plan={plan}
      />
    </div>
  );
}
