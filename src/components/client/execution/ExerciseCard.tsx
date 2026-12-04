import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Check, Flag } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorkoutExercise } from '@/types/api';
import { carriedWeight, formatExercisePrescription, formatLastCompact } from '@logbook/shared/workout-execution';
import { weightUnitLabel } from '@logbook/shared/weight-units';
import { FLAG_COPY, flagNoteLabel, skipRestBeforeLabel, skipRestLabel } from '@logbook/shared/client-copy';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import {
  SetRow,
  SET_GRID,
  parseTargetReps,
  parseTargetSeconds,
  parseTargetWeight,
} from './SetRow';
import { RestTimer } from './RestTimer';
import {
  isExerciseComplete,
  getCompletedSetsCount,
  isSetCompleted,
} from '@/hooks/api/useWorkoutExecution';

interface ExerciseCardProps {
  exercise: WorkoutExercise;
  /** Display label: "4" for a standalone exercise, "4A"/"4B" inside a superset */
  exerciseLabel: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleSet: (workoutExerciseId: string, setNumber: number) => void;
  onUpdateSet?: (
    workoutExerciseId: string,
    setNumber: number,
    patch: { actualReps?: number; actualWeight?: number }
  ) => void;
  onToggleFlag?: () => void;
  onUpdateFlagNote?: (note: string) => void;
  onMessageCoach?: () => void;
  /** Rest after each set, from the coach; null when there is none (or mid-superset) */
  restSeconds?: number | null;
  /** Rest left over from the exercise just finished, counted down before this one starts */
  restBefore?: number | null;
  onSkipRestBefore?: () => void;
  isReadOnly?: boolean;
  /** DOM id on the root, used to scroll this exercise into view on auto-advance */
  id?: string;
}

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
  id,
}: ExerciseCardProps) {
  const isComplete = isExerciseComplete(exercise);
  const completedSets = getCompletedSetsCount(exercise);
  const isFlagged = !!exercise.flag;
  const flagNote = exercise.flag?.note;
  const flagNoteId = useId();
  const { weightUnit } = useCurrentUser();

  // The flag editor is open only while the athlete is writing the note.
  // Otherwise the flag is a one-line summary, so it never sits open above
  // every set, and removal always asks first because it deletes the note.
  const [isEditingFlag, setIsEditingFlag] = useState(false);
  const [isConfirmingRemove, setIsConfirmingRemove] = useState(false);
  const flagSummaryRef = useRef<HTMLButtonElement>(null);
  const addFlagRef = useRef<HTMLButtonElement>(null);
  const focusAfterRef = useRef<'summary' | 'add' | null>(null);
  // The set whose rest is counting down under it
  const [restingAfterSet, setRestingAfterSet] = useState<number | null>(null);

  // A closed card drops its rest: reopening it later must not restart one
  useEffect(() => {
    if (!isExpanded) setRestingAfterSet(null);
  }, [isExpanded]);

  // Collapsing the exercise, or the flag going away, folds the editor shut
  useEffect(() => {
    if (!isExpanded || !isFlagged) {
      setIsEditingFlag(false);
      setIsConfirmingRemove(false);
    }
  }, [isExpanded, isFlagged]);

  // Keep keyboard focus on the flag as it switches between editor and
  // summary, instead of dropping it on the page body
  useEffect(() => {
    const target =
      focusAfterRef.current === 'summary'
        ? flagSummaryRef.current
        : focusAfterRef.current === 'add'
          ? addFlagRef.current
          : null;
    if (target) {
      target.focus();
      focusAfterRef.current = null;
    }
  });

  // Zero-pad the numeric part so labels line up with the dashboard's
  // exercise preview list: "4" → "04", "4B" → "04B".
  const displayLabel = exerciseLabel.replace(/^\d+/, (n) => n.padStart(2, '0'));

  // Prescription subtitle in the athlete's unit: "3×10-12 · 22.5 kg"
  const getPrescription = () => formatExercisePrescription(exercise, weightUnit);

  const setRows = Array.from({ length: exercise.sets }, (_, i) => i + 1);

  // The countdown lives under the next set still to be done. One timer per
  // exercise keeps a 3-set plank from stacking three stopwatches, and the
  // timer moves down on its own as each set completes.
  const nextSetNumber =
    exercise.trackingType === 'TIME'
      ? setRows.find((n) => !isSetCompleted(exercise.setCompletions, n))
      : undefined;

  const handleSetToggle = (setNumber: number) => {
    const wasCompleted = isSetCompleted(exercise.setCompletions, setNumber);
    onToggleSet(exercise.workoutExerciseId, setNumber);
    // Starting this exercise ends the rest before it
    if (restBefore) onSkipRestBefore?.();
    if (wasCompleted) {
      if (restingAfterSet === setNumber) setRestingAfterSet(null);
      return;
    }
    // Rest only when a set is still to come: the last one moves on instead
    const setsLeft = setRows.filter(
      (n) => n !== setNumber && !isSetCompleted(exercise.setCompletions, n)
    ).length;
    setRestingAfterSet(restSeconds && setsLeft > 0 ? setNumber : null);
  };

  const handleAddFlag = () => {
    if (isReadOnly || !onToggleFlag) return;
    onToggleFlag();
    setIsEditingFlag(true);
  };

  const handleFlagDone = () => {
    setIsEditingFlag(false);
    setIsConfirmingRemove(false);
    focusAfterRef.current = 'summary';
  };

  const handleConfirmRemove = () => {
    if (isReadOnly || !onToggleFlag) return;
    onToggleFlag();
    setIsEditingFlag(false);
    setIsConfirmingRemove(false);
    focusAfterRef.current = 'add';
  };

  const handleToggleAllSets = () => {
    if (isReadOnly) return;
    // Toggle all sets: if all complete, uncomplete them; otherwise complete remaining
    const setNumbers = Array.from({ length: exercise.sets }, (_, i) => i + 1);
    const targetSets = isComplete
      ? setNumbers.filter((n) => isSetCompleted(exercise.setCompletions, n))
      : setNumbers.filter((n) => !isSetCompleted(exercise.setCompletions, n));
    const isTime = exercise.trackingType === 'TIME';
    for (const setNumber of targetSets) {
      if (!isComplete) {
        // Persist actuals for each set, exactly like a per-set tap does:
        // otherwise bulk-completed exercises log nothing, leaving next
        // session's LAST column blank and coach deviation review blind.
        const sc = exercise.setCompletions.find((s) => s.setNumber === setNumber);
        const reps =
          sc?.actualReps ??
          (isTime
            ? parseTargetSeconds(exercise.reps ?? undefined)
            : parseTargetReps(exercise.reps ?? undefined));
        const weight = sc?.actualWeight ?? parseTargetWeight(exercise.weight ?? undefined);
        const patch: { actualReps?: number; actualWeight?: number } = {};
        if (reps != null) patch.actualReps = reps;
        if (weight != null) patch.actualWeight = weight;
        if (Object.keys(patch).length > 0) {
          onUpdateSet?.(exercise.workoutExerciseId, setNumber, patch);
        }
      }
      onToggleSet(exercise.workoutExerciseId, setNumber);
    }
  };

  return (
    <div id={id}>
      {/* ── Exercise row ──
          Expand and mark-all are siblings, never nested: a <button> may not
          contain another interactive element, and nesting them hid the
          mark-all control behind the outer button's accessible name. */}
      <div className="flex items-center gap-3.5 min-h-[56px]">
        <button
          type="button"
          onClick={onToggleExpand}
          className="flex-1 min-w-0 flex items-center gap-3.5 text-left py-2.5 rounded-lg transition-colors hover:bg-muted/30 active:scale-[0.99] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          aria-expanded={isExpanded}
          aria-label={`${exercise.exercise.name}, ${getPrescription()}`}
        >
          {/* Left: mono index, same voice as the dashboard preview list */}
          <span
            className={cn(
              'font-mono text-[11px] font-medium tabular-nums w-7 text-right flex-shrink-0 transition-colors',
              isComplete ? 'text-foreground' : 'text-muted-foreground'
            )}
          >
            {displayLabel}
          </span>

          {/* Middle: name + prescription */}
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center gap-1.5">
              <p
                className={cn(
                  'text-[15px] font-semibold tracking-tight leading-snug truncate transition-colors',
                  isComplete ? 'text-muted-foreground' : 'text-foreground'
                )}
              >
                {exercise.exercise.name}
              </p>
              {isFlagged && (
                <div className="w-1.5 h-1.5 rounded-full bg-warning flex-shrink-0" />
              )}
            </div>
            <p className="font-mono text-xs tabular-nums text-muted-foreground">
              {getPrescription()}
              {completedSets > 0 && !isComplete && (
                <span className="ml-1.5 text-foreground font-bold">
                  {completedSets}/{exercise.sets}
                </span>
              )}
            </p>
          </div>
        </button>

        {/* Right: circle checkbox (toggles every set in one go) */}
        {!isReadOnly ? (
          <button
            type="button"
            onClick={handleToggleAllSets}
            aria-pressed={isComplete}
            className={cn(
              'w-8 h-8 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-[background-color,border-color] duration-200 cursor-pointer touch-manipulation',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              isComplete
                ? 'bg-brand border-brand'
                : 'border-foreground/15 bg-transparent hover:border-foreground/30'
            )}
            aria-label={isComplete ? 'Mark all sets incomplete' : 'Mark all sets complete'}
          >
            {isComplete && (
              <Check className="w-4 h-4 text-brand-foreground animate-set-complete" />
            )}
          </button>
        ) : (
          <div
            className={cn(
              'w-8 h-8 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-[background-color,border-color] duration-200',
              isComplete
                ? 'bg-brand border-brand'
                : 'border-foreground/15 bg-transparent'
            )}
          >
            {isComplete && (
              <Check className="w-4 h-4 text-brand-foreground" />
            )}
          </div>
        )}
      </div>

      {/* ── Expanded: coach tip + set table + flag ── */}
      {isExpanded && (
        <div className="pl-[42px] pr-1 pb-4 pt-1.5 space-y-3.5 animate-fade-in-up">
          {restBefore && !isReadOnly ? (
            <RestTimer
              seconds={restBefore}
              skipLabel={skipRestBeforeLabel(exercise.exercise.name)}
              onSkip={() => onSkipRestBefore?.()}
            />
          ) : null}

          {/* Coach note: the volt rail alone marks the voice; no label line */}
          {exercise.coachNotes && (
            <p className="pl-3 border-l-2 border-brand text-sm leading-relaxed text-foreground/75">
              {exercise.coachNotes}
            </p>
          )}

          {/* Set table: SET · LAST · WEIGHT · REPS · ✓. Labels live in this
              header once, so the rows below are pure numbers. */}
          <div>
            <div className={cn(SET_GRID, 'pb-1')}>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Set
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Last
              </span>
              {/* The athlete's own unit: the cells below show and take it */}
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground text-center">
                {weightUnitLabel(weightUnit)}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground text-center">
                {exercise.trackingType === 'TIME' ? 'Sec' : 'Reps'}
              </span>
              <span aria-hidden="true" />
            </div>
            {setRows.map((setNumber, idx) => {
              const sc = exercise.setCompletions.find(
                (s) => s.setNumber === setNumber
              );
              return (
                <Fragment
                  // Re-seed the inputs if the unit resolves after first
                  // paint (cold load, profile still in flight): the cell
                  // text must always be in the unit logWeight reads it as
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
                    previous={
                      exercise.lastPerformance
                        ? formatLastCompact(
                            exercise.lastPerformance,
                            exercise.trackingType === 'TIME',
                            weightUnit
                          )
                        : undefined
                    }
                    completed={!!sc?.completed}
                    onToggle={() => handleSetToggle(setNumber)}
                    onChangeReps={(reps) =>
                      onUpdateSet?.(exercise.workoutExerciseId, setNumber, {
                        actualReps: reps,
                      })
                    }
                    onChangeWeight={(weight) =>
                      onUpdateSet?.(exercise.workoutExerciseId, setNumber, {
                        actualWeight: weight,
                      })
                    }
                    isReadOnly={isReadOnly}
                    showDivider={idx > 0}
                    showTimer={setNumber === nextSetNumber}
                  />
                  {restSeconds && restingAfterSet === setNumber && !isReadOnly ? (
                    <RestTimer
                      seconds={restSeconds}
                      skipLabel={skipRestLabel(setNumber)}
                      onSkip={() => setRestingAfterSet(null)}
                    />
                  ) : null}
                </Fragment>
              );
            })}
          </div>

          {/* Flag: lives at the end of the exercise, after the sets. A quiet
              action until used, then a one-line summary; the editor opens
              only while the note is being written. */}
          {isFlagged && isEditingFlag && !isReadOnly ? (
            <div className="p-3 bg-warning/5 rounded-lg border border-warning/20">
              <div className="flex items-center gap-2 mb-2">
                <Flag className="w-4 h-4 text-warning" aria-hidden="true" />
                <span className="flex-1 text-sm font-medium text-foreground">
                  {FLAG_COPY.title}
                </span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {(flagNote?.length || 0)}/200
                </span>
              </div>
              {/* A placeholder is never the label: it disappears on input */}
              <label htmlFor={flagNoteId} className="sr-only">
                {flagNoteLabel(exercise.exercise.name)}
              </label>
              <Input
                id={flagNoteId}
                placeholder={FLAG_COPY.placeholder}
                value={flagNote || ''}
                onChange={(e) => onUpdateFlagNote?.(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleFlagDone();
                  }
                }}
                maxLength={200}
                autoFocus
              />
              {isConfirmingRemove ? (
                <div
                  role="group"
                  aria-label={FLAG_COPY.confirmTitle}
                  className="flex items-center justify-between gap-3 mt-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {FLAG_COPY.confirmTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {FLAG_COPY.confirmBody}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsConfirmingRemove(false)}
                      autoFocus
                      className="text-sm font-medium text-foreground min-h-[44px] flex items-center touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {FLAG_COPY.confirmKeep}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmRemove}
                      className="text-sm font-medium text-destructive-text min-h-[44px] flex items-center touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {FLAG_COPY.confirmRemove}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between mt-2">
                  {/* Opposite end from Done, and it only asks: a stray tap
                      can't delete the note */}
                  {onToggleFlag ? (
                    <button
                      type="button"
                      onClick={() => setIsConfirmingRemove(true)}
                      className="text-sm text-muted-foreground hover:text-destructive-text transition-colors min-h-[44px] flex items-center touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {FLAG_COPY.remove}
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={onMessageCoach}
                      className="text-sm text-primary hover:underline min-h-[44px] flex items-center touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {FLAG_COPY.messageCoach}
                    </button>
                    <button
                      type="button"
                      onClick={handleFlagDone}
                      className="text-sm font-semibold text-foreground min-h-[44px] flex items-center touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {FLAG_COPY.done}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : isFlagged && !isReadOnly ? (
            <button
              ref={flagSummaryRef}
              type="button"
              onClick={() => setIsEditingFlag(true)}
              aria-label={`${FLAG_COPY.title}: ${flagNote || FLAG_COPY.noNote}. ${FLAG_COPY.edit}`}
              className="w-full flex items-center gap-2 min-h-[44px] pl-3 pr-3 rounded-lg bg-warning/5 border border-warning/20 text-left transition-colors hover:bg-warning/10 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Flag className="w-3.5 h-3.5 text-warning flex-shrink-0" aria-hidden="true" />
              <span
                className={cn(
                  'flex-1 min-w-0 truncate text-sm',
                  flagNote ? 'text-foreground' : 'text-muted-foreground'
                )}
              >
                {flagNote || FLAG_COPY.noNote}
              </span>
              <span className="text-sm text-primary flex-shrink-0">{FLAG_COPY.edit}</span>
            </button>
          ) : isFlagged ? (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-warning/5 border border-warning/20">
              <Flag className="w-3.5 h-3.5 mt-0.5 text-warning flex-shrink-0" aria-hidden="true" />
              <p className="text-sm text-foreground">
                {flagNote ? <>&ldquo;{flagNote}&rdquo;</> : FLAG_COPY.title}
              </p>
            </div>
          ) : !isReadOnly ? (
            <button
              ref={addFlagRef}
              type="button"
              onClick={handleAddFlag}
              className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground hover:text-foreground transition-colors touch-manipulation py-2 -my-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              {FLAG_COPY.add}
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
