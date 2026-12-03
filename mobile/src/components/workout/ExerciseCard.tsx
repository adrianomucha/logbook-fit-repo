import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { WorkoutExercise } from '@logbook/shared/types/api';
import {
  carriedWeight,
  formatExercisePrescription,
  formatLastCompact,
  getCompletedSetsCount,
  isExerciseComplete,
  isSetCompleted,
  parseTargetReps,
  parseTargetSeconds,
  parseTargetWeight,
} from '@logbook/shared/workout-execution';
import { weightUnitLabel } from '@logbook/shared/weight-units';
import { FLAG_COPY, flagNoteLabel, skipRestBeforeLabel, skipRestLabel } from '@logbook/shared/client-copy';
import { PRESS_SCALE_SMALL } from '@logbook/shared/motion';
import { Eyebrow } from '@/components/ui';
import { CheckCircle, FadeInUp, PressableScale } from '@/components/motion';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { SET_COLS, SetRow } from './SetRow';
import { RestTimer } from './RestTimer';
import { haptic } from '@/lib/haptics';
import { useAnnounce } from '@/lib/a11y';

interface ExerciseCardProps {
  exercise: WorkoutExercise;
  /** "4" standalone, "4A"/"4B" inside a superset */
  exerciseLabel: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleSet: (workoutExerciseId: string, setNumber: number) => void;
  onUpdateSet: (workoutExerciseId: string, setNumber: number, patch: { actualReps?: number; actualWeight?: number }) => void;
  onToggleFlag: () => void;
  onUpdateFlagNote: (note: string) => void;
  onMessageCoach: () => void;
  /** Rest after each set, from the coach; null when there is none (or mid-superset) */
  restSeconds?: number | null;
  /** Rest left over from the exercise just finished, counted down before this one starts */
  restBefore?: number | null;
  onSkipRestBefore?: () => void;
  isReadOnly?: boolean;
}

/** One exercise: the row that expands into coach note, flag, and the set table: the web's ExerciseCard. */
export function ExerciseCard({
  exercise,
  exerciseLabel,
  isExpanded,
  onToggleExpand,
  onToggleSet,
  onUpdateSet,
  onToggleFlag,
  onUpdateFlagNote,
  onMessageCoach,
  restSeconds = null,
  restBefore = null,
  onSkipRestBefore,
  isReadOnly = false,
}: ExerciseCardProps) {
  const isComplete = isExerciseComplete(exercise);
  const completedSets = getCompletedSetsCount(exercise);
  const isFlagged = !!exercise.flag;
  const flagNote = exercise.flag?.note ?? '';
  const displayLabel = exerciseLabel.replace(/^\d+/, (n) => n.padStart(2, '0'));
  const { weightUnit } = useCurrentUser();
  const prescription = formatExercisePrescription(exercise, weightUnit);
  const isTime = exercise.trackingType === 'TIME';
  const setNumbers = Array.from({ length: exercise.sets }, (_, i) => i + 1);

  // The flag editor is open only while the athlete is writing the note.
  // Otherwise the flag is a one-line summary, so it never sits open above
  // every set, and removal always asks first because it deletes the note.
  const [isEditingFlag, setIsEditingFlag] = useState(false);
  const [isConfirmingRemove, setIsConfirmingRemove] = useState(false);
  useAnnounce(isConfirmingRemove ? FLAG_COPY.confirmTitle : null);
  // The set whose rest is counting down under it
  const [restingAfterSet, setRestingAfterSet] = useState<number | null>(null);

  // A closed card drops its rest: reopening it later must not restart one
  useEffect(() => {
    if (!isExpanded) setRestingAfterSet(null);
  }, [isExpanded]);

  const toggleSet = (setNumber: number) => {
    const wasCompleted = isSetCompleted(exercise.setCompletions, setNumber);
    onToggleSet(exercise.workoutExerciseId, setNumber);
    // Starting this exercise ends the rest before it
    if (restBefore) onSkipRestBefore?.();
    if (wasCompleted) {
      if (restingAfterSet === setNumber) setRestingAfterSet(null);
      return;
    }
    // Rest only when a set is still to come: the last one moves on instead
    const setsLeft = setNumbers.filter((n) => n !== setNumber && !isSetCompleted(exercise.setCompletions, n)).length;
    setRestingAfterSet(restSeconds && setsLeft > 0 ? setNumber : null);
  };

  // Collapsing the exercise, or the flag going away, folds the editor shut
  useEffect(() => {
    if (!isExpanded || !isFlagged) {
      setIsEditingFlag(false);
      setIsConfirmingRemove(false);
    }
  }, [isExpanded, isFlagged]);

  const addFlag = () => {
    onToggleFlag();
    setIsEditingFlag(true);
  };
  const finishFlag = () => {
    setIsEditingFlag(false);
    setIsConfirmingRemove(false);
  };
  const confirmRemoveFlag = () => {
    onToggleFlag();
    finishFlag();
  };

  // The countdown lives under the next set still to be done. One timer per
  // exercise keeps a 3-set plank from stacking three stopwatches, and the
  // timer moves down on its own as each set completes.
  const nextSetNumber = isTime ? setNumbers.find((n) => !isSetCompleted(exercise.setCompletions, n)) : undefined;

  // Toggle every set in one go: completing also persists actuals per set,
  // exactly like a per-set tap, so bulk-completed exercises still log data.
  const toggleAll = () => {
    if (isReadOnly) return;
    // The whole exercise in one go weighs more than a single set's tick
    if (!isComplete) haptic.press();
    const targets = isComplete
      ? setNumbers.filter((n) => isSetCompleted(exercise.setCompletions, n))
      : setNumbers.filter((n) => !isSetCompleted(exercise.setCompletions, n));
    for (const setNumber of targets) {
      if (!isComplete) {
        const sc = exercise.setCompletions.find((s) => s.setNumber === setNumber);
        const reps =
          sc?.actualReps ??
          (isTime ? parseTargetSeconds(exercise.reps ?? undefined) : parseTargetReps(exercise.reps ?? undefined));
        const weight = sc?.actualWeight ?? parseTargetWeight(exercise.weight ?? undefined);
        const patch: { actualReps?: number; actualWeight?: number } = {};
        if (reps != null) patch.actualReps = reps;
        if (weight != null) patch.actualWeight = weight;
        if (Object.keys(patch).length > 0) onUpdateSet(exercise.workoutExerciseId, setNumber, patch);
      }
      onToggleSet(exercise.workoutExerciseId, setNumber);
    }
  };

  return (
    <View>
      <View className="min-h-[56px] flex-row items-center gap-3.5">
        <Pressable
          onPress={onToggleExpand}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          className="flex-1 flex-row items-center gap-3.5 rounded-lg py-2.5 active:bg-muted/30"
        >
          <Text
            className={`w-7 text-right font-mono-medium text-[11px] ${isComplete ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            {displayLabel}
          </Text>
          <View className="flex-1 gap-0.5">
            <View className="flex-row items-center gap-1.5">
              <Text
                className={`shrink font-sans-semibold text-[15px] tracking-tight ${isComplete ? 'text-muted-foreground' : 'text-foreground'}`}
                numberOfLines={1}
              >
                {exercise.exercise.name}
              </Text>
              {isFlagged ? <View className="h-1.5 w-1.5 rounded-full bg-warning" /> : null}
            </View>
            <Text className="font-mono text-xs text-muted-foreground">
              {prescription}
              {completedSets > 0 && !isComplete ? (
                <Text className="font-mono-bold text-foreground">{`  ${completedSets}/${exercise.sets}`}</Text>
              ) : null}
            </Text>
          </View>
        </Pressable>

        <PressableScale
          scaleTo={PRESS_SCALE_SMALL}
          onPress={toggleAll}
          disabled={isReadOnly}
          accessibilityRole="button"
          accessibilityState={{ checked: isComplete }}
          accessibilityLabel={isComplete ? 'Mark all sets incomplete' : 'Mark all sets complete'}
          hitSlop={8}
        >
          <CheckCircle checked={isComplete} />
        </PressableScale>
      </View>

      {isExpanded ? (
        <FadeInUp className="gap-3.5 pb-4 pl-[42px] pr-1 pt-1.5">
          {restBefore && !isReadOnly ? (
            <RestTimer
              seconds={restBefore}
              skipLabel={skipRestBeforeLabel(exercise.exercise.name)}
              onSkip={() => onSkipRestBefore?.()}
            />
          ) : null}

          {exercise.coachNotes ? (
            <Text className="border-l-2 border-brand pl-3 font-sans text-sm leading-5 text-foreground/75">
              {exercise.coachNotes}
            </Text>
          ) : null}

          <View>
            <View className="flex-row items-center gap-2 pb-1">
              <Text style={{ width: SET_COLS.set }} className="font-mono text-[10px] uppercase tracking-[1.4px] text-muted-foreground">
                Set
              </Text>
              <Text className="flex-1 font-mono text-[10px] uppercase tracking-[1.4px] text-muted-foreground">Last</Text>
              {/* The athlete's own unit: the cells below show and take it */}
              <Text style={{ width: SET_COLS.weight }} className="text-center font-mono text-[10px] uppercase tracking-[1.4px] text-muted-foreground">
                {weightUnitLabel(weightUnit)}
              </Text>
              <Text style={{ width: SET_COLS.reps }} className="text-center font-mono text-[10px] uppercase tracking-[1.4px] text-muted-foreground">
                {isTime ? 'Sec' : 'Reps'}
              </Text>
              <View style={{ width: SET_COLS.check }} />
            </View>
            {setNumbers.map((setNumber, idx) => {
              const sc = exercise.setCompletions.find((s) => s.setNumber === setNumber);
              return (
                <View
                  // weightUnit re-seeds the inputs if the unit resolves after
                  // first paint: the cell text must match how it's read back.
                  // Nothing that changes while typing may go in this key: a
                  // new key remounts the row and closes the keyboard.
                  key={`${setNumber}-${weightUnit}`}
                >
                  <SetRow
                    setNumber={setNumber}
                    trackingType={exercise.trackingType}
                    repsTarget={exercise.reps ?? undefined}
                    weightTarget={exercise.weight ?? undefined}
                    weightUnit={weightUnit}
                    actualReps={sc?.actualReps ?? null}
                    actualWeight={sc?.actualWeight ?? null}
                    carriedWeight={isReadOnly ? null : carriedWeight(exercise.setCompletions, setNumber)}
                    previous={exercise.lastPerformance ? formatLastCompact(exercise.lastPerformance, isTime, weightUnit) : undefined}
                    completed={!!sc?.completed}
                    onToggle={() => toggleSet(setNumber)}
                    onChangeReps={(reps) => onUpdateSet(exercise.workoutExerciseId, setNumber, { actualReps: reps })}
                    onChangeWeight={(weight) => onUpdateSet(exercise.workoutExerciseId, setNumber, { actualWeight: weight })}
                    isReadOnly={isReadOnly}
                    showDivider={idx > 0}
                    showTimer={setNumber === nextSetNumber}
                  />
                  {restSeconds && restingAfterSet === setNumber && !isReadOnly ? (
                    <RestTimer seconds={restSeconds} skipLabel={skipRestLabel(setNumber)} onSkip={() => setRestingAfterSet(null)} />
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Flag: lives at the end of the exercise, after the sets. A quiet
              action until used, then a one-line summary; the editor opens
              only while the note is being written. */}
          {isFlagged && isEditingFlag && !isReadOnly ? (
            <View className="rounded-lg border border-warning/20 bg-warning/5 p-3">
              <View className="mb-2 flex-row items-center gap-2">
                <Feather name="flag" size={16} color="#f59f0a" />
                <Text className="flex-1 font-sans-medium text-sm text-foreground">{FLAG_COPY.title}</Text>
                <Text className="font-mono text-xs text-muted-foreground">{flagNote.length}/200</Text>
              </View>
              <TextInput
                className="min-h-11 rounded-lg border border-input bg-background px-3 font-sans text-base text-foreground"
                placeholder={FLAG_COPY.placeholder}
                placeholderTextColor="#737373"
                value={flagNote}
                onChangeText={onUpdateFlagNote}
                maxLength={200}
                autoFocus
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
                onSubmitEditing={finishFlag}
                accessibilityLabel={flagNoteLabel(exercise.exercise.name)}
              />
              {isConfirmingRemove ? (
                <View className="mt-2 flex-row items-center justify-between gap-3">
                  <View className="flex-1">
                    <Text className="font-sans-medium text-sm text-foreground">{FLAG_COPY.confirmTitle}</Text>
                    <Text className="font-sans text-xs text-muted-foreground">{FLAG_COPY.confirmBody}</Text>
                  </View>
                  <View className="flex-row items-center gap-4">
                    <Pressable
                      onPress={() => setIsConfirmingRemove(false)}
                      hitSlop={8}
                      accessibilityRole="button"
                      className="min-h-[44px] justify-center"
                    >
                      <Text className="font-sans-medium text-sm text-foreground">{FLAG_COPY.confirmKeep}</Text>
                    </Pressable>
                    <Pressable onPress={confirmRemoveFlag} hitSlop={8} accessibilityRole="button" className="min-h-[44px] justify-center">
                      <Text className="font-sans-medium text-sm text-destructive-text">{FLAG_COPY.confirmRemove}</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View className="mt-2 flex-row items-center justify-between">
                  {/* Opposite end from Done, and it only asks: a stray tap can't delete the note */}
                  <Pressable
                    onPress={() => setIsConfirmingRemove(true)}
                    hitSlop={8}
                    accessibilityRole="button"
                    className="min-h-[44px] justify-center"
                  >
                    <Text className="font-sans text-sm text-muted-foreground">{FLAG_COPY.remove}</Text>
                  </Pressable>
                  <View className="flex-row items-center gap-4">
                    <Pressable onPress={onMessageCoach} hitSlop={8} accessibilityRole="button" className="min-h-[44px] justify-center">
                      <Text className="font-sans-medium text-sm text-primary">{FLAG_COPY.messageCoach}</Text>
                    </Pressable>
                    <Pressable onPress={finishFlag} hitSlop={8} accessibilityRole="button" className="min-h-[44px] justify-center">
                      <Text className="font-sans-semibold text-sm text-foreground">{FLAG_COPY.done}</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          ) : isFlagged && !isReadOnly ? (
            <Pressable
              onPress={() => setIsEditingFlag(true)}
              accessibilityRole="button"
              accessibilityLabel={`${FLAG_COPY.title}: ${flagNote || FLAG_COPY.noNote}`}
              accessibilityHint={FLAG_COPY.edit}
              className="min-h-[44px] flex-row items-center gap-2 rounded-lg border border-warning/20 bg-warning/5 px-3 active:bg-warning/10"
            >
              <Feather name="flag" size={14} color="#f59f0a" />
              <Text
                className={`flex-1 font-sans text-sm ${flagNote ? 'text-foreground' : 'text-muted-foreground'}`}
                numberOfLines={1}
              >
                {flagNote || FLAG_COPY.noNote}
              </Text>
              <Text className="font-sans text-sm text-primary">{FLAG_COPY.edit}</Text>
            </Pressable>
          ) : isFlagged ? (
            <View className="flex-row items-start gap-2 rounded-lg border border-warning/20 bg-warning/5 p-3">
              <Feather name="flag" size={14} color="#f59f0a" style={{ marginTop: 2 }} />
              <Text className="flex-1 font-sans text-sm text-foreground">{flagNote ? `“${flagNote}”` : FLAG_COPY.title}</Text>
            </View>
          ) : !isReadOnly ? (
            <Pressable onPress={addFlag} hitSlop={8} accessibilityRole="button" className="flex-row items-center gap-1.5 py-2">
              <Feather name="flag" size={14} color="#737373" />
              <Eyebrow>{FLAG_COPY.add}</Eyebrow>
            </Pressable>
          ) : null}
        </FadeInUp>
      ) : null}
    </View>
  );
}
