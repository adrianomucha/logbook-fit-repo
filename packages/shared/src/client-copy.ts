/**
 * Client-facing wording used on more than one screen, so the web and the
 * app (and different screens of each) say the same thing the same way.
 */

/** "Target hit: 4 of 4 workouts" · "3 of 4 workouts done" */
export function formatWeekTally(completed: number, target: number): string {
  return completed >= target ? `Target hit: ${completed} of ${target} workouts` : `${completed} of ${target} workouts done`;
}

/** "1 exercise" · "3 exercises", for a workout's row in the week list */
export function exerciseCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'exercise' : 'exercises'}`;
}

/** Shown once after an account is deleted: on the web sign-in page, and as an alert in the app */
export const ACCOUNT_DELETED = {
  title: 'Account deleted',
  body: 'Your name and email have been removed, and you are signed out everywhere.',
} as const;

/** Under a check-in the coach hasn't answered yet */
export const COACH_REPLY_PENDING = 'Your coach will reply soon.';

/** Asked before a workout's logged sets are wiped, wherever Restart is offered */
export const RESTART_WORKOUT_COPY = {
  title: 'Restart this workout?',
  message: "You'll start again from the first set.",
  warning: 'All progress, flags and notes from this workout are cleared.',
  confirm: 'Restart workout',
} as const;

export type EffortRating = 'EASY' | 'MEDIUM' | 'HARD';

/** "How did that feel?" after a workout: the same three answers wherever it's asked */
export const EFFORT_CHOICES: { value: EffortRating; label: string }[] = [
  { value: 'EASY', label: 'Easy' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
];

/** The client's home: the Workout tab (Today and This week) */
export const HOME_TAB = 'Workout';
export const BACK_HOME = `Back to ${HOME_TAB}`;

/** Check-in states, the same on web and in the app */
export const CHECKIN_ALREADY_SENT = 'You already sent this one to your coach.';
export const CHECKIN_NOT_FOUND = {
  title: 'Check-in not found',
  body: "This check-in doesn't exist or has expired.",
} as const;
/** The request failed: not the same thing as the check-in being gone */
export const CHECKIN_LOAD_ERROR = {
  title: "Couldn't load this check-in",
  body: 'Check your connection and try again.',
  retry: 'Try again',
} as const;
export const CHECKIN_EXPIRED = `This check-in is no longer open. The next one will appear on your ${HOME_TAB} tab.`;
export function checkInReplyNote(coachFirstName: string | null | undefined): string {
  return `${coachFirstName ?? 'Your coach'} will read it and get back to you. Their reply shows up on your ${HOME_TAB} tab.`;
}

/** A flag that did not reach the server. The screen has already put it back. */
export const FLAG_ERROR = {
  save: "Couldn't save the flag. Please try again.",
  remove: "Couldn't remove the flag. Please try again.",
  /** The flag is saved but the note typed under it is not */
  note: "Couldn't save your note on the flag. Check your connection and type it again.",
} as const;
