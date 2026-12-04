'use client';

import { SITE_NAME } from '@/lib/seo';
import { useSWRConfig } from 'swr';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import type { Client, CheckIn, WorkoutPlan, WorkoutCompletion, ExerciseFlag, Message } from '@/types';
import { useCoachClientProfile } from '@/hooks/api/useCoachClientProfile';
import { usePlanDetail } from '@/hooks/api/usePlanDetail';
import { useMessages } from '@/hooks/api/useMessages';
import { useCoachPlans } from '@/hooks/api/useCoachPlans';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { createCheckInForClient, useCheckIn } from '@/hooks/api/useCheckIn';
import { apiFetch, ApiError } from '@/lib/api-client';
import {
  apiPlanToWorkoutPlan,
  apiCheckInToCheckIn,
  apiMessagesToMessages,
  apiClientDetailToWorkoutCompletions,
  apiClientDetailToExerciseFlags,
  apiClientDetailToClient,
} from '@/lib/adapters/api';
import { cn } from '@/lib/utils';
import { InlineCheckInReview, SENT_UNDO_WINDOW_MS } from '@/components/coach/workspace/InlineCheckInReview';
import {
  CheckInHistoryPanel,
  CheckInScheduleSettings,
} from '@/components/coach/workspace/CheckInHistoryPanel';
import { WorkoutHistoryPanel } from '@/components/coach/workspace/WorkoutHistoryPanel';
import { FirstPlanPicker } from '@/components/coach/workspace/FirstPlanPicker';
import { InteractiveWeeklyStrip } from '@/components/coach/workspace/InteractiveWeeklyStrip';
import { PlanEditorDrawer } from '@/components/coach/workspace/PlanEditorDrawer';
import { ChatView } from '@/components/chat/ChatView';
import { NotificationToggle } from '@/components/notifications/NotificationToggle';
import { PlanSetupModal } from '@/components/coach/PlanSetupModal';
import { AssignPlanModal } from '@/components/coach/AssignPlanModal';
import { ConfirmationModal } from '@/components/coach/ConfirmationModal';
import { PlanStartChoice } from '@/components/coach/PlanStartChoice';
import { defaultPlanStart, planStartOptions, type PlanStartChoice as StartChoice } from '@logbook/shared/plan-start';
import { CoachNav } from '@/components/coach/CoachNav';
import { PageHeader } from '@/components/coach/PageHeader';
import { UserAvatar } from '@/components/UserAvatar';
import { urgencyStyle } from '@/components/coach/shared/clientSignals';
import { Button } from '@/components/ui/button';
import { LoadErrorState } from '@/components/coach/EmptyStates';
import { StateView } from '@/components/states/StateView';
import {
  CLIENT_NOT_FOUND_COPY,
  CLIENT_PLAN_LOAD_ERROR_COPY,
  PROFILE_LOAD_ERROR_COPY,
} from '@logbook/shared/state-copy';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AlertCircle, ArrowLeftRight, CalendarDays, Loader2, MessageCircle, MoreHorizontal, MoreVertical, Pencil, RotateCcw, Undo2, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { format, formatDistanceToNowStrict, isThisYear, parseISO } from 'date-fns';
import { summarizeCompletedPlan } from '@logbook/shared/plan-summary';
import { parseSessionName } from '@logbook/shared/parse-session-name';
import { coachOpeners } from '@logbook/shared/client-profile';
import { newPlanHint } from '@logbook/shared/urgency';
import { getCurrentWeekNumber, getPlanEndsOn, getPlanProgressStatus, getPlanStartDay, getPlanStartsOn, getWeekDays, getWeekProgress } from '@/lib/workout-week-helpers';
import { CHECKIN_ACTION, CHECKIN_STATUS, CREATE_PLAN, PLAN_ADJUSTMENT_REMINDER, REMOVE_PLAN } from '@logbook/shared/coach-copy';
import { URGENCY_LABEL, daysSince } from '@logbook/shared/roster';

// Compact relative-day label for the vitals strip: "Today", "1d ago", …
function daysAgoLabel(iso?: string | Date | null): string | null {
  if (!iso) return null;
  const days = daysSince(iso);
  if (days <= 0) return 'Today';
  return `${days}d ago`;
}

// Section label: consistent uppercase tracking with antialiased rendering.
// Real <h2> so the page has a navigable heading outline, styled down to a label.
// Module-level (not declared in render) so a re-render, the chat polls,
// doesn't remount everything inside and snap open menus shut.
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    // Flush with the card edge below it: an inset here was one more left
    // edge on a page that should have two (page gutter, card content)
    <div className="pb-3">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground font-medium antialiased">
        {children}
      </h2>
    </div>
  );
}

// Card surface: hairline border, 16px radius. Padding matches the gap
// between cards (24px on desktop) so inside and outside share one rhythm.
function SectionCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn(
      "bg-card rounded-2xl overflow-hidden p-4 sm:p-6",
      "border border-border/70",
      className
    )}>
      {children}
    </div>
  );
}

// One cell of the at-a-glance strip: label, value, and an optional quiet
// line that says what the value refers to
function Vital({
  label,
  sub,
  action,
  valueClassName,
  children,
}: {
  label: string;
  sub?: React.ReactNode;
  action?: React.ReactNode;
  valueClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-2.5 h-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-medium antialiased">{label}</p>
        {action}
      </div>
      {/* leading-tight, not none: on a phone a value like "Waiting on
          reply" wraps, and at 1.0 its two lines touched */}
      <div className={cn('font-mono text-xl font-semibold tabular-nums leading-tight text-balance antialiased', valueClassName)}>
        {children}
      </div>
      {sub && (
        <p className="text-[13px] leading-4 text-muted-foreground mt-2 truncate antialiased">{sub}</p>
      )}
    </div>
  );
}

export function UnifiedClientProfile() {
  const params = useParams<{ clientId: string }>();
  const clientId = params?.clientId ?? null;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useCurrentUser();

  // API hooks
  const { client: apiClient, isLoading: isLoadingClient, error: clientError, refresh: refreshClient } = useCoachClientProfile(clientId);
  const { plan: apiPlan, error: planError, refresh: refreshPlan } = usePlanDetail(apiClient?.activePlan?.id ?? null);
  // markRead: the coach is on this client's profile, where the message panel
  // lives: reading the thread here is genuinely "reading" it. active: the
  // panel is always on screen here, so the thread polls at chat speed.
  const {
    messages: apiMessages,
    sendMessage,
    hasMore: hasEarlierMessages,
    loadOlder: loadEarlierMessages,
  } = useMessages(apiClient?.user.id ?? null, { markRead: true, active: true });

  const { mutate } = useSWRConfig();

  // Name the tab after the client, so several open profiles can be told apart
  const clientDisplayName = apiClient?.user.name;
  useEffect(() => {
    if (clientDisplayName) document.title = `${clientDisplayName} · ${SITE_NAME}`;
  }, [clientDisplayName]);
  const { plans: coachPlans, createPlan, refresh: refreshCoachPlans, isLoading: isLoadingCoachPlans } = useCoachPlans();

  // Find active check-in from client's check-ins list
  const activeCheckInId = useMemo(() => {
    if (!apiClient) return null;
    const active = apiClient.checkIns.find(
      (ci) => ci.status === 'PENDING' || ci.status === 'CLIENT_RESPONDED'
    );
    return active?.id ?? null;
  }, [apiClient]);

  const { checkIn: activeCheckInDetail } = useCheckIn(activeCheckInId);

  // Local UI state
  const [showPlanSetupModal, setShowPlanSetupModal] = useState(false);
  const [showAssignPlanModal, setShowAssignPlanModal] = useState(false);
  const [showPlanDrawer, setShowPlanDrawer] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<string | undefined>(undefined);
  const [secondaryTab, setSecondaryTab] = useState<'plan' | 'workouts' | 'history'>('plan');
  const [justSentCheckIn, setJustSentCheckIn] = useState(false);
  // Id of the check-in the coach just sent, so Undo can unsend it before
  // the client refetch has caught up and activeCheckInId still reads null.
  const sentCheckInIdRef = useRef<string | null>(null);
  const [isSendingCheckIn, setIsSendingCheckIn] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showContinueConfirm, setShowContinueConfirm] = useState(false);
  const [showUnsendConfirm, setShowUnsendConfirm] = useState(false);
  const [isContinuingPlan, setIsContinuingPlan] = useState(false);
  // A plan picked (or just created) for the client, waiting on the coach's
  // choice of start: today or next Monday
  const [pendingAssign, setPendingAssign] = useState<{ planId: string; planName?: string; isNew?: boolean } | null>(null);
  const [startChoice, setStartChoice] = useState<StartChoice>('today');
  // Optimistic override for the check-in schedule settings (null = follow server)
  const [scheduleOverride, setScheduleOverride] =
    useState<Partial<CheckInScheduleSettings> | null>(null);

  // Scroll to top on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [clientId]);

  // Refs for scrolling
  const checkInRef = useRef<HTMLDivElement>(null);
  const planEditorRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const secondaryRef = useRef<HTMLDivElement>(null);

  // ?chat=1 deep link (e.g. the dashboard's "Say hello" nudge): bring the
  // chat into view once the profile has actually rendered
  const wantsChat = searchParams?.get('chat') != null;
  useEffect(() => {
    if (!wantsChat || isLoadingClient || !apiClient) return;
    const raf = requestAnimationFrame(() => {
      chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(raf);
  }, [wantsChat, isLoadingClient, apiClient]);

  // Timer ref for cleanup
  const sentTimerRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    return () => clearTimeout(sentTimerRef.current);
  }, []);

  // ---- Adapted data for sub-components ----
  const client: Client | null = useMemo(
    () => (apiClient ? apiClientDetailToClient(apiClient) : null),
    [apiClient]
  );

  const checkIns: CheckIn[] = useMemo(
    () =>
      apiClient && user
        ? apiClient.checkIns.map((ci) => apiCheckInToCheckIn(ci, apiClient.id, user.id))
        : [],
    [apiClient, user]
  );

  const plan: WorkoutPlan | undefined = useMemo(
    () => (apiPlan ? apiPlanToWorkoutPlan(apiPlan) : undefined),
    [apiPlan]
  );

  const workoutCompletions: WorkoutCompletion[] = useMemo(
    () =>
      apiClient
        ? apiClientDetailToWorkoutCompletions(
            apiClient.completions,
            apiClient.id,
            apiClient.activePlan?.id ?? ''
          )
        : [],
    [apiClient]
  );

  const messages: Message[] = useMemo(
    () => (apiClient ? apiMessagesToMessages(apiMessages, apiClient.id) : []),
    [apiMessages, apiClient]
  );

  const exerciseFlags: ExerciseFlag[] = useMemo(
    () => (apiClient ? apiClientDetailToExerciseFlags(apiClient.completions) : []),
    [apiClient]
  );

  // Same seven-day window the check-in panel uses for its "Flagged this week"
  // section: lets the page skip the whole check-in card when the panel would
  // have nothing to show (idle, send action already in the header, no flags)
  const hasRecentFlags = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentCompletionIds = new Set(
      workoutCompletions
        .filter((wc) => {
          const at = wc.completedAt ?? wc.startedAt;
          return !!at && new Date(at).getTime() >= sevenDaysAgo;
        })
        .map((wc) => wc.id)
    );
    return exerciseFlags.some((ef) => recentCompletionIds.has(ef.workoutCompletionId));
  }, [workoutCompletions, exerciseFlags]);

  // Flags per workout, for the plan rows' "2 flagged" note
  const flagCountsByCompletion = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of exerciseFlags) counts[f.workoutCompletionId] = (counts[f.workoutCompletionId] ?? 0) + 1;
    return counts;
  }, [exerciseFlags]);

  // Adapted plan list for AssignPlanModal
  const plansList: WorkoutPlan[] = useMemo(
    () =>
      coachPlans.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description ?? undefined,
        durationWeeks: p.durationWeeks,
        workoutsPerWeek: p.workoutsPerWeek,
        weeks: p.weeks.map((w) => ({
          id: w.id,
          weekNumber: w.weekNumber,
          days: [],
        })),
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        isTemplate: true,
        exerciseCount: p.exerciseCount,
      })),
    [coachPlans]
  );

  const activeCheckIn: CheckIn | null = useMemo(() => {
    if (!activeCheckInDetail || !apiClient || !user) return null;
    return {
      id: activeCheckInDetail.id,
      clientId: apiClient.id,
      coachId: user.id,
      date: activeCheckInDetail.createdAt,
      status:
        activeCheckInDetail.status === 'PENDING'
          ? ('pending' as const)
          : activeCheckInDetail.status === 'CLIENT_RESPONDED'
            ? ('responded' as const)
            : ('completed' as const),
      workoutFeeling: (activeCheckInDetail.effortRating as CheckIn['workoutFeeling']) ?? undefined,
      bodyFeeling: (activeCheckInDetail.clientFeeling as CheckIn['bodyFeeling']) ?? undefined,
      clientNotes: activeCheckInDetail.painBlockers ?? undefined,
      clientRespondedAt: activeCheckInDetail.clientRespondedAt ?? undefined,
      coachResponse: activeCheckInDetail.coachFeedback ?? undefined,
      planAdjustment: activeCheckInDetail.planAdjustment || undefined,
      completedAt: activeCheckInDetail.completedAt ?? undefined,
    };
  }, [activeCheckInDetail, apiClient, user]);


  // Unread = messages from the client's user not yet marked read. Best-effort:
  // the messages API stamps the thread read on fetch (backlog #15).
  const hasUnread = useMemo(
    () => !!apiClient && messages.some((m) => m.senderId === apiClient.user.id && !m.read),
    [messages, apiClient]
  );

  // ---- Handlers ----
  const handleScrollToCheckIn = () => {
    checkInRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleStartCheckIn = async () => {
    if (!clientId || activeCheckIn || isSendingCheckIn) return;
    setIsSendingCheckIn(true);
    try {
      const created = await createCheckInForClient(clientId);
      sentCheckInIdRef.current = created.id;
      refreshClient();
      setJustSentCheckIn(true);
      clearTimeout(sentTimerRef.current);
      sentTimerRef.current = setTimeout(() => setJustSentCheckIn(false), SENT_UNDO_WINDOW_MS);
      handleScrollToCheckIn();
    } catch (err) {
      toast.error(err instanceof ApiError && err.status === 409 ? err.message : 'Failed to send check-in. Please try again.');
      refreshClient(); // a 409 means one already exists: pull it into view
    } finally {
      setIsSendingCheckIn(false);
    }
  };

  // Both of these rethrow after toasting: the review panel awaits them and
  // only clears the coach's typed response once the write is durable. Failing
  // silently here is what used to show a green "response sent" over a request
  // that 500'd, with the draft already wiped.
  const handleCompleteCheckIn = async (completedCheckIn: CheckIn) => {
    if (!activeCheckInId) return;
    try {
      await apiFetch(`/api/check-ins/${activeCheckInId}/coach-respond`, {
        method: 'PUT',
        body: JSON.stringify({
          coachFeedback: completedCheckIn.coachResponse,
          planAdjustment: completedCheckIn.planAdjustment,
        }),
      });
      refreshClient();
    } catch (err) {
      toast.error('Failed to submit your response. Please try again.');
      throw err;
    }
  };

  const handleCreateCheckIn = async () => {
    if (!clientId) return;
    try {
      const created = await createCheckInForClient(clientId);
      sentCheckInIdRef.current = created.id;
      refreshClient();
    } catch (err) {
      toast.error(err instanceof ApiError && err.status === 409 ? err.message : 'Failed to create check-in. Please try again.');
      refreshClient();
      throw err;
    }
  };

  // Backs both Undo (right after sending) and the confirmed Unsend on the
  // waiting card. Prefers the live active id; falls back to the one we just
  // created when the refetch hasn't landed yet.
  const handleUnsendCheckIn = async () => {
    const id = activeCheckInId ?? sentCheckInIdRef.current;
    if (!id) return;
    const name = apiClient?.user.name?.split(' ')[0] || 'They';
    try {
      await apiFetch(`/api/check-ins/${id}`, { method: 'DELETE' });
      toast.success('Check-in unsent');
    } catch {
      toast.error(`Couldn’t unsend the check-in. ${name} may have just responded.`);
    }
    sentCheckInIdRef.current = null;
    clearTimeout(sentTimerRef.current);
    setJustSentCheckIn(false);
    refreshClient();
  };

  const handleEditCheckInResponse = async (checkInId: string, coachFeedback: string) => {
    try {
      await apiFetch(`/api/check-ins/${checkInId}/coach-respond`, {
        method: 'PUT',
        body: JSON.stringify({ coachFeedback }),
      });
      toast.success('Response updated');
      refreshClient();
    } catch {
      toast.error('Failed to update your response. Please try again.');
      throw new Error('edit-failed'); // keep the editor open with the draft
    }
  };

  const handleCreateNewPlan = () => {
    setShowPlanSetupModal(true);
  };

  const handleChangePlan = () => {
    setShowAssignPlanModal(true);
  };

  const handleEditPlan = () => {
    setShowPlanDrawer(true);
  };

  const handleUnassignPlan = async () => {
    if (!clientId) return;
    try {
      await apiFetch(`/api/coach/clients/${clientId}/plan`, { method: 'DELETE' });
      refreshClient();
      refreshPlan();
      toast.success(REMOVE_PLAN.done(client?.name?.split(' ')[0]));
      setShowAssignPlanModal(false);
    } catch {
      // Stay in the dialog: closing it on a failure reads as "removed"
      toast.error('Failed to remove the plan. Please try again.');
    }
  };

  const handleUpdatePlan = async () => {
    // Drawer edits persist themselves: just re-fetch so this page reflects them
    refreshPlan();
  };

  // Week 1 is either what's left of this week or a full week from Monday;
  // the coach decides, preselected by the client's weekday
  const askWhenItStarts = (planId: string, planName?: string, isNew = false) => {
    setStartChoice(defaultPlanStart(apiClient?.user.timezone));
    setPendingAssign({ planId, planName, isNew });
  };

  const handlePlanCreated = async (formData: import('@/types').PlanSetupFormData) => {
    if (!clientId) return;
    let newPlan: { id: string; name: string };
    try {
      newPlan = await createPlan({
        name: formData.name,
        description: formData.description,
        durationWeeks: formData.durationWeeks,
        workoutsPerWeek: formData.workoutsPerWeek,
      });
    } catch {
      toast.error('Failed to create the plan. Please try again.');
      return;
    }
    setShowPlanSetupModal(false);
    refreshCoachPlans();
    // Assigned once the coach picks when it starts
    // Just created, so it is empty on purpose: the coach builds it on the
    // client's copy. The server refuses any other empty plan.
    askWhenItStarts(newPlan.id, newPlan.name, true);
  };

  // The finished plan is working: run it again rather than build a new block.
  // The server clones it, so the new cycle starts empty and the completed one
  // stays in the client's history.
  const handleContinuePlan = async () => {
    if (!clientId) return;
    setIsContinuingPlan(true);
    try {
      await apiFetch(`/api/coach/clients/${clientId}/plan/continue`, {
        method: 'POST',
        body: JSON.stringify({ startOn: startChoice }),
      });
      setShowContinueConfirm(false);
      await Promise.all([refreshClient(), refreshPlan()]);
      const name = client?.name?.split(' ')[0] ?? 'Your client';
      toast.success(
        startChoice === 'monday'
          ? `${plan?.name ?? 'Plan'} restarts Monday for ${name}.`
          : `${plan?.name ?? 'Plan'} restarted. ${name} is on week 1.`
      );
    } catch (e) {
      toast.error(
        e instanceof ApiError && e.status === 409
          ? 'This plan hasn’t finished yet.'
          : 'Couldn’t restart the plan. Please try again.'
      );
    } finally {
      setIsContinuingPlan(false);
    }
  };

  const handleAssignPlan = async (templateId: string) => {
    setShowAssignPlanModal(false);
    askWhenItStarts(templateId, coachPlans.find((p) => p.id === templateId)?.name);
  };

  const confirmAssign = async () => {
    if (!clientId || !pendingAssign) return;
    try {
      await apiFetch(`/api/plans/${pendingAssign.planId}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          clientProfileId: clientId,
          startOn: startChoice,
          ...(pendingAssign.isNew ? { allowEmpty: true } : {}),
        }),
      });
    } catch (e) {
      // 409 = the plan has no exercises; the server's sentence says so
      toast.error(
        e instanceof ApiError && e.status === 409 ? e.message : 'Failed to assign plan. Please try again.'
      );
      return;
    }
    // The assignment is saved; refreshing is best-effort, so a flaky
    // refetch never reports a plan that did land as a failure
    const name = client?.name?.split(' ')[0] ?? 'Your client';
    const planName = pendingAssign.planName;
    toast.success(
      planName
        ? startChoice === 'monday'
          ? `${name} starts ${planName} on Monday`
          : `${name} is on ${planName}`
        : 'Plan assigned'
    );
    setPendingAssign(null);
    await Promise.allSettled([refreshClient(), refreshPlan(), refreshCoachPlans()]);
  };

  const handleSendMessage = async (content: string) => {
    if (!apiClient) return;
    await sendMessage(content);
    setChatPrefill(undefined);
  };

  const handleMessageAboutFlag = (flag: ExerciseFlag, exerciseName: string) => {
    const prefillMessage = `Regarding ${exerciseName}${flag.note ? ` (“${flag.note}”)` : ''}: `;
    setChatPrefill(prefillMessage);
    chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleEndRelationship = async () => {
    if (!clientId) return;
    try {
      await apiFetch(`/api/coach/clients/${clientId}`, { method: 'DELETE' });
      setShowEndConfirm(false);
      toast.success(`Ended coaching with ${client?.name ?? 'this client'}`);
      // The roster and the past-clients list are cached and neither is
      // mounted here, so drop both: the roster then loads fresh, where it
      // would otherwise open still listing the client just ended
      await Promise.all([
        mutate('/api/coach/dashboard', undefined, { revalidate: false }),
        mutate('/api/coach/clients?status=ended', undefined, { revalidate: false }),
      ]);
      router.push('/coach');
    } catch {
      toast.error('Failed to end the coaching relationship. Please try again.');
    }
  };

  const handleUpdateCheckInSchedule = async (
    update: Partial<CheckInScheduleSettings>
  ) => {
    if (!clientId) return;
    setScheduleOverride((prev) => ({ ...prev, ...update }));
    try {
      await apiFetch(`/api/coach/clients/${clientId}/check-in-schedule`, {
        method: 'PUT',
        body: JSON.stringify(update),
      });
      // Enabling or shortening the cadence may auto-create a due check-in:
      // refetch to show it
      await refreshClient();
    } catch {
      toast.error('Failed to update the check-in schedule. Please try again.');
    } finally {
      setScheduleOverride(null);
    }
  };

  // ---- Loading State ----
  if (isLoadingClient) {
    return (
      <div
        className="min-h-dvh bg-background flex items-center justify-center animate-enter"
        role="status"
      >
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">Loading client</span>
      </div>
    );
  }

  // Fetch failure: distinct from "not found" so a network/server error never
  // reads as the client having been removed
  if (clientError && !apiClient && !(clientError instanceof ApiError && clientError.status === 404)) {
    return (
      <div className="min-h-dvh bg-background pb-24 sm:pb-4">
        <CoachNav activeTab="clients" />
        <div className="max-w-7xl mx-auto px-3 pt-3 sm:px-4 sm:pt-7">
          <LoadErrorState copy={PROFILE_LOAD_ERROR_COPY} onRetry={() => refreshClient()} />
        </div>
      </div>
    );
  }

  // Client not found
  if (!client || !apiClient) {
    return (
      <div className="min-h-dvh bg-background pb-24 sm:pb-4">
        <CoachNav activeTab="clients" />
        <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8 px-4 pt-5 sm:px-6 sm:pt-10 lg:px-8">
          <StateView fill art={CLIENT_NOT_FOUND_COPY.art} title={CLIENT_NOT_FOUND_COPY.title} tail={CLIENT_NOT_FOUND_COPY.tail}>
            <Button
              onClick={() => router.push('/coach')}
            >
              {CLIENT_NOT_FOUND_COPY.back}
            </Button>
          </StateView>
        </div>
      </div>
    );
  }

  // Safe first-name extraction: never returns empty string
  const firstName = client.name?.split(' ')[0] || client.name || 'Client';
  // Today / next Monday, worded for the client's current day where they are
  const startOptions = planStartOptions(apiClient.user.timezone);

  // ---- At-a-glance vitals (plain derivations: we're past all hooks/early returns) ----
  const planTotalWeeks = plan ? (plan.durationWeeks || plan.weeks.length) : 0;
  // Plan weeks run on the client's calendar, not the coach's
  const clientTimeZone = apiClient.user.timezone;
  const planStatus = plan && client.planStartDate
    ? getPlanProgressStatus(client.planStartDate, planTotalWeeks, clientTimeZone)
    : null;
  const currentWeekNum = plan && client.planStartDate
    ? getCurrentWeekNumber(client.planStartDate, planTotalWeeks, clientTimeZone)
    : null;
  const planEnded = planStatus === 'ENDED';
  // Set to start next Monday: "Starts Mon, Oct 26" instead of "Week 1"
  const planStartsOn = client.planStartDate
    ? getPlanStartsOn(client.planStartDate, clientTimeZone)
    : null;
  const currentWeek = plan
    ? (plan.weeks.find((w) => w.weekNumber === currentWeekNum) ?? plan.weeks[0])
    : null;
  const weekProgress = currentWeek
    ? getWeekProgress(getWeekDays(currentWeek, workoutCompletions, client.id))
    : null;
  const lastWorkoutAt = workoutCompletions.reduce<Date | null>((latest, wc) => {
    if (wc.status !== 'COMPLETED' || !wc.completedAt) return latest;
    const at = new Date(wc.completedAt);
    return !latest || at > latest ? at : latest;
  }, null);
  const lastCompletedCheckIn = checkIns
    .filter((c) => c.status === 'completed')
    .sort((a, b) => new Date(b.completedAt || b.date).getTime() - new Date(a.completedAt || a.date).getTime())[0] ?? null;
  // lastCheckInDate isn't always populated on the client record: fall back to history
  const lastCheckInAt = client.lastCheckInDate ?? lastCompletedCheckIn?.completedAt ?? lastCompletedCheckIn?.date;

  // Final week: the block ends Sunday, and the client's app is about to
  // tell them their coach is lining up the next one
  const isFinalWeek = planStatus === 'FINAL_WEEK';
  const planEndsOn = plan && client.planStartDate
    ? parseISO(getPlanEndsOn(client.planStartDate, planTotalWeeks, clientTimeZone))
    : null;

  // Adherence: same shared summary the client's plan-complete card uses.
  // Mid-plan it covers elapsed weeks only, so the week in progress never
  // counts as missed. Prefers the uncapped plan-scoped list; the recent
  // window is the fallback for an older server.
  const planSummary = plan
    ? summarizeCompletedPlan(
        plan,
        apiClient.activePlanCompletions
          ? apiClient.activePlanCompletions.map((c) => ({
              planId: plan.id,
              dayId: c.dayId,
              status: 'COMPLETED' as const,
              durationSec: c.durationSec ?? undefined,
            }))
          : workoutCompletions,
        planEnded ? {} : { throughWeek: currentWeekNum ?? 1 }
      )
    : null;

  // Which workout "Last workout" was: "Today" alone said nothing new
  const lastWorkoutDay = apiClient.completions.find((c) => c.status === 'COMPLETED')?.day;
  const lastWorkoutName = lastWorkoutDay?.name ? parseSessionName(lastWorkoutDay.name) : null;
  // A plan they haven't trained on yet, still inside the at-risk grace
  // window: the same "started Nd ago" hint the roster row shows
  const newPlanStarted = plan ? newPlanHint(client.planStartDate, lastWorkoutAt, Date.now(), planStatus ?? undefined) : null;

  // Derive inline status info from the same server-computed urgency the
  // dashboard ranks by, so this page can never disagree with the roster.
  // Suppress the urgent banner while a check-in is in flight: the
  // "Waiting on X" section is the real status then.
  const hasActiveCheckIn = !!activeCheckIn;
  const statusIsUrgent = apiClient.urgency === 'AT_RISK' && !hasActiveCheckIn;
  const statusLabel = statusIsUrgent ? URGENCY_LABEL.AT_RISK : null;

  // Days-silent detail folded into the subtitle: the same signal ("Nd
  // silent" since the last workout) the roster row shows.
  const urgentDetail: string | null = statusIsUrgent
    ? lastWorkoutAt
      ? `${Math.max(1, daysSince(lastWorkoutAt))}d since last workout`
      : 'no workouts logged yet'
    : null;

  // Primary action: one obvious next move chosen by the client's state, or
  // none: when the only thing left to do is reply, the chat card is already on
  // the page, so a header button that merely scrolls to it would be redundant.
  // Same for a client with no plan: the plan picker leads the page.
  // `kind` lets other parts of the page avoid repeating the same button.
  const primaryAction: { label: string; onClick: () => void; disabled?: boolean; kind: 'assign' | 'review' | 'send' } | null =
    !plan
      ? null
      : planEnded
      ? { label: 'Assign next plan', onClick: handleChangePlan, kind: 'assign' }
      : activeCheckIn?.status === 'responded'
        ? { label: CHECKIN_ACTION.review, onClick: handleScrollToCheckIn, kind: 'review' }
        : activeCheckIn?.status === 'pending'
          ? null
          : statusIsUrgent || !hasUnread
            ? { label: isSendingCheckIn ? 'Sending…' : CHECKIN_ACTION.send, onClick: handleStartCheckIn, disabled: isSendingCheckIn, kind: 'send' }
            : null;

  // Same status chip the roster row shows, so the two pages read as one
  const statusChip = urgencyStyle(apiClient.urgency);

  // Build subtitle from status or plan. Urgent statuses get the warning voice
  // with the days detail folded in; everything else keeps a quiet metadata line.
  const headerSubtitle: React.ReactNode = statusIsUrgent && statusLabel
    ? (
      <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-warning font-medium antialiased flex items-center gap-1.5">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {statusLabel}
        {urgentDetail && <span className="text-warning/70 normal-case tracking-normal tabular-nums">· {urgentDetail}</span>}
      </p>
    )
    : (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={cn(
          'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] font-medium leading-none whitespace-nowrap',
          statusChip.chip
        )}>
          <span className={cn('w-1.5 h-1.5 rounded-full', statusChip.dot)} />
          {statusChip.label}
        </span>
        <p className="text-[13px] text-muted-foreground antialiased">
          Client since {format(new Date(apiClient.joinedAt), isThisYear(new Date(apiClient.joinedAt)) ? 'MMM d' : 'MMM d, yyyy')}
          {plan?.workoutsPerWeek ? ` · trains ${plan.workoutsPerWeek}×/week` : ''}
        </p>
      </div>
    );

  // Judged from the client record, not the plan detail: that loads a beat
  // later, and a client mid-load must never be offered the first-plan picker
  const hasNoPlan = !apiClient.activePlan;

  // No plan yet: tabs with nothing in them are just empty rooms, so only
  // the ones with history stay; alone, the plan tab needs no tab bar
  const secondaryTabs = ([
    { id: 'plan' as const, label: 'Training Plan', shortLabel: 'Plan' },
    { id: 'workouts' as const, label: 'Workouts', count: apiClient.completions.length },
    { id: 'history' as const, label: 'Check-ins', count: checkIns.filter(c => c.status === 'completed').length },
  ] as const).filter((tab) => !hasNoPlan || !('count' in tab) || tab.count > 0);

  return (
    <div className="min-h-dvh bg-background pb-24 sm:pb-16">
      <CoachNav activeTab="clients" />

      <div className="max-w-7xl mx-auto px-4 pt-5 sm:px-6 sm:pt-10 lg:px-8">
        {/* One rhythm: 24px between cards in both directions (matching the
            grid gap and the card padding), 32px under the header */}
        <main className="space-y-4 sm:space-y-6">
        {/* Page header: path-style title; "Clients /" crumb is the way back */}
        <div className="animate-enter pb-2" style={{ animationDelay: '0ms' }}>
          <PageHeader
            title={client.name}
            subtitle={headerSubtitle}
            avatar={
              <UserAvatar
                name={client.name}
                avatarUrl={apiClient.user.avatarUrl}
                className="w-12 h-12 sm:w-16 sm:h-16 text-lg sm:text-xl shrink-0"
              />
            }
            breadcrumb={{ label: 'Clients', onClick: () => router.push('/coach') }}
            mobileAction={primaryAction && (
              <Button
                variant="brand"
                onClick={primaryAction.onClick}
                disabled={primaryAction.disabled}
                className="w-full h-11"
              >
                {primaryAction.label}
              </Button>
            )}
            action={
              <div className="flex items-center gap-2.5 shrink-0">
                {primaryAction && (
                  // The page's one lime action, the same Send check-in the check-in page has.
                  // From sm up; on phones it sits under the title row instead
                  // (mobileAction), where it can't squeeze the name into wrapping
                  <Button
                    variant="brand"
                    size="sm"
                    onClick={primaryAction.onClick}
                    disabled={primaryAction.disabled}
                    className="tap-target hidden sm:inline-flex"
                  >
                    {primaryAction.label}
                  </Button>
                )}
                {/* Rare/destructive actions live behind the header overflow,
                    not on the page: the typed-name confirm is the real gate.
                    Quiet ghost beside a primary button; a bordered button when
                    it stands alone, so it reads as a control, not a stray glyph */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={primaryAction ? 'ghost' : 'outline'}
                      size="icon"
                      /* As a ghost the glyph, not the invisible box, is what
                         has to land on the page's right edge */
                      className={cn('h-9 w-9 text-muted-foreground hover:text-foreground tap-target', primaryAction && '-me-2.5')}
                      aria-label="More actions"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => setShowEndConfirm(true)}
                      className="text-destructive-text focus:text-destructive-text"
                    >
                      <UserMinus className="w-4 h-4 me-2" />
                      End coaching relationship
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            }
          />
        </div>

        {/* ── Sections ── */}

        {/* Final week / plan complete: the block's end is the coach's
            next real decision, so it gets said before anything else */}
        {/* A promised plan adjustment that has not happened yet. Goes away on
            its own once the plan is edited or replaced. */}
        {apiClient.planAdjustmentOwed && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between animate-enter"
          >
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-warning-text font-medium antialiased">
                {PLAN_ADJUSTMENT_REMINDER.eyebrow}
              </p>
              <p className="text-sm mt-1 max-w-prose text-pretty antialiased">
                {/* From the client record, not the plan fetch: that one may
                    still be loading, which is not the same as "no plan" */}
                {(apiClient.activePlan ? PLAN_ADJUSTMENT_REMINDER.body : PLAN_ADJUSTMENT_REMINDER.noPlan)(
                  firstName,
                  format(new Date(apiClient.planAdjustmentOwed.promisedAt), 'MMM d')
                )}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={apiClient.activePlan ? handleEditPlan : handleChangePlan}
              className="shrink-0 self-start sm:self-auto active:scale-[0.96] transition-transform duration-150"
            >
              {apiClient.activePlan ? PLAN_ADJUSTMENT_REMINDER.action : 'Assign plan'}
            </Button>
          </div>
        )}

        {plan && planSummary && planEndsOn && (isFinalWeek || planEnded) && (
        <div className="animate-enter" style={{ animationDelay: '30ms' }}>
          <SectionCard>
            {planEnded ? (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-medium antialiased">
                    Plan complete · {planTotalWeeks} {planTotalWeeks === 1 ? 'week' : 'weeks'} · ended {format(planEndsOn, 'MMM d')}
                  </p>
                  {planSummary.planned > 0 && (
                    <>
                      <div className="mt-2.5 flex items-baseline gap-3">
                        <p className="text-[36px] font-bold tracking-tight leading-none antialiased">{planSummary.pct}%</p>
                        <p className="text-sm text-muted-foreground antialiased">
                          {planSummary.completed} of {planSummary.planned} workouts done
                        </p>
                      </div>
                      <div className="mt-3 h-1.5 max-w-md rounded-full bg-muted overflow-hidden" aria-hidden="true">
                        <div className="h-full rounded-full bg-brand" style={{ width: `${planSummary.pct}%` }} />
                      </div>
                      <p className="text-sm text-muted-foreground mt-2.5 max-w-prose text-pretty antialiased">{planSummary.missNote}</p>
                    </>
                  )}
                </div>
                {/* "Assign next plan" is the header's primary action here */}
                <Button
                  variant="outline"
                  onClick={() => {
                    setStartChoice(defaultPlanStart(apiClient.user.timezone));
                    setShowContinueConfirm(true);
                  }}
                  disabled={isContinuingPlan}
                  className="shrink-0 self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5 me-1.5" aria-hidden="true" />
                  {isContinuingPlan ? 'Starting…' : 'Run it again'}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-medium antialiased flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-brand" aria-hidden="true" />
                    Final week · ends {format(planEndsOn, 'EEE, MMM d')}
                  </p>
                  <p className="text-[15px] font-bold tracking-tight mt-1.5 antialiased">
                    {firstName}&apos;s block wraps up this week
                  </p>
                  {/* Assigning starts a plan the same day, so the honest
                      move now is the conversation, not the assign button */}
                  <p className="text-sm text-muted-foreground mt-1 max-w-prose leading-relaxed text-pretty antialiased">
                    Their app will say you&apos;re lining up the next one. A new plan starts the day you
                    assign it, so ask what they want next now and assign it once this one ends.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    onClick={() => {
                      setChatPrefill('You’re into the final week of this block. What do you want the next one to focus on?');
                      chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    <MessageCircle className="w-3.5 h-3.5 me-1.5" aria-hidden="true" />
                    Ask about next block
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => router.push('/coach?view=plans')}
                  >
                    {CREATE_PLAN}
                  </Button>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
        )}

        {/* At-a-glance vitals: where the client is, how consistent they've
            been, what they last did, and where the check-in stands */}
        {plan && weekProgress && (
        <div className="animate-enter" style={{ animationDelay: '60ms' }}>
          <SectionCard>
            {/* Once the plan has ended, the banner above carries the plan,
                the adherence and the final week: the strip keeps only what
                still moves */}
            {/* Five across on desktop get hairline dividers: each rule sits
                a full gap after one cell and a full gap before the next */}
            <div className={cn(
              'grid grid-cols-2 gap-x-6 gap-y-6',
              !planEnded && 'sm:grid-cols-3 lg:grid-cols-5 lg:[&>*+*]:border-s lg:[&>*+*]:border-border/60 lg:[&>*+*]:ps-6'
            )}>
              {!planEnded && (
                <>
                  <Vital label="This week">
                    <div className="flex items-center gap-3">
                      <p>
                        {weekProgress.completed}
                        <span className="text-muted-foreground font-normal">/{weekProgress.total}</span>
                      </p>
                      <div className="flex gap-1 w-full max-w-[72px]" aria-hidden="true">
                        {Array.from({ length: weekProgress.total }, (_, i) => (
                          <div
                            key={i}
                            className={cn(
                              'flex-1 h-1.5 rounded-full',
                              i < weekProgress.completed ? 'bg-brand' : 'bg-muted-foreground/15'
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  </Vital>
                  <Vital
                    label="Plan"
                    sub={
                      planEndsOn
                        ? isFinalWeek
                          ? `Final week · ends ${format(planEndsOn, 'EEE')}`
                          : `Ends ${format(planEndsOn, 'MMM d')}`
                        : undefined
                    }
                  >
                    {planStartsOn ? (
                      <>Starts <span className="text-muted-foreground font-normal">{format(parseISO(planStartsOn), 'EEE')}</span></>
                    ) : (
                      <>Wk {currentWeekNum ?? 1} <span className="text-muted-foreground font-normal">of {planTotalWeeks}</span></>
                    )}
                  </Vital>
                  <Vital
                    label="Adherence"
                    sub={
                      planSummary && planSummary.planned > 0
                        ? `${planSummary.completed} of ${planSummary.planned} so far`
                        : 'None due yet'
                    }
                  >
                    {planSummary && planSummary.planned > 0 ? `${planSummary.pct}%` : '–'}
                  </Vital>
                </>
              )}
              <Vital
                label="Last workout"
                sub={
                  newPlanStarted
                    ? `Plan ${newPlanStarted}`
                    : lastWorkoutName?.title
                }
              >
                {daysAgoLabel(lastWorkoutAt) ?? '–'}
              </Vital>
              {activeCheckIn?.status === 'pending' ? (
                <Vital
                  label="Check-in"
                  sub={`Sent ${formatDistanceToNowStrict(new Date(activeCheckIn.date), { addSuffix: true })}`}
                  action={
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 -me-1.5 text-muted-foreground hover:text-foreground"
                          aria-label="Check-in actions"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setShowUnsendConfirm(true)}>
                          <Undo2 className="w-4 h-4 me-2" />
                          Unsend check-in
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  }
                >
                  {CHECKIN_STATUS.waiting}
                </Vital>
              ) : activeCheckIn?.status === 'responded' ? (
                <Vital
                  label="Check-in"
                  sub={activeCheckIn.clientRespondedAt
                    ? CHECKIN_STATUS.replied(formatDistanceToNowStrict(new Date(activeCheckIn.clientRespondedAt), { addSuffix: true }))
                    : undefined}
                >
                  <button
                    type="button"
                    onClick={handleScrollToCheckIn}
                    className="underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground transition-colors"
                  >
                    {CHECKIN_STATUS.ready}
                  </button>
                </Vital>
              ) : (
                <Vital
                  label="Check-in"
                  sub={lastCheckInAt ? 'Last completed' : undefined}
                  valueClassName={cn(statusIsUrgent && 'text-warning')}
                >
                  {daysAgoLabel(lastCheckInAt) ?? 'None yet'}
                </Vital>
              )}
            </div>
          </SectionCard>
        </div>
        )}

        {/* Check-in section: only when it has something to show: a reply to
            review, recent flags, the "Sent" confirmation, or the send prompt
            when the header's primary action is something other than "Send
            check-in" (the coach must always have some way to start one).
            A check-in that's just waiting lives in the strip's Check-in cell,
            a full-width card for a state with nothing to do was noise, so
            here it only shows the week's flags. Past check-ins live in the
            History tab. */}
        {plan && (
          justSentCheckIn
          || hasRecentFlags
          || activeCheckIn?.status === 'responded'
          || (!activeCheckIn && primaryAction?.kind !== 'send')
        ) && (
        <section ref={checkInRef} className="scroll-mt-16 animate-enter" style={{ animationDelay: '90ms' }}>
          {/* scroll-mt clears the sticky nav (h-12) when "Review check-in" scrolls here */}
          {/* When the card holds only the week's flags (waiting check-in, or no
              check-in with Send in the header), the flags list titles itself: a
              "Check-in" label over it would mislabel it and stack two labels */}
          {!(
            (activeCheckIn?.status === 'pending' || (!activeCheckIn && primaryAction?.kind === 'send'))
            && !justSentCheckIn
          ) && (
            <SectionLabel>{activeCheckIn ? 'Latest check-in' : 'Check-in'}</SectionLabel>
          )}
          <SectionCard>
            <InlineCheckInReview
              client={client}
              activeCheckIn={activeCheckIn}
              plan={plan}
              workoutCompletions={workoutCompletions}
              exerciseFlags={exerciseFlags}
              currentUserId={user?.id ?? ''}
              onCompleteCheckIn={handleCompleteCheckIn}
              onCreateCheckIn={handleCreateCheckIn}
              onUnsendCheckIn={handleUnsendCheckIn}
              pendingHidden={activeCheckIn?.status === 'pending'}
              onMessageAboutFlag={handleMessageAboutFlag}
              justSentFromParent={justSentCheckIn}
              variant="flat"
              hideSendPrompt={primaryAction?.kind === 'send'}
            />
          </SectionCard>
        </section>
        )}

        {/* Chat + tabbed Plan/History. The plan side gets the wider column:
            its rows carry names and results, while a chat thread reads fine
            narrow and sat half empty at equal widths. Matched heights keep
            the pairing tidy on desktop; one column through tablet widths,
            where two columns wrapped the tab labels and truncated the plan
            name. */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6 animate-enter" style={{ animationDelay: '120ms' }}>
          {/* Messages */}
          <section className="lg:col-span-2">
            <div ref={chatRef} className={cn(
              // scroll-mt: scrolled to from "Ask about next block" and flag
              // replies, and its title must not land under the sticky nav
              "bg-card rounded-2xl overflow-hidden lg:h-[480px] flex flex-col scroll-mt-16",
              "border border-border/70",
            )}>
              <div className="px-4 sm:px-6 pt-2 sm:pt-4 pb-0 shrink-0">
                {/* A plain card title, not a tab: there's nothing to switch to.
                    Same bar height and rule as the tab bar in the card beside
                    it, so the two cards share one horizon and the thread
                    scrolls under a line instead of under the title */}
                <div className="flex gap-2 items-center justify-between h-10 border-b border-border">
                  <h2 className="text-base font-semibold antialiased">Messages</h2>
                  <NotificationToggle />
                </div>
              </div>
              <ChatView
                client={client}
                messages={messages}
                currentUserId={user?.id ?? ''}
                currentUserName={user?.name ?? 'Coach'}
                onSendMessage={handleSendMessage}
                hasEarlier={hasEarlierMessages}
                onLoadEarlier={loadEarlierMessages}
                initialPrefill={chatPrefill}
                conversationStarters={coachOpeners(firstName)}
                /* Fixed height below lg so the history scrolls inside the card instead
                   of stretching the page (flex-basis 0 from flex-1 would override h-[…]) */
                heightClass="h-[420px] lg:h-auto lg:flex-1 lg:min-h-0"
                /* Bubbles and composer on the card's content edge, under the title */
                gutterClass="px-4 sm:px-6"
              />
            </div>
          </section>

          {/* Secondary: Tabbed Plan + History.
              Matches the chat card's height on desktop; footers pin to the bottom
              edge (like the chat input) so spare space sits inside the card. */}
          {/* With no plan, picking one is the page's job: first on phones */}
          <section ref={secondaryRef} className={cn('lg:col-span-3', hasNoPlan && 'order-first lg:order-none')}>
            <SectionCard className="lg:h-[480px] lg:flex lg:flex-col">
              {/* Tab bar: labels never wrap; "Training Plan" shortens to
                  "Plan" on phones where three full labels don't fit */}
              {secondaryTabs.length > 1 && (
              <div className="flex gap-5 h-10 border-b border-border mb-4 -mt-2">
                {secondaryTabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSecondaryTab(tab.id)}
                    aria-current={secondaryTab === tab.id ? 'true' : undefined}
                    className={cn(
                      'h-full inline-flex items-center font-mono text-[11px] uppercase tracking-[0.15em] font-medium antialiased transition-colors duration-150 relative tap-target whitespace-nowrap',
                      secondaryTab === tab.id
                        ? 'text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {'shortLabel' in tab ? (
                      <>
                        <span className="sm:hidden">{tab.shortLabel}</span>
                        <span className="hidden sm:inline">{tab.label}</span>
                      </>
                    ) : (
                      tab.label
                    )}
                    {'count' in tab && tab.count > 0 && (
                      /* foreground/70, not muted-foreground: on bg-muted the
                          latter measures 4.35:1 at this size */
                      <span className="ms-1.5 inline-flex items-center justify-center min-w-[18px] px-1 py-0.5 rounded-full bg-muted text-[10px] leading-none tabular-nums text-foreground/70">
                        {tab.count}
                      </span>
                    )}
                    {secondaryTab === tab.id && (
                      <span className="absolute -bottom-px inset-x-0 h-0.5 bg-foreground rounded-full" />
                    )}
                  </button>
                ))}
              </div>
              )}

              {/* Tab content */}
              {secondaryTab === 'plan' || !secondaryTabs.some((t) => t.id === secondaryTab) ? (
                <div ref={planEditorRef} className="lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
                  {plan ? (
                    <>
                      {/* Plan actions row: stacked on phones so the plan
                          name keeps the full width instead of truncating
                          against three action buttons */}
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 lg:shrink-0">
                        <div className="min-w-0">
                          {/* Wraps rather than truncating: no other place
                              on this page shows the full plan name */}
                          <h3 className="text-base font-semibold leading-snug text-balance break-words antialiased">
                            {plan.name}
                          </h3>
                          <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground tabular-nums antialiased mt-1">
                            {planEnded
                              ? 'Plan complete'
                              : planStartsOn
                                ? `Starts ${format(parseISO(planStartsOn), 'EEE, MMM d')}`
                                : `Week ${currentWeekNum ?? 1} of ${planTotalWeeks}`}
                          </p>
                        </div>
                        {/* -ms cancels the first button's padding so the
                            stacked row's icon sits flush with the title */}
                        <div className="flex items-center gap-0.5 shrink-0 -ms-2.5 sm:ms-0">
                          <Button variant="ghost" size="sm" onClick={handleChangePlan} className="ps-2.5 text-muted-foreground hover:text-foreground tap-target">
                            <ArrowLeftRight className="w-3.5 h-3.5 me-1.5" />
                            Change
                          </Button>
                          <Button variant="ghost" size="sm" onClick={handleEditPlan} className="ps-2.5 text-muted-foreground hover:text-foreground tap-target">
                            <Pencil className="w-3.5 h-3.5 me-1.5" />
                            Edit
                          </Button>
                        </div>
                      </div>
                      {/* Full weekly view: scrolls internally if it outgrows the card */}
                      <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
                        <InteractiveWeeklyStrip
                          client={client}
                          plan={plan}
                          currentWeekNumber={currentWeekNum ?? undefined}
                          workoutCompletions={workoutCompletions}
                          onEditPlan={handleEditPlan}
                          variant="flat"
                          flagCounts={flagCountsByCompletion}
                        />
                      </div>
                      {/* Plan meta footer: pinned to the card's bottom edge on desktop */}
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground antialiased pt-3 mt-1 border-t border-border/40 lg:shrink-0 text-pretty leading-relaxed">
                        {planTotalWeeks} {planTotalWeeks === 1 ? 'week' : 'weeks'}
                        {plan.workoutsPerWeek ? ` · ${plan.workoutsPerWeek}×/week` : ''}
                        {client.planStartDate
                          ? ` · ${planStartsOn ? 'Starts' : 'Started'} ${format(parseISO(getPlanStartDay(client.planStartDate, clientTimeZone)), 'MMM d')}`
                          : ''}
                        {plan.sourceTemplateId ? ` · ${firstName}’s copy` : ''}
                      </p>
                    </>
                  ) : !hasNoPlan ? (
                    planError ? (
                      <StateView
                        size="sm"
                        as="h3"
                        art={CLIENT_PLAN_LOAD_ERROR_COPY.art}
                        title={CLIENT_PLAN_LOAD_ERROR_COPY.title(firstName)}
                        tail={CLIENT_PLAN_LOAD_ERROR_COPY.tail}
                        className="lg:flex-1 justify-center"
                      >
                        <Button variant="outline" size="sm" onClick={() => refreshPlan()}>
                          Try again
                        </Button>
                      </StateView>
                    ) : (
                      <div className="flex items-center justify-center py-10 lg:flex-1" role="status">
                        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" aria-hidden="true" />
                        <span className="sr-only">Loading plan</span>
                      </div>
                    )
                  ) : (
                    <FirstPlanPicker
                      firstName={firstName}
                      plans={coachPlans}
                      isLoading={isLoadingCoachPlans}
                      onAssign={handleAssignPlan}
                      onCreate={handleCreateNewPlan}
                      onShowAll={handleChangePlan}
                    />
                  )}
                </div>
              ) : secondaryTab === 'workouts' ? (
                <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:flex lg:flex-col">
                  <WorkoutHistoryPanel
                    completions={apiClient.completions}
                    clientName={client.name}
                    initialCount={5}
                  />
                </div>
              ) : (
                <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:flex lg:flex-col">
                  <CheckInHistoryPanel
                    checkIns={checkIns}
                    clientId={client.id}
                    clientName={client.name}
                    initialCount={3}
                    hasPlan={!!plan}
                    schedule={{
                      enabled:
                        scheduleOverride?.enabled ?? apiClient.checkInScheduleEnabled,
                      intervalDays:
                        scheduleOverride?.intervalDays ?? apiClient.checkInIntervalDays,
                      dayOfWeek:
                        scheduleOverride?.dayOfWeek !== undefined
                          ? scheduleOverride.dayOfWeek
                          : apiClient.checkInDayOfWeek,
                    }}
                    onUpdateSchedule={handleUpdateCheckInSchedule}
                    onEditResponse={handleEditCheckInResponse}
                  />
                </div>
              )}
            </SectionCard>
          </section>
        </div>

        </main>
      </div>

      {/* Modals & Drawers */}
      <PlanSetupModal
        isOpen={showPlanSetupModal}
        onSubmit={handlePlanCreated}
        onClose={() => setShowPlanSetupModal(false)}
      />
      <AssignPlanModal
        isOpen={showAssignPlanModal}
        onClose={() => setShowAssignPlanModal(false)}
        onAssign={handleAssignPlan}
        onUnassign={handleUnassignPlan}
        plans={plansList}
        /* The client trains on their own copy: match against its template */
        currentPlanId={plan?.sourceTemplateId ?? plan?.id}
        clientName={client.name}
        onCreatePlan={handleCreateNewPlan}
      />
      <PlanEditorDrawer
        open={showPlanDrawer}
        onOpenChange={setShowPlanDrawer}
        plan={plan ?? null}
        onUpdatePlan={handleUpdatePlan}
        onRefresh={() => { refreshPlan(); refreshCoachPlans(); }}
      />
      <ConfirmationModal
        isOpen={showContinueConfirm}
        onClose={() => setShowContinueConfirm(false)}
        onConfirm={handleContinuePlan}
        /* The plan name rides in the eyebrow: interpolated into the title,
           balanced wrapping split it mid-name ("Run 4 week / Metabolic…") */
        eyebrow={plan?.name}
        title="Run it again?"
        message={`${firstName} goes back to week 1 with the same workouts, including any edits you made for them. Their completed weeks stay in their history.`}
        confirmLabel="Start week 1"
        icon={RotateCcw}
      >
        <PlanStartChoice options={startOptions} value={startChoice} onChange={setStartChoice} />
      </ConfirmationModal>
      <ConfirmationModal
        isOpen={!!pendingAssign}
        onClose={() => setPendingAssign(null)}
        onConfirm={confirmAssign}
        eyebrow={pendingAssign?.planName}
        title={`When does ${firstName} start?`}
        message="Weeks run Monday to Sunday on their calendar. Start now with what's left of this week, or give them a full first week."
        confirmLabel="Assign plan"
        icon={CalendarDays}
      >
        <PlanStartChoice options={startOptions} value={startChoice} onChange={setStartChoice} />
      </ConfirmationModal>
      <ConfirmationModal
        isOpen={showUnsendConfirm}
        onClose={() => setShowUnsendConfirm(false)}
        onConfirm={async () => {
          await handleUnsendCheckIn();
          setShowUnsendConfirm(false);
        }}
        title="Unsend this check-in?"
        message={`${firstName} won’t see it anymore. You can send a new one any time.`}
        confirmLabel="Unsend"
        icon={Undo2}
      />
      <ConfirmationModal
        isOpen={showEndConfirm}
        onClose={() => setShowEndConfirm(false)}
        onConfirm={handleEndRelationship}
        title="End Coaching Relationship"
        message={`Stop coaching ${client.name}? They'll be removed from your roster.`}
        warningMessage={
          apiClient.isSample
            ? 'This is your sample client. It and all its generated data will be deleted.'
            : 'Their plan is removed and messaging closes for both of you. Nothing is deleted. You can restore them from Past clients on the Clients page.'
        }
        confirmLabel="End Coaching"
        confirmVariant="destructive"
        icon={UserMinus}
        /* Typing the name makes ending a real coaching relationship a
           deliberate act: the sample client stays one-tap disposable */
        requireText={apiClient.isSample ? undefined : client.name}
      />
    </div>
  );
}
