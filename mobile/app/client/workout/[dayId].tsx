import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { haptic } from '@/lib/haptics';
import { format } from 'date-fns';
import type { WorkoutExercise } from '@logbook/shared/types/api';
import { exerciseLabel, groupBySuperset, groupContaining, isSuperset, restAfterSet } from '@logbook/shared/superset';
import { FLAG_ERROR, RESET_WORKOUT_COPY, RESTART_WORKOUT_COPY } from '@logbook/shared/client-copy';
import {
  FINISH_PARTIAL_COPY,
  finishPartialMessage,
  formatExercisePrescription,
  getCompletedSetsCount,
  getLoggedSetsCount,
  getNextIncompleteExerciseId,
  hasLoggedProgress,
  isExerciseComplete,
  NOTHING_LOGGED_COPY,
  stripDayPrefix,
} from '@logbook/shared/workout-execution';
import { apiFetch } from '@/lib/api';
import { useWorkoutExecution } from '@/hooks/useWorkoutExecution';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useWorkoutClock } from '@/hooks/useWorkoutClock';
import { useClientWeekOverview } from '@/hooks/useClientWeek';
import { formatWorkoutClock, WORKOUT_CLOCK_LABEL } from '@logbook/shared/workout-clock';
import { Button, EmptyState, Eyebrow, LoadingScreen } from '@/components/ui';
import { WORKOUT_LOAD_ERROR_COPY, WORKOUT_NOT_FOUND_COPY } from '@logbook/shared/state-copy';
import { FadeInUp, MeterFill, PopIn } from '@/components/motion';
import { ExerciseCard } from '@/components/workout/ExerciseCard';
import { FlagMessageSheet } from '@/components/workout/FlagMessageSheet';
import { KeypadDoneBar } from '@/components/workout/KeypadDoneBar';
import { EffortPicker } from '@/components/EffortPicker';
import { buildFlagMessageContent } from '@logbook/shared/flag-message';
import { workoutTitle } from '@logbook/shared/progress';
import { parseSessionName } from '@logbook/shared/parse-session-name';
import { AUTO_FINISHED_COPY } from '@logbook/shared/auto-finish';
import { useAnnounce } from '@/lib/a11y';
import { weekCompletedBy, type CompletedWeek } from '@logbook/shared/week-complete';
import { WeekCompleteCelebration } from '@/components/workout/WeekCompleteCelebration';

const FINISH_BAR_HEIGHT = 56 + 24;
const LIST_PADDING_TOP = 16;

/**
 * Workout execution: the web's ClientWorkoutExecution, one screen: sticky
 * header with progress, the exercise list (expand → set table), flags and
 * "message coach", a finish bar, and the celebration with an effort rating.
 * All the saving logic is in useWorkoutExecution; this file is the chrome.
 */
export default function WorkoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dayId } = useLocalSearchParams<{ dayId: string }>();
  const { weightUnit } = useCurrentUser();
  const {
    day,
    exercises,
    completion,
    completionId,
    isReadOnly,
    stats,
    saveError,
    error,
    isLoading,
    restartWorkout,
    discardWorkout,
    toggleSet,
    updateSet,
    toggleFlag,
    updateFlagNote,
    finishWorkout,
  } = useWorkoutExecution(dayId ?? null);
  useAnnounce(saveError);
  const clockSec = useWorkoutClock({
    startedAt: completion?.startedAt,
    durationSec: completion?.durationSec,
    isFinished: isReadOnly,
  });

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [messageExercise, setMessageExercise] = useState<WorkoutExercise | null>(null);
  const [celebration, setCelebration] = useState<{ exercisesDone: number; exercisesTotal: number; durationMin: number } | null>(null);
  // Set when the workout just finished was the week's last one open
  const [completedWeek, setCompletedWeek] = useState<CompletedWeek | null>(null);
  const { weekOverview } = useClientWeekOverview();
  const [isSavingRating, setIsSavingRating] = useState(false);

  const scrollRef = useRef<ScrollView>(null);
  const listRef = useRef<View>(null);
  // Keyed by each group's first exercise: a superset scrolls in label first
  const groupRefs = useRef<Map<string, View>>(new Map());

  // Measured when needed, against the list itself: an onLayout y is relative
  // to the card's own wrapper, which put every card at the top of the list.
  const scrollToGroup = useCallback((firstExerciseId: string) => {
    const group = groupRefs.current.get(firstExerciseId);
    const list = listRef.current;
    if (!group || !list) return;
    group.measureLayout(list, (_x, y) =>
      scrollRef.current?.scrollTo({ y: Math.max(0, LIST_PADDING_TOP + y - 12), animated: true })
    );
  }, []);

  // Auto-expand the first incomplete exercise once. Viewing does not start
  // the workout; the first interaction does.
  const didAutoExpand = useRef(false);
  useEffect(() => {
    if (didAutoExpand.current || !day || isReadOnly || exercises.length === 0) return;
    didAutoExpand.current = true;
    setExpandedId(getNextIncompleteExerciseId(exercises) || exercises[0].workoutExerciseId);
  }, [day, exercises, isReadOnly]);

  // Auto-advance: when the exercise being looked at just got completed, open
  // the next incomplete one and bring it into view.
  const completeIds = useRef<Set<string> | null>(null);
  // The finished exercise's rest, counted down at the top of the next one
  const [restBefore, setRestBefore] = useState<{ workoutExerciseId: string; seconds: number } | null>(null);
  useEffect(() => {
    if (isReadOnly || exercises.length === 0) return;
    const now = new Set(exercises.filter(isExerciseComplete).map((e) => e.workoutExerciseId));
    if (completeIds.current === null) {
      completeIds.current = now;
      return;
    }
    const prev = completeIds.current;
    completeIds.current = now;
    // A superset advances once all of it is done, since its sets alternate
    const openGroup = groupContaining(exercises, expandedId);
    if (
      openGroup.length > 0 &&
      openGroup.every((e) => now.has(e.workoutExerciseId)) &&
      !openGroup.every((e) => prev.has(e.workoutExerciseId))
    ) {
      const next = exercises.find((e) => !isExerciseComplete(e));
      if (next) {
        setExpandedId(next.workoutExerciseId);
        // A superset opens as one station: bring all of it into view, label included
        const target = groupContaining(exercises, next.workoutExerciseId)[0] ?? next;
        const rest = restAfterSet(openGroup, openGroup.length - 1);
        setRestBefore(rest ? { workoutExerciseId: target.workoutExerciseId, seconds: rest } : null);
        setTimeout(() => scrollToGroup(target.workoutExerciseId), 50);
      } else {
        setExpandedId(null);
        setRestBefore(null);
      }
    }
  }, [exercises, expandedId, isReadOnly, scrollToGroup]);

  const groupRef = (firstExerciseId: string) => (node: View | null) => {
    if (node) groupRefs.current.set(firstExerciseId, node);
    else groupRefs.current.delete(firstExerciseId);
  };

  // A superset opens and closes as one station: its sets alternate, so every
  // member stays open while any of them is
  const openIds = new Set(groupContaining(exercises, expandedId).map((e) => e.workoutExerciseId));

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/client');
  }, [router]);

  const finishingRef = useRef(false);
  const completeWorkout = useCallback(async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setIsFinishing(true);
    const startTime = completion?.startedAt ? new Date(completion.startedAt).getTime() : Date.now();
    const summary = {
      exercisesDone: stats.exercisesDone,
      exercisesTotal: stats.exercisesTotal,
      durationMin: Math.round((Date.now() - startTime) / 60000),
    };
    try {
      const result = await finishWorkout();
      haptic.success();
      // The last workout of the week gets the week-complete screen
      setCompletedWeek(weekCompletedBy(weekOverview, dayId));
      // The server's duration is what the Today card and the coach see; show
      // the same number here rather than the phone's own estimate.
      const durationSec = result?.durationSec;
      setCelebration(durationSec != null ? { ...summary, durationMin: Math.max(1, Math.round(durationSec / 60)) } : summary);
    } catch (err) {
      finishingRef.current = false;
      setIsFinishing(false);
      haptic.error();
      Alert.alert('Not finished yet', err instanceof Error && err.message ? err.message : 'Failed to finish the workout. Try again.');
    }
  }, [completion, stats, finishWorkout, weekOverview, dayId]);

  const onFinishPress = () => {
    // Nothing logged isn't a workout; say how to finish instead
    if (getLoggedSetsCount(exercises) === 0) {
      Alert.alert(NOTHING_LOGGED_COPY.title, NOTHING_LOGGED_COPY.body, [{ text: NOTHING_LOGGED_COPY.dismiss }]);
      return;
    }
    if (stats.exercisesDone === stats.exercisesTotal) {
      void completeWorkout();
      return;
    }
    Alert.alert(FINISH_PARTIAL_COPY.title, finishPartialMessage(stats.exercisesDone, stats.exercisesTotal), [
      { text: FINISH_PARTIAL_COPY.cancel, style: 'cancel' },
      { text: FINISH_PARTIAL_COPY.confirm, onPress: () => void completeWorkout() },
    ]);
  };

  const onRestartPress = () => {
    haptic.warning();
    Alert.alert(RESTART_WORKOUT_COPY.title, `${RESTART_WORKOUT_COPY.message} ${RESTART_WORKOUT_COPY.warning}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: RESTART_WORKOUT_COPY.confirm,
        style: 'destructive',
        onPress: async () => {
          if (isRestarting) return;
          setIsRestarting(true);
          try {
            await restartWorkout();
            didAutoExpand.current = false;
            completeIds.current = null;
            setExpandedId(null);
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

  // Back to not started: for a Start tapped by mistake, or a session the
  // client won't finish. Without it the clock runs on with no way out.
  const onResetPress = () => {
    haptic.warning();
    const message = hasLoggedProgress(exercises)
      ? `${RESET_WORKOUT_COPY.message} ${RESET_WORKOUT_COPY.warning}`
      : RESET_WORKOUT_COPY.message;
    Alert.alert(RESET_WORKOUT_COPY.title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: RESET_WORKOUT_COPY.confirm,
        style: 'destructive',
        onPress: async () => {
          if (isResetting) return;
          setIsResetting(true);
          try {
            await discardWorkout();
            didAutoExpand.current = false;
            completeIds.current = null;
            setExpandedId(null);
            setRestBefore(null);
          } catch {
            haptic.error();
            Alert.alert(RESET_WORKOUT_COPY.failed);
          } finally {
            setIsResetting(false);
          }
        },
      },
    ]);
  };

  const onToggleFlag = async (workoutExerciseId: string) => {
    haptic.tap();
    const wasFlagged = Boolean(exercises.find((e) => e.workoutExerciseId === workoutExerciseId)?.flag);
    const ok = await toggleFlag(workoutExerciseId);
    if (!ok) {
      haptic.error();
      Alert.alert(wasFlagged ? FLAG_ERROR.remove : FLAG_ERROR.save);
    }
  };

  const sendMessage = async (content: string) => {
    if (!messageExercise) return;
    const setsCompleted = getCompletedSetsCount(messageExercise);
    await apiFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        content: buildFlagMessageContent({
          exerciseName: messageExercise.exercise.name,
          prescription: formatExercisePrescription(messageExercise, weightUnit),
          setsCompleted,
          totalSets: messageExercise.sets,
          flagNote: messageExercise.flag?.note,
          question: content,
        }),
        exerciseReferenceId: messageExercise.workoutExerciseId,
        ...(completionId ? { workoutReferenceId: completionId } : {}),
      }),
    });
    setMessageExercise(null);
  };

  const rateEffort = async (rating: 'EASY' | 'MEDIUM' | 'HARD') => {
    if (isSavingRating) return;
    setIsSavingRating(true);
    if (completionId) {
      try {
        await apiFetch(`/api/client/workout/${completionId}/finish`, {
          method: 'POST',
          body: JSON.stringify({ effortRating: rating }),
        });
      } catch {
        // Non-critical: the rating can be given from Today later
      }
    }
    router.replace('/client');
  };

  if (isLoading) return <LoadingScreen />;

  if (error || !day) {
    const copy = error ? WORKOUT_LOAD_ERROR_COPY : WORKOUT_NOT_FOUND_COPY;
    return (
      <View className="flex-1 justify-center bg-background px-5" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <EmptyState art={copy.art} title={copy.title} tail={copy.tail}>
          <Button variant="primary" className="w-full" onPress={goBack}>{copy.back}</Button>
        </EmptyState>
      </View>
    );
  }

  if (celebration && completedWeek) {
    return (
      <WeekCompleteCelebration
        week={completedWeek}
        workoutTitle={workoutTitle(day.name ?? 'Workout')}
        durationMin={celebration.durationMin}
        onRate={(rating) => void rateEffort(rating)}
        onSkip={() => router.replace('/client')}
        isSavingRating={isSavingRating}
      />
    );
  }

  if (celebration) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6" style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 24 }}>
        <View className="mb-8 items-center">
          <PopIn className="mb-5 h-20 w-20 items-center justify-center rounded-full bg-brand">
            <Feather name="check" size={40} color="#1e2702" />
          </PopIn>
          <Eyebrow className="mb-1.5">Workout complete</Eyebrow>
          <Text accessibilityRole="header" className="text-center font-sans-bold text-2xl tracking-tight text-foreground">{workoutTitle(day.name ?? 'Workout')}</Text>
        </View>
        <FadeInUp delay={80} className="mb-10 w-full max-w-xs flex-row gap-3">
          <View className="flex-1 items-center rounded-xl bg-muted/60 px-3 py-6">
            <Text className="font-mono-bold text-2xl text-foreground">
              {celebration.exercisesDone}/{celebration.exercisesTotal}
            </Text>
            <Eyebrow className="mt-2">Exercises</Eyebrow>
          </View>
          <View className="flex-1 items-center rounded-xl bg-muted/60 px-3 py-6">
            <Text className="font-mono-bold text-2xl text-foreground">{celebration.durationMin}</Text>
            <Eyebrow className="mt-2">Minutes</Eyebrow>
          </View>
        </FadeInUp>
        <FadeInUp delay={140} className="w-full items-center">
          <Eyebrow className="mb-4">How did that feel?</Eyebrow>
          <View className="w-full">
            <EffortPicker onPick={(rating) => void rateEffort(rating)} disabled={isSavingRating} />
          </View>
        </FadeInUp>
        <Pressable onPress={() => router.replace('/client')} disabled={isSavingRating} accessibilityRole="button" className="mt-8 min-h-[44px] justify-center px-4">
          <Eyebrow>Skip for now</Eyebrow>
        </Pressable>
      </View>
    );
  }

  const pct = stats.exercisesTotal > 0 ? Math.round((stats.exercisesDone / stats.exercisesTotal) * 100) : 0;
  const eyebrow = [
    // The day the coach named it, like the Today card, else its place in the week
    (parseSessionName(day.name ?? '').day ?? day.orderIndex) ? `Day ${parseSessionName(day.name ?? '').day ?? day.orderIndex}` : null,
    isReadOnly && completion?.completedAt ? format(new Date(completion.completedAt), 'MMM d') : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header: the web's WorkoutHeader: back + count row, eyebrow, full title, volt progress bar */}
      <View className="border-b border-border bg-background px-4 pb-4" style={{ paddingTop: insets.top }}>
        <View className="min-h-12 flex-row items-center justify-between">
          <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" className="-ml-2 h-11 w-11 items-center justify-center active:opacity-70">
            <Feather name="arrow-left" size={20} color="#0a0a0a" />
          </Pressable>
          <View className="flex-row items-center gap-1">
            {clockSec !== undefined ? (
              <View
                accessible
                accessibilityRole="timer"
                accessibilityLabel={`${WORKOUT_CLOCK_LABEL} ${formatWorkoutClock(clockSec)}`}
                // The header button's own padding already spaces it from the clock
                className={`${isReadOnly || completionId ? '' : 'mr-2 '}flex-row items-center gap-1`}
              >
                <Feather name="clock" size={13} color="#737373" />
                <Text className="font-mono text-sm text-muted-foreground" style={{ fontVariant: ['tabular-nums'] }}>
                  {formatWorkoutClock(clockSec)}
                </Text>
              </View>
            ) : null}
            {isReadOnly ? (
              <Pressable onPress={onRestartPress} disabled={isRestarting} hitSlop={8} accessibilityRole="button" accessibilityLabel="Restart workout" className="h-10 w-10 items-center justify-center active:opacity-70">
                <Feather name="rotate-ccw" size={18} color="#737373" />
              </Pressable>
            ) : completionId ? (
              <Pressable onPress={onResetPress} disabled={isResetting} hitSlop={8} accessibilityRole="button" accessibilityLabel={RESET_WORKOUT_COPY.label} className="h-10 w-10 items-center justify-center active:opacity-70">
                <Feather name="rotate-ccw" size={18} color="#737373" />
              </Pressable>
            ) : null}
            <Text className="font-mono-bold text-sm text-foreground">
              {stats.exercisesDone}
              <Text className="text-muted-foreground">/{stats.exercisesTotal}</Text>
            </Text>
          </View>
        </View>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <Text accessibilityRole="header" className="mt-1 font-sans-bold text-2xl leading-7 tracking-tight text-foreground">
          {stripDayPrefix(day.name ?? 'Workout')}
        </Text>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Workout progress"
          accessibilityValue={{ min: 0, max: stats.exercisesTotal, now: stats.exercisesDone }}
          className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <MeterFill pct={pct} />
        </View>
      </View>

      {saveError ? (
        <View className="bg-warning/10 px-4 py-2">
          <Text className="font-sans text-xs text-warning-text">{saveError}</Text>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        className="flex-1"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: LIST_PADDING_TOP, paddingBottom: (isReadOnly ? 32 : FINISH_BAR_HEIGHT) + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View ref={listRef}>
          {isReadOnly && completion?.autoFinishedAt ? (
            <View className="mb-4 rounded-xl bg-muted px-3.5 py-3">
              <Text className="font-sans text-sm leading-5 text-muted-foreground">
                <Text className="font-sans-semibold text-foreground">{AUTO_FINISHED_COPY.label}.</Text> {AUTO_FINISHED_COPY.client}
              </Text>
            </View>
          ) : null}
          <View className="mb-1 flex-row items-baseline justify-between px-1">
            <Eyebrow>Exercises</Eyebrow>
            <Text className="font-mono text-[11px] text-muted-foreground">
              {stats.exercisesDone}/{exercises.length}
            </Text>
          </View>
          {groupBySuperset(exercises).map((group, groupIndex) => {
            const card = (exercise: WorkoutExercise, memberIndex: number) => (
              <View key={exercise.workoutExerciseId}>
                <ExerciseCard
                  exercise={exercise}
                  exerciseLabel={exerciseLabel(groupIndex + 1, memberIndex, group.length)}
                  isExpanded={openIds.has(exercise.workoutExerciseId)}
                  onToggleExpand={() => {
                    setExpandedId(openIds.has(exercise.workoutExerciseId) ? null : exercise.workoutExerciseId);
                    // Choosing an exercise by hand ends the rest the last one handed over
                    setRestBefore(null);
                  }}
                  onToggleSet={toggleSet}
                  onUpdateSet={updateSet}
                  onToggleFlag={() => void onToggleFlag(exercise.workoutExerciseId)}
                  onUpdateFlagNote={(note) => updateFlagNote(exercise.workoutExerciseId, note)}
                  onMessageCoach={() => setMessageExercise(exercise)}
                  restSeconds={restAfterSet(group, memberIndex)}
                  restBefore={restBefore?.workoutExerciseId === exercise.workoutExerciseId ? restBefore.seconds : null}
                  onSkipRestBefore={() => setRestBefore(null)}
                  isReadOnly={isReadOnly}
                />
              </View>
            );
            if (!isSuperset(group)) {
              return (
                <View key={group[0].workoutExerciseId} ref={groupRef(group[0].workoutExerciseId)} className="border-b border-border/50 py-1.5">
                  {card(group[0], 0)}
                </View>
              );
            }
            return (
              <View key={group[0].workoutExerciseId} ref={groupRef(group[0].workoutExerciseId)} className="border-b border-border/50 py-3.5">
                <View className="mb-1 flex-row items-center gap-1.5">
                  <Feather name="link" size={12} color="#737373" />
                  <Eyebrow>Superset · Alternate sets</Eyebrow>
                </View>
                <View className="border-l-2 border-brand/60 pl-3">{group.map((exercise, i) => card(exercise, i))}</View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {!isReadOnly ? (
        <View className="absolute inset-x-0 bottom-0 border-t border-border bg-background/95 px-4 pt-3" style={{ paddingBottom: Math.max(12, insets.bottom) }}>
          <Button
            variant={stats.exercisesDone === stats.exercisesTotal ? 'brand' : 'primary'}
            onPress={onFinishPress}
            loading={isFinishing}
          >
            {stats.exercisesDone === stats.exercisesTotal
              ? 'Finish workout'
              : `Finish workout  ${stats.exercisesDone}/${stats.exercisesTotal}`}
          </Button>
        </View>
      ) : null}

      <FlagMessageSheet exercise={messageExercise} onClose={() => setMessageExercise(null)} onSend={sendMessage} />
      <KeypadDoneBar />
    </KeyboardAvoidingView>
  );
}
