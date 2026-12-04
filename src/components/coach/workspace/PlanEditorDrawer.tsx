import { useState, useEffect, useRef } from 'react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Link2,
  X,
} from 'lucide-react';
import { TallyMark } from '@/components/brand/LogoMark';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { mutate as globalMutate } from 'swr';
import { PLAN_SAVE_ERROR, REPLACE_EXERCISE } from '@logbook/shared/coach-copy';
import { apiFetch, ApiError } from '@/lib/api-client';
import { parsePrescriptionInput } from '@/lib/reps';
import { groupBySuperset, isSuperset } from '@/lib/superset';
import { WorkoutPlan, Exercise } from '@/types';
import { ExerciseCard } from './ExerciseCard';
import { ExerciseEditorContent } from './ExerciseEditorDrawer';

/**
 * Exercise cards fade up one after another, but only the first few are
 * staggered. Past that they arrive together, so a long day does not take
 * most of a second to finish appearing.
 */
const MAX_STAGGERED = 6;

interface PlanEditorDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: WorkoutPlan | null;
  onUpdatePlan: (plan: WorkoutPlan) => void;
  /** Re-fetch plan detail from the API after mutations */
  onRefresh?: () => void;
  /** Show a loading spinner while the plan detail is being fetched */
  isLoading?: boolean;
  /** Error message to display if plan failed to load */
  error?: string;
  /** Initial week to show (0-indexed) */
  initialWeekIndex?: number;
  /** Initial day to show (0-indexed) */
  initialDayIndex?: number;
}

export function PlanEditorDrawer({
  open,
  onOpenChange,
  plan,
  onUpdatePlan,
  onRefresh,
  isLoading,
  error,
  initialWeekIndex = 0,
  initialDayIndex = 0,
}: PlanEditorDrawerProps) {
  const [selectedWeek, setSelectedWeek] = useState(initialWeekIndex);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);

  // Plan name inline edit state
  const [editingPlanName, setEditingPlanName] = useState(false);

  // Exercise editor drawer state
  const [exerciseDrawerOpen, setExerciseDrawerOpen] = useState(false);
  const [editingExerciseIndex, setEditingExerciseIndex] = useState<number | null>(null);

  // Prevent double-submit on async operations
  const [isSaving, setIsSaving] = useState(false);

  // The editor opens from a plan row or a menu item, never from a Radix
  // trigger, and Radix then sends focus to the top of the page on close.
  // Remember what opened it and go back there; for a menu item (gone by
  // then) that's the button the menu hangs off.
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // Clamp week index to valid range
  const clampedWeek = plan ? Math.min(selectedWeek, Math.max(0, plan.weeks.length - 1)) : 0;
  const currentWeek = plan?.weeks[clampedWeek];

  // Resolve selected day: find by ID, fall back to first day
  const currentDayIndex = currentWeek?.days.findIndex((d) => d.id === selectedDayId) ?? -1;
  const clampedDay = currentDayIndex >= 0 ? currentDayIndex : 0;
  const currentDay = currentWeek?.days[clampedDay];

  // Auto-select first day when entering a week with no selection
  useEffect(() => {
    if (currentWeek && currentWeek.days.length > 0 && currentDayIndex < 0) {
      setSelectedDayId(currentWeek.days[0].id);
    }
  }, [currentWeek, currentDayIndex]);

  // Local state for plan name input: same pattern as day name below.
  const [localPlanName, setLocalPlanName] = useState(plan?.name || '');
  const planNameInputRef = useRef<HTMLInputElement>(null);

  // Sync local plan name when a different plan is loaded
  useEffect(() => {
    setLocalPlanName(plan?.name || '');
  }, [plan?.id, plan?.name]);

  // Local state for day name input to prevent keyboard dismissal on each keystroke.
  // The parent's onUpdatePlan triggers an API refresh which would otherwise
  // overwrite the input value and cause focus loss on mobile.
  const [localDayName, setLocalDayName] = useState(currentDay?.name || '');
  const dayNameInputRef = useRef<HTMLInputElement>(null);
  // Local state for day description (workout briefing for clients)
  const [localDayDescription, setLocalDayDescription] = useState(currentDay?.description || '');

  // Sync local day fields when navigating to a different day/week or when plan changes externally
  const currentDayId = currentDay?.id;
  const currentDayName = currentDay?.name;
  const currentDayDesc = currentDay?.description;
  useEffect(() => {
    setLocalDayName(currentDayName || '');
    setLocalDayDescription(currentDayDesc || '');
  }, [currentDayId, currentDayName, currentDayDesc]);

  // Reset selection when a different plan opens (or the initial position
  // changes). Guarded by a key so data refreshes of the same plan, which
  // produce a new `plan` object, don't yank the coach back to the first day.
  const resetKey = `${plan?.id ?? ''}:${initialWeekIndex}:${initialDayIndex}`;
  const lastResetKey = useRef<string | null>(null);
  useEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    setSelectedWeek(initialWeekIndex);
    // Resolve initial day index to an ID
    const week = plan?.weeks[initialWeekIndex];
    const day = week?.days[initialDayIndex];
    setSelectedDayId(day?.id ?? null);
  }, [resetKey, plan, initialWeekIndex, initialDayIndex]);

  // Navigate weeks: abandon any in-flight exercise edit, it belongs to the old day
  const goToWeek = (weekIndex: number) => {
    if (!plan || weekIndex === selectedWeek || weekIndex < 0 || weekIndex > plan.weeks.length - 1) return;
    closeExerciseEditor();
    setSelectedWeek(weekIndex);
    setSelectedDayId(null); // will auto-select first day via effect
  };
  const goToPrevWeek = () => goToWeek(selectedWeek - 1);
  const goToNextWeek = () => goToWeek(selectedWeek + 1);

  const handleSelectDay = (dayId: string) => {
    closeExerciseEditor();
    setSelectedDayId(dayId);
  };

  // Open exercise drawer for new exercise
  const handleAddExercise = () => {
    setEditingExerciseIndex(null);
    setExerciseDrawerOpen(true);
  };

  // Open exercise drawer for editing
  const handleEditExercise = (index: number) => {
    setEditingExerciseIndex(index);
    setExerciseDrawerOpen(true);
  };

  // Save exercise (new or update): persists via API. Resolves false when the
  // save failed, so the editor stays open with the coach's work in it.
  const handleSaveExercise = async (exercise: Exercise): Promise<boolean> => {
    if (!plan || !currentDay || isSaving) return false;
    const isUpdate = editingExerciseIndex !== null;
    // A different name on an existing row means the coach replaced the
    // exercise itself (the Replace tab, or a retyped name), not just its sets
    const isReplace =
      isUpdate &&
      exercise.name.trim().toLowerCase() !==
        currentDay.exercises[editingExerciseIndex].name.trim().toLowerCase();
    const dayId = currentDay.id;
    setIsSaving(true);

    // Parse the prescription string into a stored min + optional max:
    // "6-8" reps, or "30-60s" seconds for time-based exercises.
    const trackingType = exercise.trackingType ?? 'REPS';
    const { reps, repsMax } = parsePrescriptionInput(exercise.reps, trackingType);

    // Find-or-create the exercise in the coach's library by name
    const resolveLibraryExerciseId = async (): Promise<string> => {
      try {
        const created = await apiFetch<{ id: string }>('/api/exercises', {
          method: 'POST',
          body: JSON.stringify({ name: exercise.name, trackingType }),
        });
        return created.id;
      } catch (err) {
        // 409 = already in the coach's library, so look it up. Anything
        // else is a real failure.
        if (!(err instanceof ApiError && err.status === 409)) throw err;
        const results = await apiFetch<{ id: string; name: string }[]>(
          `/api/exercises?search=${encodeURIComponent(exercise.name)}`
        );
        const match = results.find((e) => e.name.toLowerCase() === exercise.name.toLowerCase());
        if (!match) throw new Error('Could not find or create exercise');
        return match.id;
      }
    };

    try {
      if (editingExerciseIndex !== null) {
        // Update existing workout exercise
        const existingExercise = currentDay.exercises[editingExerciseIndex];
        await apiFetch(`/api/workout-exercises/${existingExercise.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...(isReplace ? { exerciseId: await resolveLibraryExerciseId() } : {}),
            trackingType,
            sets: exercise.sets,
            reps: reps ?? undefined,
            repsMax,
            weight: exercise.weight ? parseFloat(exercise.weight) : null,
            restSeconds: exercise.restSeconds || null,
            coachNotes: exercise.notes || null,
            supersetWithPrevious: exercise.supersetWithPrevious ?? false,
          }),
        });
      } else {
        // New exercise: find-or-create in the library, then add to day
        const libraryExerciseId = await resolveLibraryExerciseId();

        await apiFetch(`/api/days/${dayId}/exercises`, {
          method: 'POST',
          body: JSON.stringify({
            exerciseId: libraryExerciseId,
            trackingType,
            sets: exercise.sets,
            reps: reps ?? undefined,
            repsMax: repsMax ?? undefined,
            weight: exercise.weight ? parseFloat(exercise.weight) : undefined,
            restSeconds: exercise.restSeconds || undefined,
            coachNotes: exercise.notes || undefined,
            supersetWithPrevious: exercise.supersetWithPrevious ?? false,
          }),
        });
      }
    } catch (err) {
      console.error('Failed to save exercise:', err);
      toast.error(
        // 409: the client has trained this row. The server says so.
        err instanceof ApiError && err.status === 409
          ? err.message
          : isReplace
            ? REPLACE_EXERCISE.failed
            : isUpdate
              ? PLAN_SAVE_ERROR.updateExercise
              : PLAN_SAVE_ERROR.addExercise
      );
      return false; // Don't refresh on error
    } finally {
      setIsSaving(false);
    }

    onRefresh?.();
    // The picker lists the coach's own exercises; this one may be new to it
    void globalMutate('/api/exercises');
    return true;
  };

  // Delete exercise: persists via API. Resolves false when it failed.
  const handleDeleteExercise = async (): Promise<boolean> => {
    if (!plan || editingExerciseIndex === null || !currentDay || isSaving) return false;
    const exerciseToDelete = currentDay.exercises[editingExerciseIndex];
    setIsSaving(true);

    try {
      await apiFetch(`/api/workout-exercises/${exerciseToDelete.id}`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.error('Failed to delete exercise:', err);
      toast.error(
        err instanceof ApiError && err.status === 409 ? err.message : PLAN_SAVE_ERROR.removeExercise
      );
      return false;
    } finally {
      setIsSaving(false);
    }

    onRefresh?.();
    return true;
  };

  // Commit the plan name to the API on blur
  const commitPlanName = async () => {
    const trimmed = localPlanName.trim();
    if (!plan || !trimmed || trimmed === plan.name) return;
    try {
      await apiFetch(`/api/plans/${plan.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: trimmed }),
      });
      // Refresh parent list so card title updates too
      onUpdatePlan({ ...plan, name: trimmed, updatedAt: new Date().toISOString() });
    } catch (err) {
      // Revert on error, and say so: a silent revert reads as a glitch. A 409
      // is a name another plan already has, which the server says itself
      setLocalPlanName(plan.name);
      toast.error(
        err instanceof ApiError && err.status === 409
          ? `${err.message}, so it's back to what it was.`
          : PLAN_SAVE_ERROR.planName
      );
    }
  };

  // Commit the day name to the API on blur
  const commitDayName = async () => {
    if (!plan || !currentDay || localDayName === currentDay.name) return;
    try {
      await apiFetch(`/api/days/${currentDay.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: localDayName }),
      });
      onRefresh?.();
    } catch {
      setLocalDayName(currentDay.name || '');
      toast.error(PLAN_SAVE_ERROR.dayName);
    }
  };

  // Commit the day description to the API on blur
  const commitDayDescription = async () => {
    if (!plan || !currentDay) return;
    const newDesc = localDayDescription.trim() || null;
    const oldDesc = currentDay.description || null;
    if (newDesc === oldDesc) return;
    try {
      await apiFetch(`/api/days/${currentDay.id}`, {
        method: 'PUT',
        body: JSON.stringify({ description: newDesc }),
      });
      onRefresh?.();
    } catch {
      setLocalDayDescription(currentDay.description || '');
      toast.error(PLAN_SAVE_ERROR.dayDescription);
    }
  };

  // Get the exercise being edited (if any)
  const editingExercise = editingExerciseIndex !== null
    ? currentDay?.exercises[editingExerciseIndex]
    : null;

  // Determine what content to show inside the Sheet
  const hasWeeks = plan && plan.weeks.length > 0;
  const hasDays = currentWeek && currentWeek.days.length > 0;

  const closeExerciseEditor = () => {
    setExerciseDrawerOpen(false);
    setEditingExerciseIndex(null);
  };

  return (
    <Sheet open={open} onOpenChange={(o) => {
      if (!o) closeExerciseEditor();
      onOpenChange(o);
    }}>
      <SheetContent
        onOpenAutoFocus={() => {
          const active = document.activeElement as HTMLElement | null;
          const menu = active?.closest<HTMLElement>('[role="menu"]');
          returnFocusRef.current = menu?.id
            ? document.querySelector<HTMLElement>(`[aria-controls="${menu.id}"]`)
            : active;
        }}
        onCloseAutoFocus={(e) => {
          const el = returnFocusRef.current;
          if (el?.isConnected) {
            e.preventDefault();
            el.focus();
          }
        }}
        side="right" className="w-full sm:max-w-[880px] p-0 gap-0 flex flex-col pb-[env(safe-area-inset-bottom)] overflow-visible [&>button[data-radix-collection-item]]:hidden [&>.absolute]:hidden">
        {/* Loading state: skeleton */}
        {isLoading && !plan && (
          <>
            <div className="p-4 border-b space-y-3">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2.5">
                  <span className="sr-only">Loading plan</span>
                  <div className="w-8 h-8 rounded-lg bg-muted animate-pulse" />
                  <div className="h-6 w-40 rounded-md bg-muted animate-pulse" />
                </SheetTitle>
                <SheetDescription className="sr-only">Plan editor</SheetDescription>
              </SheetHeader>
              <div className="h-10 rounded-xl bg-muted animate-pulse" />
              <div className="flex gap-1.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 w-24 rounded-xl bg-muted animate-pulse" />
                ))}
              </div>
            </div>
            <div className="flex-1 p-4 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-muted/60 animate-pulse" style={{ animationDelay: `${i * 80}ms` }} />
              ))}
            </div>
          </>
        )}

        {/* Error state */}
        {error && !plan && (
          <>
            <div className="p-4 border-b pr-4">
              <SheetHeader>
                <SheetTitle className="font-bold tracking-tight">Error</SheetTitle>
                <SheetDescription>Something went wrong</SheetDescription>
              </SheetHeader>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
              <p className="text-sm text-muted-foreground antialiased">{error}</p>
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          </>
        )}

        {/* Plan loaded but has no weeks */}
        {plan && !hasWeeks && (
          <>
            <div className="p-4 border-b pr-4">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <span className="truncate font-bold tracking-tight">{plan.name}</span>
                </SheetTitle>
                <SheetDescription className="sr-only">Plan editor</SheetDescription>
              </SheetHeader>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
              <p className="text-sm font-bold antialiased">No weeks in this plan</p>
              <p className="text-xs text-muted-foreground antialiased">
                Try deleting it and creating a new one
              </p>
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          </>
        )}

        {/* Normal state: plan loaded with weeks and days.
            Two panes on desktop: week/day rail on the left, day content on the
            right: no pill scroller, no stacked chrome eating vertical space. */}
        {plan && hasWeeks && (
          <>
            {/* Plan header: always visible. Reads like the app's own pages:
                a volt hairline on top, a mono eyebrow with the plan's shape,
                then the name in display weight over faint logbook grid paper. */}
            <div className="relative z-10 shrink-0 overflow-hidden border-b">
              <div aria-hidden="true" className="h-0.5 bg-brand" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.045] [mask-image:linear-gradient(to_right,black,transparent_70%)]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
                  backgroundSize: '16px 16px',
                }}
              />
              {/* Close sits beside the whole eyebrow + name block, centered on
                  it, rather than on either line of text. */}
              <SheetHeader className="relative flex-row items-center gap-3 px-4 sm:px-5 pt-3 pb-3.5 space-y-0 text-left">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground tabular-nums antialiased">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
                    Plan
                    <span className="text-border" aria-hidden="true">/</span>
                    {plan.weeks.length} {plan.weeks.length === 1 ? 'wk' : 'wks'}
                    <span className="text-border" aria-hidden="true">/</span>
                    {plan.weeks[0].days.length} {plan.weeks[0].days.length === 1 ? 'day' : 'days'}/wk
                  </p>
                  <SheetTitle asChild>
                    <div className="flex items-center gap-2 min-w-0 mt-1">
                      {/* Plan name: click to edit */}
                      {editingPlanName ? (
                        <Input
                          ref={planNameInputRef}
                          value={localPlanName}
                          onChange={(e) => setLocalPlanName(e.target.value)}
                          onBlur={() => { commitPlanName(); setEditingPlanName(false); }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') { planNameInputRef.current?.blur(); }
                            if (e.key === 'Escape') { setLocalPlanName(plan.name); setEditingPlanName(false); }
                          }}
                          placeholder="Plan name"
                          maxLength={100}
                          aria-label="Plan name"
                          autoFocus
                          className="font-bold text-xl sm:text-xl h-auto py-0.5 px-2 -mx-2 tracking-tight min-w-0 flex-1"
                        />
                      ) : (
                        <button
                          onClick={() => { setEditingPlanName(true); setLocalPlanName(plan.name); }}
                          className="font-bold text-xl leading-tight tracking-tight truncate hover:text-muted-foreground transition-colors text-left min-w-0 flex-1 antialiased rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          {plan.name}
                        </button>
                      )}
                    </div>
                  </SheetTitle>
                  <SheetDescription className="sr-only">
                    Tap an exercise to edit
                  </SheetDescription>
                </div>

                {/* Close drawer: same mono voice as the eyebrow; -me-2 keeps
                    the X on the right gutter despite the hover pill's padding */}
                <button
                  onClick={() => onOpenChange(false)}
                  className="flex items-center gap-1 font-mono text-[10px] leading-none uppercase tracking-[0.16em] font-medium text-muted-foreground hover:text-foreground active:scale-[0.96] transition-[color,background-color,transform] shrink-0 px-2 py-1.5 -me-2 rounded-md hover:bg-muted tap-target antialiased"
                >
                  Close
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </SheetHeader>
            </div>

            {/* Body: rail + main pane */}
            <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
              {/* Week/day rail: on mobile it collapses to a stepper + pill row,
                  and hides entirely while the exercise editor is open */}
              <div className={cn(
                'shrink-0 border-b sm:border-b-0 sm:border-r sm:w-[264px] sm:bg-muted/30 flex flex-col',
                exerciseDrawerOpen && 'hidden sm:flex'
              )}>
                {/* Week: stated like the profile's "Wk 1 of 8" vital, with a
                    tick per week underneath that doubles as a jump control */}
                <div className="px-4 pt-3 sm:pt-4 pb-1 shrink-0">
                  <div className="flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-medium antialiased mb-1.5">
                        Week
                      </p>
                      <p className="font-mono text-lg font-semibold tabular-nums leading-none antialiased select-none">
                        {String(selectedWeek + 1).padStart(2, '0')}
                        <span className="text-muted-foreground font-normal">/{String(plan.weeks.length).padStart(2, '0')}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Previous week"
                        className={cn(
                          'h-7 w-7 shrink-0 rounded-md transition-[background-color,color,transform,opacity]',
                          selectedWeek === 0 && 'opacity-30 pointer-events-none'
                        )}
                        onClick={goToPrevWeek}
                        disabled={selectedWeek === 0}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Next week"
                        className={cn(
                          'h-7 w-7 shrink-0 rounded-md transition-[background-color,color,transform,opacity]',
                          selectedWeek === plan.weeks.length - 1 && 'opacity-30 pointer-events-none'
                        )}
                        onClick={goToNextWeek}
                        disabled={selectedWeek === plan.weeks.length - 1}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  {plan.weeks.length > 1 && (
                    <div className="hidden sm:flex gap-[3px] mt-2" role="group" aria-label="Jump to week">
                      {plan.weeks.map((week, idx) => {
                        const isActive = idx === clampedWeek;
                        return (
                          <button
                            key={week.id}
                            onClick={() => goToWeek(idx)}
                            aria-label={`Week ${idx + 1}`}
                            aria-current={isActive ? 'true' : undefined}
                            className="group flex-1 py-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className={cn(
                              'block h-1.5 rounded-full transition-colors duration-150',
                              isActive ? 'bg-foreground' : 'bg-foreground/10 group-hover:bg-foreground/25'
                            )} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Days: vertical list on desktop */}
                {hasDays && (
                  <div className="hidden sm:block flex-1 overflow-y-auto px-2 pb-3">
                    <div className="flex items-baseline justify-between gap-2 px-2.5 pt-2 pb-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70 font-medium antialiased">
                        Days
                      </span>
                      <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70 antialiased">
                        {currentWeek.days.filter((d) => d.exercises?.length > 0).length}/{currentWeek.days.length} ready
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      {currentWeek.days.map((day, idx) => {
                        const isActive = clampedDay === idx;
                        const exerciseCount = day.exercises?.length || 0;
                        return (
                          <button
                            key={day.id}
                            onClick={() => handleSelectDay(day.id)}
                            className={cn(
                              'w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-left transition-[background-color,color] duration-150',
                              isActive
                                ? 'bg-foreground text-background'
                                : 'hover:bg-muted text-foreground'
                            )}
                          >
                            {/* Active row is the mark itself: dark tile, volt count */}
                            <span className={cn(
                              'font-mono text-[11px] font-semibold tabular-nums w-5 shrink-0 select-none',
                              isActive ? 'text-brand' : 'text-muted-foreground'
                            )}>
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="flex-1 min-w-0 text-[13px] font-bold leading-snug truncate antialiased">
                              {day.name || `Day ${idx + 1}`}
                            </span>
                            <span className={cn(
                              'font-mono text-[11px] tabular-nums shrink-0',
                              isActive ? 'text-background/60' : 'text-muted-foreground'
                            )}>
                              {exerciseCount || '–'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Days: pill row on mobile */}
                {hasDays && (
                  /* No scroll-snap: snapping pulled the first pill flush to the
                      screen edge, ignoring the row's padding. Same 16px start
                      edge as the header and the day content below. */
                  /* Same 32px height, radius and muted tone as the week stepper
                      above, so the two read as one control group; tap-target
                      keeps the 44px hit area without the visual bulk */
                  <div className="sm:hidden flex gap-1.5 overflow-x-auto px-4 pt-2 pb-3 scrollbar-hide">
                    {currentWeek.days.map((day, idx) => {
                      const isActive = clampedDay === idx;
                      const exerciseCount = day.exercises?.length || 0;
                      return (
                        <button
                          key={day.id}
                          onClick={() => handleSelectDay(day.id)}
                          aria-current={isActive ? 'true' : undefined}
                          className={cn(
                            'flex items-center gap-1.5 h-8 px-3 rounded-lg transition-[background-color,color,transform] whitespace-nowrap shrink-0 tap-target',
                            isActive
                              ? 'bg-foreground text-background'
                              : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.96]'
                          )}
                        >
                          <span className="text-[12px] font-semibold truncate max-w-[160px] antialiased">
                            {day.name || `Day ${idx + 1}`}
                          </span>
                          {exerciseCount > 0 && (
                            <span className={cn(
                              'font-mono text-[10px] tabular-nums font-semibold',
                              isActive ? 'text-brand' : 'text-muted-foreground/70'
                            )}>
                              {exerciseCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Main pane */}
              <div className="flex-1 min-w-0 min-h-0 flex flex-col">
              {exerciseDrawerOpen ? (
                <ExerciseEditorContent
                  exercise={editingExercise || null}
                  onSave={handleSaveExercise}
                  onClose={closeExerciseEditor}
                  onDelete={editingExerciseIndex !== null ? handleDeleteExercise : undefined}
                  exerciseNumber={editingExerciseIndex !== null ? editingExerciseIndex + 1 : undefined}
                  open={exerciseDrawerOpen}
                  previousExerciseName={
                    editingExerciseIndex !== null
                      ? currentDay?.exercises[editingExerciseIndex - 1]?.name ?? null
                      : currentDay?.exercises[currentDay.exercises.length - 1]?.name ?? null
                  }
                  dayName={currentDay?.name || (currentDay ? `Day ${clampedDay + 1}` : null)}
                />
              ) : currentDay ? (
              <div className="flex-1 min-h-0 overflow-y-auto">
                {/* Day name & briefing: seamless inline fields, no boxed inputs */}
                <div className="px-4 sm:px-5 pt-4 pb-3 border-b">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-medium tabular-nums antialiased mb-1.5">
                    Wk {String(clampedWeek + 1).padStart(2, '0')}
                    <span className="text-border mx-1.5" aria-hidden="true">/</span>
                    Day {String(clampedDay + 1).padStart(2, '0')}
                  </p>
                  <Input
                    ref={dayNameInputRef}
                    value={localDayName}
                    onChange={(e) => setLocalDayName(e.target.value)}
                    onBlur={commitDayName}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') dayNameInputRef.current?.blur();
                      if (e.key === 'Escape') { setLocalDayName(currentDay?.name || ''); dayNameInputRef.current?.blur(); }
                    }}
                    placeholder={`Day ${clampedDay + 1}: name this workout`}
                    maxLength={80}
                    aria-label="Workout name"
                    className="border-0 shadow-none rounded-none px-0 h-auto py-0 text-xl sm:text-xl font-bold tracking-tight focus-visible:ring-0 placeholder:text-muted-foreground/40 antialiased"
                  />
                  <Textarea
                    value={localDayDescription}
                    onChange={(e) => setLocalDayDescription(e.target.value)}
                    onBlur={commitDayDescription}
                    placeholder="Add a briefing for your client: what to expect, how to approach it…"
                    aria-label="Briefing"
                    // text-base below sm: a 14px field makes iOS zoom the whole
                    // drawer by 16/14 on focus and keep it zoomed after blur
                    className="mt-1 border-0 shadow-none rounded-none px-0 py-0 min-h-0 text-base sm:text-sm text-muted-foreground leading-relaxed resize-none focus-visible:ring-0 placeholder:text-muted-foreground/40 antialiased"
                    rows={2}
                    maxLength={500}
                  />
                </div>

                {/* Exercise count header */}
                {currentDay.exercises.length > 0 && (
                  <div className="px-4 sm:px-5 py-2.5 border-b flex items-center justify-between">
                    <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground font-medium antialiased">
                      Exercises
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground font-bold">
                      {currentDay.exercises.length}
                    </span>
                  </div>
                )}

                {/* Exercise List */}
                <div className="divide-y">
                  {currentDay.exercises.length === 0 ? (
                    <div className="flex flex-col items-center py-16 px-8 text-center animate-fade-in-up">
                      <TallyMark size={56} className="text-foreground/15 mb-3" />
                      <p className="text-base font-bold mb-1 tracking-tight">No exercises yet</p>
                      <p className="text-sm text-muted-foreground mb-6 antialiased max-w-[240px]">
                        Tap below to start building this workout
                      </p>
                      <Button
                        onClick={handleAddExercise}
                        size="lg"
                        className="shadow-[0_2px_8px_rgba(0,0,0,0.12)]"
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Add First Exercise
                      </Button>
                    </div>
                  ) : (
                    <>
                      {(() => {
                        let idx = 0;
                        return groupBySuperset(currentDay.exercises).map((group) => {
                          const baseIdx = idx;
                          idx += group.length;

                          if (!isSuperset(group)) {
                            return (
                              <div
                                key={group[0].id}
                                className="animate-fade-in-up"
                                style={{ animationDelay: `${Math.min(baseIdx, MAX_STAGGERED) * 40}ms`, animationFillMode: 'backwards' }}
                              >
                                <ExerciseCard
                                  exercise={group[0]}
                                  exerciseIndex={baseIdx}
                                  onClick={() => handleEditExercise(baseIdx)}
                                />
                              </div>
                            );
                          }

                          return (
                            <div
                              key={group[0].id}
                              className="animate-fade-in-up py-2"
                              style={{ animationDelay: `${Math.min(baseIdx, MAX_STAGGERED) * 40}ms`, animationFillMode: 'backwards' }}
                            >
                              <div className="flex items-center gap-1.5 px-4 sm:px-5 pb-1">
                                <Link2 className="w-3 h-3 text-muted-foreground/60" />
                                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                                  Superset
                                </span>
                              </div>
                              <div className="ml-4 sm:ml-5 border-l-2 border-foreground/15 divide-y divide-border/40">
                                {group.map((exercise, memberIndex) => (
                                  <ExerciseCard
                                    key={exercise.id}
                                    exercise={exercise}
                                    exerciseIndex={baseIdx + memberIndex}
                                    onClick={() => handleEditExercise(baseIdx + memberIndex)}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        });
                      })()}
                      <button
                        onClick={handleAddExercise}
                        className="w-full px-4 py-3.5 sm:py-3 font-mono text-[11px] uppercase tracking-[0.12em] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 active:bg-muted/80 active:scale-[0.98] transition-[color,background-color,transform] flex items-center justify-center gap-1.5 border-t border-dashed group"
                      >
                        <Plus className="w-3.5 h-3.5 group-hover:rotate-90 transition-transform duration-200" />
                        Add exercise
                      </button>
                    </>
                  )}
                </div>
              </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 p-8 text-center">
                  <div className="text-4xl select-none mb-1">📭</div>
                  <p className="text-sm font-bold antialiased">Empty week</p>
                  <p className="text-xs text-muted-foreground antialiased">This week has no workout days</p>
                </div>
              )}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
