/**
 * What the sign-in screens say when signing in fails, so the web page and
 * the app give the same reason for the same refusal.
 */
export const SIGN_IN_ERROR = {
  /** Wrong email or wrong password: never says which */
  invalid: 'Invalid email or password',
  /** The limiter's window is 15 minutes (loginLimiter in src/lib/rate-limit.ts) */
  rateLimited: 'Too many sign-in attempts. Wait 15 minutes and try again, or reset your password.',
  demoLocked: 'Demo access is switched off on this deployment.',
  /** The server answered, but not with yes or no: not the person's password */
  unavailable: "Couldn't sign you in right now. Try again in a moment.",
  /** No answer at all */
  network: "Couldn't reach Logbook. Check your connection and try again.",
} as const;
