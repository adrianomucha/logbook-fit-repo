import { z } from "zod";
import { MAX_SETS_PER_REQUEST } from "../set-writes";
import { WEIGHT_UNITS } from "../weight-units";

// Weights travel in lb (the storage unit). 2,500 lb leaves room for a kg
// coach's 1,000 kg once converted.
const MAX_STORED_WEIGHT = 2500;

// ──────────────────────────────────────
// AUTH
// ──────────────────────────────────────

/**
 * Passwords that satisfy the letter+number rule yet still top every breach
 * corpus. Compared case-insensitively; purely alphabetic or numeric staples
 * ("password", "12345678") are already caught by the character rules.
 */
const COMMON_PASSWORDS = new Set([
  "password1",
  "password123",
  "passw0rd",
  "p@ssw0rd",
  "qwerty123",
  "qwerty12345",
  "abc12345",
  "abcd1234",
  "letmein1",
  "welcome1",
  "welcome123",
  "iloveyou1",
  "sunshine1",
  "monkey123",
  "dragon123",
  "football1",
  "baseball1",
  "superman1",
  "trustno1",
  "1q2w3e4r",
  "1qaz2wsx",
  "123456789a",
  "a1234567",
  "aa123456",
]);

/** Shared with the live password checklist in the auth forms. */
export const isCommonPassword = (password: string) =>
  COMMON_PASSWORDS.has(password.toLowerCase());

/** bcrypt reads BYTES, so multi-byte characters count more than once. */
export const passwordByteLength = (password: string) =>
  new TextEncoder().encode(password).length;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

/**
 * The one rule set for every place a user picks a password (signup, reset).
 * The 72 limit is bcrypt's input size in BYTES — anything longer is silently
 * truncated at hash time, so two "different" passwords would compare equal.
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, "Password must be at least 8 characters")
  .regex(/[a-zA-Z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .refine((password) => passwordByteLength(password) <= PASSWORD_MAX_BYTES, {
    message: "Password must be at most 72 characters",
  })
  .refine((password) => !isCommonPassword(password), {
    message: "This password is too common. Pick something harder to guess",
  });

export const signupSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email(),
    password: passwordSchema,
    name: z.string().min(1, "Name is required").max(100),
    role: z.enum(["COACH", "CLIENT"]).optional(),
    inviteToken: z.string().optional(),
    // Waitlist beta invite — unlocks COACH signup while the beta is closed
    betaToken: z.string().optional(),
  })
  .refine((data) => data.role || data.inviteToken, {
    message: "Either role or inviteToken must be provided",
    path: ["role"],
  });

export const passwordResetRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  password: passwordSchema,
});

// Native-app sign-in. Only presence is checked: this is a *login*, so the
// password rules that apply when picking one (passwordSchema) must not
// lock out an account created before those rules existed.
export const mobileLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1, "Password is required"),
});

// Account deletion confirmation — the current password, presence only.
export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Password is required"),
});

// ──────────────────────────────────────
// ACCOUNT SETTINGS
// ──────────────────────────────────────

export const BIO_MAX_LENGTH = 500;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  // Coach-only in practice — the API ignores it for accounts without a coach
  // profile. Empty string clears the bio.
  bio: z
    .string()
    .trim()
    .max(BIO_MAX_LENGTH, `Keep the bio under ${BIO_MAX_LENGTH} characters`)
    .optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
});

// ──────────────────────────────────────
// EXERCISES
// ──────────────────────────────────────

const exerciseCategoryEnum = z.enum([
  "CHEST",
  "BACK",
  "SHOULDERS",
  "BICEPS",
  "TRICEPS",
  "LEGS",
  "GLUTES",
  "CORE",
  "CARDIO",
  "FULL_BODY",
  "OTHER",
]);

const trackingTypeEnum = z.enum(["REPS", "TIME"]);

export const createExerciseSchema = z.object({
  name: z.string().min(1, "Exercise name is required").max(100),
  category: exerciseCategoryEnum.optional().default("OTHER"),
  trackingType: trackingTypeEnum.optional().default("REPS"),
  defaultSets: z.number().int().min(1).max(20).optional(),
  // Rep count, or seconds when trackingType = TIME (up to 1 hour)
  defaultReps: z.number().int().min(1).max(3600).optional(),
  defaultWeight: z.number().min(0).max(MAX_STORED_WEIGHT).optional(),
  defaultRest: z.number().int().min(0).max(600).optional(),
  instructions: z.string().max(1000).optional(),
});

export const updateExerciseSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  category: exerciseCategoryEnum.optional(),
  trackingType: trackingTypeEnum.optional(),
  defaultSets: z.number().int().min(1).max(20).optional(),
  defaultReps: z.number().int().min(1).max(3600).optional(),
  defaultWeight: z.number().min(0).max(MAX_STORED_WEIGHT).nullable().optional(),
  defaultRest: z.number().int().min(0).max(600).nullable().optional(),
  instructions: z.string().max(1000).nullable().optional(),
});

// ──────────────────────────────────────
// WORKOUT EXERCISES (coach plan editing)
// ──────────────────────────────────────

export const addWorkoutExerciseSchema = z.object({
  exerciseId: z.string().uuid(),
  trackingType: trackingTypeEnum.optional(),
  sets: z.number().int().min(1).max(20).optional(),
  // Rep count, or seconds when trackingType = TIME (up to 1 hour)
  reps: z.number().int().min(1).max(3600).optional(),
  repsMax: z.number().int().min(1).max(3600).nullable().optional(),
  weight: z.number().min(0).max(MAX_STORED_WEIGHT).nullable().optional(),
  restSeconds: z.number().int().min(0).max(600).nullable().optional(),
  coachNotes: z.string().max(1000).nullable().optional(),
  orderIndex: z.number().int().min(0).optional(),
  supersetWithPrevious: z.boolean().optional(),
});

// exerciseId is optional here: sent only when the coach swaps the exercise
// itself ("Replace"), never on an ordinary edit of sets and reps. The route
// refuses the swap once the client has logged sets on the row.
export const updateWorkoutExerciseSchema = addWorkoutExerciseSchema.partial({
  exerciseId: true,
});

// ──────────────────────────────────────
// CHECK-INS
// ──────────────────────────────────────

export const createCheckInSchema = z.object({
  clientProfileId: z.string().uuid(),
});

const effortRatingEnum = z.enum(["EASY", "MEDIUM", "HARD"]);

/** How the client's body feels: the four answers both apps offer. */
export const CLIENT_FEELINGS = ["FRESH", "NORMAL", "TIRED", "RUN_DOWN"] as const;

export const clientRespondSchema = z.object({
  effortRating: effortRatingEnum.optional(),
  // The column is VARCHAR(500); a longer note used to pass here and 500
  painBlockers: z.string().max(500).optional(),
  // One of the form's four answers, not free text: the coach's screens map
  // it to a label and a colour, and anything else rendered as nothing
  clientFeeling: z.enum(CLIENT_FEELINGS).optional(),
});

export const coachRespondSchema = z.object({
  // Both review screens refuse an empty reply; so does the server. A
  // check-in completed with no words would push "your coach replied" at
  // the client with nothing to read.
  coachFeedback: z.string().trim().min(1, "Write a response before completing the check-in").max(2000),
  planAdjustment: z.boolean().optional(),
});

// IANA identifiers top out well under this ("America/Argentina/ComodRivadavia"
// is 30 chars); the runtime Intl check in the route is the real gate.
export const timezoneSchema = z.object({
  timezone: z.string().min(1).max(64),
});

export const weightUnitSchema = z.object({
  weightUnit: z.enum(WEIGHT_UNITS),
});

// Interval choices mirror the coach UI exactly — the server accepts nothing
// looser (see backlog item on server validation drifting behind the UI).
export const checkInScheduleSchema = z
  .object({
    enabled: z.boolean().optional(),
    intervalDays: z
      .union([z.literal(3), z.literal(7), z.literal(14), z.literal(28)])
      .optional(),
    // 0 = Sunday … 6 = Saturday (UTC); null = whenever the interval elapses
    dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  })
  .refine(
    (d) =>
      d.enabled !== undefined ||
      d.intervalDays !== undefined ||
      d.dayOfWeek !== undefined,
    { message: "Provide at least one schedule setting" }
  );

// ──────────────────────────────────────
// PLANS
// ──────────────────────────────────────

/** Most weeks a plan can have, in every path that creates or grows one. */
export const MAX_PLAN_WEEKS = 12;

export const createPlanSchema = z.object({
  name: z.string().min(3, "Plan name must be at least 3 characters").max(50),
  description: z.string().max(200).optional().default(""),
  durationWeeks: z.number().int().min(1).max(MAX_PLAN_WEEKS).optional().default(4),
  workoutsPerWeek: z.number().int().min(1).max(7).optional().default(4),
});

// PUT /api/plans/[id]. Partial, and the name cap matches the editor's
// rename field (100), which is looser than creation's 50.
export const updatePlanSchema = z.object({
  name: z.string().trim().min(1, "Plan name is required").max(100).optional(),
  description: z.string().max(200).optional(),
  durationWeeks: z.number().int().min(1).max(MAX_PLAN_WEEKS).optional(),
  workoutsPerWeek: z.number().int().min(1).max(7).optional(),
});

// PUT /api/days/[id]. An empty name clears it; caps sit at or above the
// editor's own (80 and 500) so nothing it sends is refused.
export const updateDaySchema = z.object({
  name: z.string().max(100).optional(),
  description: z.string().max(1000).nullable().optional(),
});

// POST /api/plans/[id]/weeks: optional names for the new week's days
export const addWeekSchema = z.object({
  days: z
    .array(z.object({ name: z.string().max(100).optional() }))
    .min(1)
    .max(7)
    .optional(),
});

/** When a newly assigned plan begins (see plan-start.ts); omitted means today */
export const planStartChoiceSchema = z.enum(["today", "monday"]);

export const assignPlanSchema = z.object({
  clientProfileId: z.string().uuid(),
  startOn: planStartChoiceSchema.optional(),
  // Only the "build a new plan for this client" flow sets this: the coach
  // creates the plan and fills it in on the client's copy. Picking an
  // existing template that happens to be empty is refused.
  allowEmpty: z.boolean().optional(),
});

export const continuePlanSchema = z.object({
  startOn: planStartChoiceSchema.optional(),
});

// ──────────────────────────────────────
// MESSAGES
// ──────────────────────────────────────

export const sendMessageSchema = z.object({
  // Optional for client senders — their only possible recipient is their
  // coach, which the server resolves. Coaches must always specify one.
  recipientId: z.string().uuid().optional(),
  content: z.string().min(1, "Message cannot be empty").max(5000),
  workoutReferenceId: z.string().uuid().optional(),
  exerciseReferenceId: z.string().uuid().optional(),
});

// ──────────────────────────────────────
// PUSH NOTIFICATIONS
// ──────────────────────────────────────

/**
 * Hosts of the browser push services (Chrome and most Chromium browsers use
 * FCM, Firefox Mozilla's autopush, Edge WNS, Safari Apple's). The server
 * POSTs to a subscription's endpoint, so accepting any URL would let a
 * signed-in user point those requests at a host of their choosing.
 */
const WEB_PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

/** True for an https URL on a known browser push service. */
export function isAllowedWebPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "") return false;
  const host = url.hostname.toLowerCase();
  return WEB_PUSH_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

// Shape produced by PushSubscription.toJSON() in the browser. The endpoint is
// an https URL owned by the browser's push service (FCM, Mozilla, Apple).
const webPushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(1000)
    .refine(isAllowedWebPushEndpoint, "Unsupported push service"),
  keys: z.object({
    p256dh: z.string().min(1).max(255),
    auth: z.string().min(1).max(255),
  }),
});

// What expo-notifications hands the native app. Mirrors Expo.isExpoPushToken
// without importing the (Node-only) server SDK into this browser-shared file.
const EXPO_PUSH_TOKEN_RE = /^(Expo|Exponent)PushToken\[[^\]]+\]$/;
export const expoPushTokenSchema = z
  .string()
  .max(255)
  .regex(EXPO_PUSH_TOKEN_RE, "Not an Expo push token");

const expoPushSubscriptionSchema = z.object({
  provider: z.literal("EXPO"),
  token: expoPushTokenSchema,
  // "Adrian's iPhone" — the app's equivalent of a browser's user-agent
  deviceName: z.string().trim().max(255).optional(),
});

// Browsers send the bare toJSON() shape (no provider); the app says EXPO.
export const pushSubscriptionSchema = z.union([
  expoPushSubscriptionSchema,
  webPushSubscriptionSchema,
]);

export const pushUnsubscribeSchema = z.union([
  z.object({ provider: z.literal("EXPO"), token: expoPushTokenSchema }),
  z.object({ endpoint: z.string().url().max(1000) }),
]);

// ──────────────────────────────────────
// WORKOUTS
// ──────────────────────────────────────

export const startWorkoutSchema = z.object({
  dayId: z.string().uuid(),
});

export const finishWorkoutSchema = z.object({
  effortRating: effortRatingEnum.optional(),
});

export const updateSetsSchema = z.object({
  sets: z
    .array(
      z.object({
        workoutExerciseId: z.string().uuid(),
        // Bounded like the coach's side: prescriptions top out at 20 sets,
        // 3600 reps-or-seconds and MAX_STORED_WEIGHT, so a client can't store
        // absurd "personal bests", overflow the Int columns (a 500), or pile
        // up unlimited set rows on one workout
        setNumber: z.number().int().min(1).max(20),
        completed: z.boolean(),
        actualWeight: z.number().min(0).max(MAX_STORED_WEIGHT).optional(),
        actualReps: z.number().int().min(0).max(3600).optional(),
      })
    )
    .min(1)
    .max(MAX_SETS_PER_REQUEST),
});

export const flagExerciseSchema = z.object({
  workoutExerciseId: z.string().uuid(),
  // The column is VARCHAR(200) and both apps cap the field there; 500 here
  // let a longer note through validation to fail in the database
  note: z.string().max(200).optional(),
});

export const unflagExerciseSchema = z.object({
  workoutExerciseId: z.string().uuid(),
});

// ──────────────────────────────────────
// INVITES
// ──────────────────────────────────────

export const createInviteSchema = z.object({
  email: z.string().email().optional(),
  note: z.string().trim().max(280).optional(),
});

// ──────────────────────────────────────
// WAITLIST
// ──────────────────────────────────────

/**
 * Attribution captured alongside a signup. Every field is optional and
 * attacker-controlled, so each is trimmed and hard-capped — these are only
 * ever read back by admins in a CSV, never rendered as HTML.
 */
const attributionValue = z.string().trim().max(120).optional();

export const waitlistSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  source: attributionValue,
  medium: attributionValue,
  campaign: attributionValue,
  referrer: z.string().trim().max(300).optional(),
});

/** The buckets offered by the confirmation-screen qualifying question. */
export const WAITLIST_CLIENT_COUNTS = [
  '1-5',
  '6-15',
  '16-30',
  '30+',
  'not-coaching',
] as const;

/**
 * The confirmation screen's second question: what the coach runs their
 * coaching on today. Spreadsheet coaches are who the importer is for, and the
 * named apps are the ones a comparison page would have to answer.
 */
export const WAITLIST_CURRENT_TOOLS = [
  'spreadsheets',
  'notes-and-messages',
  'trainerize',
  'truecoach',
  'everfit',
  'other-app',
] as const;

/** Each answer is saved as soon as it's picked, so either can come alone. */
/** The admin marks how a past setup call went. */
export const setupCallOutcomeSchema = z.object({
  outcome: z.enum(['COMPLETED', 'NO_SHOW']),
  /** With NO_SHOW: also email the coach a link to book another time */
  email: z.boolean().optional(),
});

/** The confirmation card is done (or being left): send the welcome. */
export const waitlistWelcomeSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
});

export const waitlistQualifySchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(255),
    clientCount: z.enum(WAITLIST_CLIENT_COUNTS).optional(),
    currentTool: z.enum(WAITLIST_CURRENT_TOOLS).optional(),
  })
  .refine((v) => v.clientCount !== undefined || v.currentTool !== undefined, {
    message: 'Nothing to save',
  });

export const waitlistInviteSchema = z.object({
  id: z.string().uuid(),
});

// ──────────────────────────────────────
// CLIENT ERROR REPORTS
// ──────────────────────────────────────

/**
 * Crash report posted by the app's error boundaries. Unauthenticated and
 * attacker-writable by definition, so every field is hard-capped and the
 * handler only ever logs it — nothing is stored or rendered.
 */
export const clientErrorReportSchema = z.object({
  message: z.string().trim().max(500),
  digest: z.string().trim().max(100).optional(),
  url: z.string().trim().max(1000).optional(),
  stack: z.string().max(4000).optional(),
  // Which app crashed. Absent from the web's reports (older cached clients
  // included), so absent means web.
  platform: z.enum(["web", "ios", "android"]).optional(),
});

// ──────────────────────────────────────
// PRODUCT FEEDBACK
// ──────────────────────────────────────

export const FEEDBACK_CATEGORIES = ["BUG", "IDEA", "OTHER"] as const;
export const FEEDBACK_STATUSES = ["NEW", "REVIEWED", "RESOLVED"] as const;

/**
 * In-app feedback from the account menu's dialog. pageUrl is auto-captured
 * by the client and only ever displayed as text on the admin page, but it's
 * still user-controllable input — hence the hard cap.
 */
export const feedbackSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  message: z.string().trim().min(1, "Tell us something first").max(2000),
  pageUrl: z.string().trim().max(1000).optional(),
});

/** Admin-only status transition on /admin/feedback. */
export const feedbackStatusSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES),
});
