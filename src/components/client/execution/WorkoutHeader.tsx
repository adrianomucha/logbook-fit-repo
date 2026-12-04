import { ArrowLeft, Clock, RotateCcw } from 'lucide-react';
import { formatWorkoutClock, WORKOUT_CLOCK_LABEL } from '@logbook/shared/workout-clock';
import { RESET_WORKOUT_COPY } from '@logbook/shared/client-copy';

/**
 * Drop a leading "Day N" prefix from the title, the day number already lives in
 * the eyebrow, so "Day 2, Legs + Glutes + Core" becomes "Legs + Glutes + Core".
 * Falls back to the original if stripping would leave nothing.
 */
function stripDayPrefix(name: string): string {
  const stripped = name.replace(/^\s*day\s*\d+\s*(?:[\u2014\u2013\-:.]+\s*)?/i, '').trim();
  return stripped.length > 0 ? stripped : name;
}

interface WorkoutHeaderProps {
  workoutName: string;
  /** Small eyebrow above the title, e.g. "Day 2" (rendered uppercase) */
  dayLabel?: string;
  exercisesDone: number;
  exercisesTotal: number;
  onBack: () => void;
  onRestart?: () => void;
  /** Offered while a session is open: puts the workout back to not started */
  onReset?: () => void;
  isReadOnly?: boolean;
  completedDate?: string;
  /** Elapsed workout seconds for the clock; undefined hides it (not started yet). */
  clockSec?: number;
}

export function WorkoutHeader({
  workoutName,
  dayLabel,
  exercisesDone,
  exercisesTotal,
  onBack,
  onRestart,
  onReset,
  isReadOnly,
  completedDate,
  clockSec,
}: WorkoutHeaderProps) {
  const pct =
    exercisesTotal > 0
      ? Math.round((exercisesDone / exercisesTotal) * 100)
      : 0;
  // Restart for a finished workout, reset for one in progress: one slot
  const headerAction = isReadOnly
    ? onRestart && { onClick: onRestart, label: 'Restart workout' }
    : onReset && { onClick: onReset, label: RESET_WORKOUT_COPY.label };
  const eyebrow = [dayLabel, isReadOnly ? completedDate : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <header className="sticky top-0 z-10 bg-background/85 backdrop-blur-sm border-b border-border pt-[env(safe-area-inset-top)]">
      <div className="max-w-2xl mx-auto px-4 pb-4">
        {/* Top row: back + progress count (+ restart when viewing a finished
            workout, or reset while one is in progress) */}
        <div className="flex items-center justify-between h-12">
          <button
            type="button"
            onClick={onBack}
            className="text-foreground p-2 -ml-2 touch-manipulation min-h-[44px] min-w-[44px] flex items-center justify-center active:scale-[0.92] transition-transform duration-150"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1">
            {clockSec !== undefined && (
              <span
                role="timer"
                // The header button's own padding already spaces it from the clock
                className={`${headerAction ? '' : 'mr-2 '}inline-flex items-center gap-1 font-mono text-sm tabular-nums text-muted-foreground`}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="sr-only">{WORKOUT_CLOCK_LABEL} </span>
                {formatWorkoutClock(clockSec)}
              </span>
            )}
            {headerAction && (
              <button
                type="button"
                onClick={headerAction.onClick}
                aria-label={headerAction.label}
                className="text-muted-foreground hover:text-foreground p-2 touch-manipulation active:scale-[0.92] transition-[color,transform] duration-150"
              >
                <RotateCcw className="w-[18px] h-[18px]" />
              </button>
            )}
            <span className="font-mono text-sm font-bold tabular-nums">
              {exercisesDone}
              <span className="text-muted-foreground">/{exercisesTotal}</span>
            </span>
          </div>
        </div>

        {/* Eyebrow: mono data voice, same as the dashboard */}
        {eyebrow && (
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {eyebrow}
          </p>
        )}

        {/* Title: full width, never truncated */}
        <h1 className="font-bold text-2xl sm:text-3xl tracking-tight leading-[1.1] antialiased mt-1">
          {stripDayPrefix(workoutName)}
        </h1>

        {/* Progress bar: volt fill on muted track, matching the hero session card */}
        <div
          role="progressbar"
          aria-label="Workout progress"
          aria-valuemin={0}
          aria-valuemax={exercisesTotal}
          aria-valuenow={exercisesDone}
          className="mt-3.5 h-1.5 w-full rounded-full bg-muted overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out-strong"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </header>
  );
}
