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

/** The short warning above the Delete account button in settings, per role */
export const DELETE_ACCOUNT_WARNING = {
  COACH:
    'Deleting your account ends every client relationship and deletes your plans and exercise library. Workouts your clients already logged stay in their history. This can’t be undone.',
  CLIENT:
    'Deleting your account removes your name and email everywhere. Your coach keeps their history under “Deleted account”. This can’t be undone.',
} as const;

/** What deleting the account does, per role: the delete dialog on the web and the sheet in the app */
export const DELETE_ACCOUNT_EFFECTS = {
  COACH:
    'Your clients lose their assigned plans and the chat with you, and any open invite links stop working. Your plans and exercise library are deleted. Workouts your clients already logged stay in their history.',
  CLIENT:
    'Your coach loses their plan assignment and the chat with you. Your name and email are removed; the workouts and check-ins you completed stay in your coach’s history under “Deleted account”.',
} as const;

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

/**
 * Asked before a workout in progress goes back to not started: for a Start
 * tapped by mistake, or a session the client won't finish. The workout
 * screen's header offers it while the session is open.
 */
export const RESET_WORKOUT_COPY = {
  title: 'Reset this workout?',
  message: 'The clock stops and the workout goes back to not started.',
  /** Only when something was logged: an empty session loses nothing */
  warning: 'The sets, flags and notes you logged are cleared.',
  confirm: 'Reset workout',
  /** The header button's screen-reader name */
  label: 'Reset workout',
  done: 'Workout reset',
  failed: "Couldn't reset the workout. Please try again.",
} as const;

export type EffortRating ='EASY' | 'MEDIUM' | 'HARD';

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

/**
 * Flagging an exercise for the coach during a workout. Once the note is
 * written the flag folds into a one-line summary at the end of the exercise,
 * and removing it always asks first: it deletes the note too.
 */
export const FLAG_COPY = {
  add: 'Flag for coach',
  title: 'Flagged for coach',
  placeholder: 'Sore left shoulder on the last set',
  noNote: 'Add a note for your coach',
  edit: 'Edit',
  done: 'Done',
  messageCoach: 'Message coach',
  remove: 'Remove flag',
  confirmTitle: 'Remove this flag?',
  confirmBody: 'Your note is deleted and your coach won’t see it.',
  confirmKeep: 'Keep',
  confirmRemove: 'Remove',
} as const;

/** The flag note field's label, read by screen readers */
export function flagNoteLabel(exerciseName: string): string {
  return `Note for your coach about ${exerciseName}`;
}

/** The countdown that starts when a set is ticked, from the rest the coach set */
export const REST_TIMER_COPY = {
  label: 'Rest',
  paused: 'Paused',
  skip: 'Skip',
  /** Read out when the countdown reaches zero */
  over: 'Rest over',
} as const;

export function skipRestLabel(setNumber: number): string {
  return `Skip rest after set ${setNumber}`;
}

export function skipRestBeforeLabel(exerciseName: string): string {
  return `Skip rest before ${exerciseName}`;
}

/** A flag that did not reach the server. The screen has already put it back. */
export const FLAG_ERROR = {
  save: "Couldn't save the flag. Please try again.",
  remove: "Couldn't remove the flag. Please try again.",
  /** The flag is saved but the note typed under it is not */
  note: "Couldn't save your note on the flag. Check your connection and type it again.",
} as const;
