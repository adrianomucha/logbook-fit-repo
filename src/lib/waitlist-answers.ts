/**
 * The confirmation card's two questions, with the wording shown for each
 * answer. Values match `waitlistQualifySchema`. Shared by the waitlist form
 * and the admin's upcoming-calls view, so both read an answer the same way.
 */

/** "How many clients are you coaching right now?" */
export const CLIENT_COUNTS = [
  { value: '1-5', label: '1–5' },
  { value: '6-15', label: '6–15' },
  { value: '16-30', label: '16–30' },
  { value: '30+', label: '30+' },
  { value: 'not-coaching', label: 'Not coaching yet' },
] as const;

/** "What do you run your coaching on today?" Values match `WAITLIST_CURRENT_TOOLS`. */
export const CURRENT_TOOLS = [
  { value: 'spreadsheets', label: 'Sheets or Excel' },
  { value: 'notes-and-messages', label: 'Notes and messages' },
  { value: 'trainerize', label: 'Trainerize' },
  { value: 'truecoach', label: 'TrueCoach' },
  { value: 'everfit', label: 'Everfit' },
  { value: 'other-app', label: 'Another app' },
] as const;

/** The label for a stored answer; the raw value if it's not one we know. */
export function answerLabel(
  options: readonly { value: string; label: string }[],
  value: string | null | undefined
): string | null {
  if (!value) return null;
  return options.find((o) => o.value === value)?.label ?? value;
}
