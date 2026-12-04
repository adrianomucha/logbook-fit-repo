import { useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { haptic } from '@/lib/haptics';
import type { TrackingType } from '@logbook/shared/reps';
import { parseTargetReps, parseTargetSeconds, parseTargetWeight } from '@logbook/shared/workout-execution';
import { fromDisplayWeight, toDisplayWeight, type WeightUnit } from '@logbook/shared/weight-units';
import { PRESS_SCALE_SMALL } from '@logbook/shared/motion';
import { CheckCircle, PressableScale } from '@/components/motion';
import { SetTimer } from './SetTimer';
import { KEYPAD_DONE_BAR_ID } from './KeypadDoneBar';

interface SetRowProps {
  setNumber: number;
  trackingType: TrackingType;
  repsTarget?: string | number;
  /** Coach-prescribed weight, stored lb */
  weightTarget?: string | number;
  /** The athlete's unit: the weight cell shows and takes this */
  weightUnit: WeightUnit;
  actualReps?: number | null;
  /** Logged weight, stored lb */
  actualWeight?: number | null;
  /** Weight logged on an earlier set, stored lb: shown in place of the target until this cell is edited */
  carriedWeight?: number | null;
  /** Last session's result, compact ("52.5×8") */
  previous?: string;
  completed: boolean;
  onToggle: () => void;
  onChangeReps?: (reps: number) => void;
  /** Called with the weight converted back to stored lb */
  onChangeWeight?: (weight: number) => void;
  isReadOnly?: boolean;
  showDivider?: boolean;
  /**
   * Show the countdown under this row. Only meaningful for TIME sets; the
   * exercise card turns it on for the next set still to be done.
   */
  showTimer?: boolean;
}

/** Column widths shared with the header row in ExerciseCard: SET · LAST · WEIGHT · REPS · ✓ */
export const SET_COLS = { set: 28, weight: 68, reps: 56, check: 32 };

/**
 * One set: number, last time, weight, reps, done. Inputs seed from the logged
 * value, then the prescription; marking done persists whatever is shown so
 * the log matches what was lifted even when the default was left untouched.
 */
export function SetRow({
  setNumber,
  trackingType,
  repsTarget,
  weightTarget,
  weightUnit,
  actualReps,
  actualWeight,
  carriedWeight,
  previous,
  completed,
  onToggle,
  onChangeReps,
  onChangeWeight,
  isReadOnly = false,
  showDivider = false,
  showTimer = false,
}: SetRowProps) {
  const isTime = trackingType === 'TIME';
  const defaultReps = isTime ? parseTargetSeconds(repsTarget) : parseTargetReps(repsTarget);
  // The cell works in the athlete's unit; storage is lb
  const targetWeight = parseTargetWeight(weightTarget);
  const defaultWeight = targetWeight != null ? toDisplayWeight(targetWeight, weightUnit) : undefined;
  const loggedWeight = actualWeight != null ? toDisplayWeight(actualWeight, weightUnit) : undefined;
  const carried = carriedWeight != null ? toDisplayWeight(carriedWeight, weightUnit) : undefined;
  const logWeight = (typed: number) =>
    onChangeWeight?.(fromDisplayWeight(typed, weightUnit, [actualWeight, carriedWeight, targetWeight]));

  const [reps, setReps] = useState(
    actualReps != null ? String(actualReps) : defaultReps != null ? String(defaultReps) : ''
  );
  const [weight, setWeight] = useState(
    loggedWeight != null
      ? String(loggedWeight)
      : carried != null
        ? String(carried)
        : defaultWeight != null
          ? String(defaultWeight)
          : ''
  );

  // Follow a weight changed on an earlier set until this set has its own
  const weightEditedRef = useRef(false);
  useEffect(() => {
    if (weightEditedRef.current || actualWeight != null || completed || carried == null) return;
    setWeight(String(carried));
  }, [carried, actualWeight, completed]);

  const commitReps = (raw: string) => {
    const v = raw.replace(/[^\d]/g, '');
    setReps(v);
    const n = parseInt(v, 10);
    if (!Number.isNaN(n) && n >= 0) onChangeReps?.(n);
  };
  const commitWeight = (raw: string) => {
    weightEditedRef.current = true;
    const v = raw.replace(/[^\d.]/g, '');
    setWeight(v);
    const n = parseFloat(v);
    if (!Number.isNaN(n) && n >= 0) logWeight(n);
  };

  const toggle = () => {
    if (isReadOnly) return;
    if (!completed) {
      const r = parseInt(reps, 10);
      if (!Number.isNaN(r) && r >= 0) onChangeReps?.(r);
      const w = parseFloat(weight);
      if (!Number.isNaN(w) && w >= 0) logWeight(w);
      haptic.tap();
    }
    onToggle();
  };

  // Countdown reached zero: the athlete held the full prescription, so log
  // exactly those seconds and tick the set in one go. Bypasses toggle()
  // because that reads the `reps` state, which hasn't re-rendered yet.
  const completeWithSeconds = (seconds: number) => {
    if (isReadOnly || completed) return;
    setReps(String(seconds));
    onChangeReps?.(seconds);
    const w = parseFloat(weight);
    if (!Number.isNaN(w) && w >= 0) logWeight(w);
    haptic.tap();
    onToggle();
  };

  // Countdown from whatever is in the seconds cell, the athlete can retype
  // it to hold longer or shorter than prescribed, else the prescription.
  const typedSeconds = parseInt(reps, 10);
  const timerTarget = !Number.isNaN(typedSeconds) && typedSeconds > 0 ? typedSeconds : defaultReps;
  const showCountdown = isTime && showTimer && !completed && !isReadOnly;

  // Font size only, no line height: on iOS a lineHeight on a one-line
  // TextInput pushes the text below the middle of the box
  const inputClass = `min-h-11 rounded-lg py-0 text-center font-mono-bold text-[16px] ${
    completed ? 'bg-transparent text-muted-foreground' : 'bg-muted/50 text-foreground'
  }`;

  const row = (
    <View className={`min-h-14 flex-row items-center gap-2 ${showDivider ? 'border-t border-border/30' : ''}`}>
      <Text
        style={{ width: SET_COLS.set }}
        className={`font-mono-bold text-sm ${completed ? 'text-muted-foreground' : 'text-foreground'}`}
      >
        {setNumber}
      </Text>
      <Text className="flex-1 font-mono text-xs text-muted-foreground" numberOfLines={1}>
        {previous || '–'}
      </Text>
      <TextInput
        style={{ width: SET_COLS.weight, textAlignVertical: 'center' }}
        className={inputClass}
        value={weight}
        onChangeText={commitWeight}
        placeholder={defaultWeight != null ? String(defaultWeight) : '–'}
        placeholderTextColor="#737373"
        keyboardType="decimal-pad"
        inputAccessoryViewID={KEYPAD_DONE_BAR_ID}
        editable={!isReadOnly}
        selectTextOnFocus
        accessibilityLabel={`Set ${setNumber} weight`}
      />
      <TextInput
        style={{ width: SET_COLS.reps, textAlignVertical: 'center' }}
        className={inputClass}
        value={reps}
        onChangeText={commitReps}
        placeholder={defaultReps != null ? String(defaultReps) : '–'}
        placeholderTextColor="#737373"
        keyboardType="number-pad"
        inputAccessoryViewID={KEYPAD_DONE_BAR_ID}
        editable={!isReadOnly}
        selectTextOnFocus
        accessibilityLabel={`Set ${setNumber} ${isTime ? 'seconds' : 'reps'}`}
      />
      <PressableScale
        scaleTo={PRESS_SCALE_SMALL}
        onPress={toggle}
        disabled={isReadOnly}
        accessibilityRole="button"
        accessibilityState={{ checked: completed }}
        accessibilityLabel={completed ? `Mark set ${setNumber} incomplete` : `Mark set ${setNumber} complete`}
        hitSlop={8}
      >
        <CheckCircle checked={completed} size={SET_COLS.check} />
      </PressableScale>
    </View>
  );

  if (!showCountdown) return row;

  return (
    <View>
      {row}
      <SetTimer
        setNumber={setNumber}
        targetSeconds={timerTarget}
        onFinish={completeWithSeconds}
        onStop={(seconds) => commitReps(String(seconds))}
      />
    </View>
  );
}
