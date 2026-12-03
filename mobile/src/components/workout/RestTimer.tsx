import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatClock } from '@logbook/shared/set-timer';
import { REST_TIMER_COPY } from '@logbook/shared/client-copy';
import { useSetTimer } from '@/hooks/useSetTimer';
import { haptic } from '@/lib/haptics';
import { useAnnounce } from '@/lib/a11y';

interface RestTimerProps {
  /** The coach's rest */
  seconds: number;
  /** Names what is skipped: "Skip rest after set 2" */
  skipLabel: string;
  onSkip: () => void;
}

/**
 * The rest the coach set, counting down the moment a set is ticked, or an
 * exercise is finished and the next one opens: the web's RestTimer. One slim
 * line, so it never pushes the next set far down.
 * It shares the set timer's clock, so a locked phone comes back to the true
 * time left, and the screen stays awake while it runs.
 */
export function RestTimer({ seconds, skipLabel, onSkip }: RestTimerProps) {
  const timer = useSetTimer({ targetSeconds: seconds, onFinish: () => haptic.success() });
  const { start } = timer;
  const done = timer.status === 'done';
  const finalStretch = timer.status === 'running' && timer.displaySeconds <= 5;
  // The buzzer for VoiceOver: the live region only reaches Android
  useAnnounce(done ? REST_TIMER_COPY.over : null);

  useEffect(() => {
    start();
  }, [start]);

  return (
    <View className="mb-2 min-h-10 flex-row items-center gap-3 rounded-lg bg-muted/50 pl-3 pr-1">
      <Text className="font-mono text-[10px] uppercase tracking-[1.4px] text-muted-foreground">{REST_TIMER_COPY.label}</Text>
      <Text
        accessibilityRole="timer"
        accessibilityLabel={`${REST_TIMER_COPY.label} ${formatClock(timer.displaySeconds)}`}
        className={`font-mono-bold text-sm ${done ? 'text-success-text' : finalStretch ? 'text-primary' : 'text-foreground'}`}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {formatClock(timer.displaySeconds)}
      </Text>
      <Text accessibilityLiveRegion="polite" className="flex-1 font-sans text-xs text-muted-foreground" numberOfLines={1}>
        {done ? REST_TIMER_COPY.over : timer.status === 'paused' ? REST_TIMER_COPY.paused : ''}
      </Text>
      {!done ? (
        <Pressable
          onPress={onSkip}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={skipLabel}
          className="min-h-10 justify-center px-3"
        >
          <Text className="font-sans text-sm text-muted-foreground">{REST_TIMER_COPY.skip}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
