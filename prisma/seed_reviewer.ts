/**
 * App Review accounts.
 *
 * App Store reviewers need to sign in to a working account on the API the
 * app actually ships against (production). The seeded demo accounts are
 * locked on every deployed build, so this creates a *real* coach + client
 * pair with enough going on to exercise every client screen:
 *
 *  - a 12-week plan the client is in week 3 of, with weeks 1 and 2 trained
 *    and logged, so Today has "last time" next to every set and Progress has
 *    workout history and personal bests
 *  - a pending check-in, and an answered one with the coach's reply
 *  - a chat thread with an unread message from the coach
 *
 * Credentials come from the environment and are never written anywhere in
 * the repo: put them in App Store Connect's review notes only:
 *
 *   REVIEWER_COACH_EMAIL=review-coach@example.com \
 *   REVIEWER_CLIENT_EMAIL=review-client@example.com \
 *   REVIEWER_PASSWORD='<a long random password>' \
 *   npx tsx prisma/seed_reviewer.ts
 *
 * Every run resets the client to that state, dated from today: a fresh copy
 * of the plan, the two weeks of history, the check-ins and the chat. Run it
 * again right before each App Store submission, so a reviewer never opens a
 * plan that has ended or a check-in someone already answered. Existing
 * accounts are reused, renamed back to the names below, and their password
 * is reset to REVIEWER_PASSWORD (which is how you rotate it).
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient, type EffortRating, type ExerciseCategory, type Prisma } from "@prisma/client";
import { isDemoAccount } from "../src/lib/demo";
import { isCommonPassword } from "../src/lib/validations/schemas";
import {
  calendarDayInstant,
  hourInTimeZone,
  localDayNumber,
  mondayOf,
} from "../packages/shared/src/timezone";

const prisma = new PrismaClient();

const COACH_EMAIL = process.env.REVIEWER_COACH_EMAIL?.trim().toLowerCase();
const CLIENT_EMAIL = process.env.REVIEWER_CLIENT_EMAIL?.trim().toLowerCase();
const PASSWORD = process.env.REVIEWER_PASSWORD;

// Plain names and a real-sounding bio: the reviewer sees the coach's name on
// Today, in chat and on check-ins, and App Store screenshots come from here
const COACH_NAME = "Casey Morgan";
const COACH_BIO = "Strength coach. Simple plans, done consistently.";
const CLIENT_NAME = "Sam Taylor";

const PLAN_NAME = "Foundations: 3 days a week";
// Earlier versions of this script made a 4-week plan under this name
const LEGACY_PLAN_NAME = "Foundations \u2014 3 days";
// Long enough that a reviewer looking at a later update, weeks after the
// last run, still finds the plan running
const DURATION_WEEKS = 12;
// Weeks already trained when the reviewer signs in; they land in the next one
const WEEKS_DONE = 2;
// Monday, Wednesday, Friday
const TRAINING_DAY_OFFSETS = [0, 2, 4];

/** What the client did on every set of an exercise in one week. Weight in lb, null for bodyweight. */
type Logged = { weight: number | null; reps: number[] };

type Ex = {
  name: string;
  category: ExerciseCategory;
  trackingType?: "TIME";
  sets: number;
  /** Seconds when trackingType is TIME */
  reps: number;
  repsMax?: number;
  notes?: string;
  /** Weeks 1 and 2 as logged. Reps are seconds for a timed hold. */
  log: [Logged, Logged];
};
type DayDef = {
  name: string;
  description: string;
  exercises: Ex[];
  /** Per week: minutes the session took, and how it felt */
  sessions: [{ minutes: number; effort: EffortRating }, { minutes: number; effort: EffortRating }];
};

// The plan prescribes sets and rep ranges, not weights: the client adds
// weight once every set reaches the top of the range. Week 2 shows that
// working (new bests on most lifts), and the squats follow the coach's
// check-in advice: same weight, more reps.
const DAYS: DayDef[] = [
  {
    name: "Day 1: Push",
    description: "Presses first while you're fresh. Leave two reps in the tank on every set.",
    sessions: [
      { minutes: 52, effort: "MEDIUM" },
      { minutes: 49, effort: "MEDIUM" },
    ],
    exercises: [
      {
        name: "Barbell Bench Press", category: "CHEST", sets: 4, reps: 6, repsMax: 8,
        log: [{ weight: 135, reps: [8, 8, 7, 6] }, { weight: 140, reps: [8, 7, 7, 6] }],
      },
      {
        name: "Overhead Press", category: "SHOULDERS", sets: 3, reps: 8, repsMax: 10,
        log: [{ weight: 75, reps: [10, 9, 8] }, { weight: 80, reps: [9, 8, 8] }],
      },
      {
        name: "Incline Dumbbell Press", category: "CHEST", sets: 3, reps: 10, repsMax: 12,
        log: [{ weight: 40, reps: [12, 11, 10] }, { weight: 45, reps: [11, 10, 10] }],
      },
      {
        name: "Lateral Raise", category: "SHOULDERS", sets: 3, reps: 15, notes: "Light. Control the way down.",
        log: [{ weight: 15, reps: [15, 15, 15] }, { weight: 15, reps: [15, 15, 15] }],
      },
      {
        name: "Triceps Pushdown", category: "TRICEPS", sets: 3, reps: 12,
        log: [{ weight: 50, reps: [12, 12, 12] }, { weight: 55, reps: [12, 12, 10] }],
      },
    ],
  },
  {
    name: "Day 2: Pull",
    description: "Squeeze at the top of every row. Grip gives out before your back does, so use straps if you need them.",
    sessions: [
      { minutes: 55, effort: "HARD" },
      { minutes: 51, effort: "MEDIUM" },
    ],
    exercises: [
      {
        name: "Deadlift", category: "BACK", sets: 3, reps: 5, notes: "Reset each rep. No touch-and-go.",
        log: [{ weight: 225, reps: [5, 5, 5] }, { weight: 235, reps: [5, 5, 5] }],
      },
      {
        name: "Lat Pulldown", category: "BACK", sets: 3, reps: 8, repsMax: 10,
        log: [{ weight: 120, reps: [10, 9, 8] }, { weight: 125, reps: [10, 9, 9] }],
      },
      {
        name: "Seated Cable Row", category: "BACK", sets: 3, reps: 10, repsMax: 12,
        log: [{ weight: 110, reps: [12, 12, 11] }, { weight: 120, reps: [12, 11, 10] }],
      },
      {
        name: "Face Pull", category: "SHOULDERS", sets: 3, reps: 15,
        log: [{ weight: 40, reps: [15, 15, 15] }, { weight: 40, reps: [15, 15, 15] }],
      },
      {
        name: "Dumbbell Curl", category: "BICEPS", sets: 3, reps: 12,
        log: [{ weight: 25, reps: [12, 11, 10] }, { weight: 25, reps: [12, 12, 12] }],
      },
    ],
  },
  {
    name: "Day 3: Legs",
    description: "The hard one. Warm up properly and take the full rest between squat sets.",
    sessions: [
      { minutes: 58, effort: "HARD" },
      { minutes: 56, effort: "HARD" },
    ],
    exercises: [
      {
        name: "Back Squat", category: "LEGS", sets: 4, reps: 6, repsMax: 8,
        log: [{ weight: 185, reps: [6, 6, 6, 6] }, { weight: 185, reps: [8, 8, 7, 7] }],
      },
      {
        name: "Romanian Deadlift", category: "LEGS", sets: 3, reps: 8, repsMax: 10,
        log: [{ weight: 135, reps: [10, 10, 10] }, { weight: 155, reps: [10, 9, 8] }],
      },
      {
        name: "Leg Press", category: "LEGS", sets: 3, reps: 12,
        log: [{ weight: 270, reps: [12, 12, 12] }, { weight: 290, reps: [12, 12, 12] }],
      },
      {
        name: "Walking Lunge", category: "GLUTES", sets: 2, reps: 20, notes: "20 steps total.",
        log: [{ weight: null, reps: [20, 20] }, { weight: null, reps: [20, 20] }],
      },
      {
        name: "Plank", category: "CORE", trackingType: "TIME", sets: 3, reps: 45,
        log: [{ weight: null, reps: [45, 45, 40] }, { weight: null, reps: [50, 45, 45] }],
      },
    ],
  },
];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * The instant that is `hour` o'clock on calendar day `dayNumber` in
 * `timeZone`, so a session logged "Wednesday evening" stays on Wednesday
 * wherever the reviewer is. Whole-hour offsets only, which is all a seed needs.
 */
function atLocalHour(dayNumber: number, hour: number, timeZone: string): Date {
  const guess = new Date(dayNumber * DAY_MS + hour * HOUR_MS);
  let ahead = (((hourInTimeZone(guess, timeZone) - hour) % 24) + 24) % 24;
  if (ahead > 14) ahead -= 24;
  return new Date(guess.getTime() - ahead * HOUR_MS);
}

async function ensureUser(email: string, name: string, role: "COACH" | "CLIENT", passwordHash: string) {
  const existing = await prisma.user.findFirst({ where: { email, deletedAt: null } });
  if (existing) {
    if (existing.role !== role) {
      throw new Error(`${email} exists with role ${existing.role}, expected ${role}`);
    }
    await prisma.user.update({ where: { id: existing.id }, data: { name, passwordHash } });
    console.log(`✓ ${role} exists, name and password reset: ${email}`);
    return existing;
  }
  const user = await prisma.user.create({ data: { email, name, role, passwordHash } });
  console.log(`✓ ${role} created: ${email}`);
  return user;
}

/** Nested create for the plan: the coach's template, or the client's copy of it. */
function planData(
  coachId: string,
  exerciseIdByName: Map<string, string>,
  sourceTemplateId: string | null
): Prisma.PlanUncheckedCreateInput {
  return {
    coachId,
    name: PLAN_NAME,
    description:
      "Push, pull and legs, three days a week. Add a little weight once every set hits the top of its range.",
    durationWeeks: DURATION_WEEKS,
    workoutsPerWeek: DAYS.length,
    sourceTemplateId,
    weeks: {
      create: Array.from({ length: DURATION_WEEKS }, (_, w) => ({
        weekNumber: w + 1,
        days: {
          create: DAYS.map((day, d) => ({
            orderIndex: d + 1,
            name: day.name,
            description: day.description,
            exercises: {
              create: day.exercises.map((ex, i) => ({
                exerciseId: exerciseIdByName.get(ex.name)!,
                orderIndex: i + 1,
                trackingType: ex.trackingType ?? "REPS",
                sets: ex.sets,
                reps: ex.reps,
                repsMax: ex.repsMax,
                coachNotes: ex.notes,
              })),
            },
          })),
        },
      })),
    },
  };
}

async function main() {
  if (!COACH_EMAIL || !CLIENT_EMAIL || !PASSWORD) {
    throw new Error(
      "Set REVIEWER_COACH_EMAIL, REVIEWER_CLIENT_EMAIL and REVIEWER_PASSWORD in the environment."
    );
  }
  if (isDemoAccount(COACH_EMAIL) || isDemoAccount(CLIENT_EMAIL)) {
    throw new Error("Reviewer accounts must not reuse the seeded demo emails: those are locked on deployed builds.");
  }
  if (PASSWORD.length < 12 || isCommonPassword(PASSWORD)) {
    throw new Error("REVIEWER_PASSWORD must be at least 12 characters and not a common password.");
  }
  if (COACH_EMAIL === CLIENT_EMAIL) {
    throw new Error("Coach and client need different emails.");
  }
  for (const day of DAYS) {
    for (const ex of day.exercises) {
      if (ex.log.some((week) => week.reps.length !== ex.sets)) {
        throw new Error(`${ex.name}: log one rep count per set (${ex.sets})`);
      }
    }
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  // 1. Coach
  const coachUser = await ensureUser(COACH_EMAIL, COACH_NAME, "COACH", passwordHash);
  const coachProfile = await prisma.coachProfile.upsert({
    where: { userId: coachUser.id },
    create: { userId: coachUser.id, bio: COACH_BIO },
    update: { bio: COACH_BIO },
  });

  // 2. Client
  const clientUser = await ensureUser(CLIENT_EMAIL, CLIENT_NAME, "CLIENT", passwordHash);
  const clientProfile = await prisma.clientProfile.upsert({
    where: { userId: clientUser.id },
    create: { userId: clientUser.id },
    update: {},
  });
  const timeZone = clientUser.timezone || "UTC";

  // 3. Relationship (one coach per client: reuse whatever exists)
  const relationship = await prisma.coachClientRelationship.upsert({
    where: { clientId: clientProfile.id },
    create: { coachId: coachProfile.id, clientId: clientProfile.id, status: "ACTIVE" },
    update: { coachId: coachProfile.id, status: "ACTIVE", endedAt: null, endedBy: null },
  });
  console.log(`✓ Relationship ${relationship.status}`);

  // 4. Exercises (reuse by name), then the coach's template
  const exerciseIdByName = new Map<string, string>();
  for (const day of DAYS) {
    for (const ex of day.exercises) {
      if (exerciseIdByName.has(ex.name)) continue;
      const found = await prisma.exercise.findFirst({
        where: { coachId: coachProfile.id, name: ex.name, deletedAt: null },
      });
      const rec =
        found ??
        (await prisma.exercise.create({
          data: {
            coachId: coachProfile.id,
            name: ex.name,
            category: ex.category,
            trackingType: ex.trackingType ?? "REPS",
            defaultSets: ex.sets,
            defaultReps: ex.reps,
          },
        }));
      exerciseIdByName.set(ex.name, rec.id);
    }
  }

  let template = await prisma.plan.findFirst({
    where: { coachId: coachProfile.id, name: PLAN_NAME, deletedAt: null, sourceTemplateId: null },
  });
  if (!template) {
    template = await prisma.plan.create({ data: planData(coachProfile.id, exerciseIdByName, null) });
    console.log(`✓ Template created: ${PLAN_NAME}`);
  }
  await prisma.plan.updateMany({
    where: { coachId: coachProfile.id, name: LEGACY_PLAN_NAME, sourceTemplateId: null, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  // 5. Reset the client: their own copy of the plan (clone-on-assign, as the
  // app does), started WEEKS_DONE weeks before this Monday so today falls in
  // the next week. Everything they did before goes.
  const previousPlanId = clientProfile.activePlanId;
  await prisma.workoutCompletion.deleteMany({ where: { clientId: clientProfile.id } });

  const instance = await prisma.plan.create({
    data: planData(coachProfile.id, exerciseIdByName, template.id),
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        include: {
          days: {
            orderBy: { orderIndex: "asc" },
            include: { exercises: { orderBy: { orderIndex: "asc" } } },
          },
        },
      },
    },
  });
  const startDay = mondayOf(localDayNumber(new Date(), timeZone)) - 7 * WEEKS_DONE;
  await prisma.clientProfile.update({
    where: { id: clientProfile.id },
    data: { activePlanId: instance.id, planStartDate: calendarDayInstant(startDay) },
  });

  // The copy made by the previous run, and nothing else: a QA coach may have
  // other clients on their own copies
  if (previousPlanId && previousPlanId !== instance.id) {
    await prisma.plan.deleteMany({
      where: {
        id: previousPlanId,
        coachId: coachProfile.id,
        sourceTemplateId: { not: null },
        assignedTo: { none: {} },
      },
    });
  }
  console.log(`✓ Plan assigned: week ${WEEKS_DONE + 1} of ${DURATION_WEEKS}`);

  // 6. History: every session of the weeks already done, logged set by set
  for (let w = 0; w < WEEKS_DONE; w++) {
    for (let d = 0; d < DAYS.length; d++) {
      const def = DAYS[d];
      const session = def.sessions[w];
      const planned = instance.weeks[w].days[d].exercises;
      const completedAt = atLocalHour(startDay + 7 * w + TRAINING_DAY_OFFSETS[d], 19, timeZone);
      const startedAt = new Date(completedAt.getTime() - session.minutes * 60_000);
      const totalSets = def.exercises.reduce((sum, ex) => sum + ex.sets, 0);
      const setGapMs = (session.minutes * 60_000) / totalSets;

      const completion = await prisma.workoutCompletion.create({
        data: {
          clientId: clientProfile.id,
          planId: instance.id,
          dayId: instance.weeks[w].days[d].id,
          status: "COMPLETED",
          startedAt,
          completedAt,
          completionPct: 100,
          exercisesDone: def.exercises.length,
          exercisesTotal: def.exercises.length,
          durationSec: session.minutes * 60,
          effortRating: session.effort,
        },
      });

      let setIndex = 0;
      await prisma.setCompletion.createMany({
        data: def.exercises.flatMap((ex, i) =>
          ex.log[w].reps.map((reps, s) => ({
            workoutCompletionId: completion.id,
            workoutExerciseId: planned[i].id,
            setNumber: s + 1,
            completed: true,
            actualWeight: ex.log[w].weight,
            actualReps: reps,
            completedAt: new Date(startedAt.getTime() + ++setIndex * setGapMs),
          }))
        ),
      });
    }
  }
  console.log(`✓ History: ${WEEKS_DONE * DAYS.length} workouts logged`);

  // 7. Check-ins: one answered after week 1 with the coach's reply, one waiting
  await prisma.checkIn.deleteMany({ where: { coachId: coachProfile.id, clientId: clientProfile.id } });
  const endOfWeek1 = startDay + 6;
  await prisma.checkIn.create({
    data: {
      coachId: coachProfile.id,
      clientId: clientProfile.id,
      status: "COMPLETED",
      effortRating: "MEDIUM",
      // One of the form's four answers; the client's words go in the note
      clientFeeling: "NORMAL",
      painBlockers: "Good first week. Squats felt heavy on the last set but nothing hurt.",
      clientRespondedAt: atLocalHour(endOfWeek1, 18, timeZone),
      coachFeedback:
        "That's exactly where the last set should feel. Keep the squat weight the same this week and aim for the top of the range.",
      planAdjustment: false,
      coachRespondedAt: atLocalHour(endOfWeek1 + 1, 8, timeZone),
      completedAt: atLocalHour(endOfWeek1 + 1, 8, timeZone),
      createdAt: atLocalHour(endOfWeek1, 9, timeZone),
    },
  });
  await prisma.checkIn.create({
    data: { coachId: coachProfile.id, clientId: clientProfile.id, status: "PENDING" },
  });
  console.log("✓ Check-ins: one in history, one waiting");

  // 8. Chat: a short thread, last message from the coach and unread
  await prisma.message.deleteMany({
    where: {
      OR: [
        { senderId: coachUser.id, recipientId: clientUser.id },
        { senderId: clientUser.id, recipientId: coachUser.id },
      ],
    },
  });
  const yesterday = localDayNumber(new Date(), timeZone) - 1;
  await prisma.message.createMany({
    data: [
      {
        senderId: coachUser.id,
        recipientId: clientUser.id,
        content: "Welcome aboard! Your first block is up: push, pull and legs, three days a week. Start whenever you're ready.",
        readAt: atLocalHour(startDay - 2, 12, timeZone),
        createdAt: atLocalHour(startDay - 2, 10, timeZone),
      },
      {
        senderId: clientUser.id,
        recipientId: coachUser.id,
        content: "Thanks! Starting Monday.",
        readAt: atLocalHour(startDay - 2, 13, timeZone),
        createdAt: atLocalHour(startDay - 2, 12, timeZone),
      },
      {
        senderId: coachUser.id,
        recipientId: clientUser.id,
        content:
          "Two solid weeks, and new bests on most of your lifts. Same plan this week. Flag anything that doesn't feel right during a session and I'll take a look.",
        readAt: null,
        createdAt: atLocalHour(yesterday, 18, timeZone),
      },
    ],
  });
  console.log("✓ Chat thread ready");

  console.log("\nReviewer accounts ready. Put the emails and password in App Store Connect → App Review Information only.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
