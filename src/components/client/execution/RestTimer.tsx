'use client';

import { useEffect } from 'react';
import { cn } from '@/lib/utils';
import { formatClock } from '@/lib/set-timer';
import { useSetTimer } from '@/hooks/useSetTimer';
import { REST_TIMER_COPY } from '@logbook/shared/client-copy';

interface RestTimerProps {
  /** The coach's rest */
  seconds: number;
  /** Names what is skipped: "Skip rest after set 2" */
  skipLabel: string;
  onSkip: () => void;
}

/** Short buzz when the rest is up, where the device supports it */
function vibrate() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Some browsers throw when vibrate is called without a user gesture.
  }
}

/**
 * The rest the coach set, counting down the moment a set is ticked, or an
 * exercise is finished and the next one opens. One slim line, so it never
 * pushes the next set far down; it shares the set timer's clock, so a locked
 * phone comes back to the true time left.
 */
export function RestTimer({ seconds, skipLabel, onSkip }: RestTimerProps) {
  const timer = useSetTimer({ targetSeconds: seconds, onFinish: vibrate });
  const { start } = timer;

  useEffect(() => {
    start();
  }, [start]);

  const done = timer.status === 'done';
  const finalStretch = timer.status === 'running' && timer.displaySeconds <= 5;

  return (
    <div className="mb-2 flex h-10 items-center gap-3 rounded-lg bg-muted/50 pl-3 pr-1">
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {REST_TIMER_COPY.label}
      </span>
      <span
        role="timer"
        aria-label={`${REST_TIMER_COPY.label} ${formatClock(timer.displaySeconds)}`}
        className={cn(
          'font-mono text-sm font-bold tabular-nums transition-colors',
          done ? 'text-success-text' : finalStretch ? 'text-primary' : 'text-foreground'
        )}
      >
        {formatClock(timer.displaySeconds)}
      </span>
      <span aria-live="polite" className="flex-1 min-w-0 truncate text-xs text-muted-foreground">
        {done ? REST_TIMER_COPY.over : timer.status === 'paused' ? REST_TIMER_COPY.paused : ''}
      </span>
      {!done && (
        <button
          type="button"
          onClick={onSkip}
          aria-label={skipLabel}
          className="h-10 px-3 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-md touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {REST_TIMER_COPY.skip}
        </button>
      )}
    </div>
  );
}
