// Idempotent demo seed: safe to re-run; converges instead of duplicating.
//
// Uniqueness for User.email, Exercise (coachId, name), and Plan (coachId, name)
// lives in partial unique indexes (WHERE "deletedAt" IS NULL: see migrations
// 20260227_db_hardening / 20260612_reassert_db_hardening), not in the Prisma
// schema, so prisma.upsert can't key on them. Those models use find-then-create.
// Everything else (weeks, days, workout exercises, completions, sets, flags,
// relationships) upserts on its real unique key. Messages and check-ins have no
// unique key, so they're matched by content.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { QUICK_START_EXERCISES } from "../src/lib/quick-start-exercises";
import { isDemoAccount } from "../src/lib/demo";
import { createSampleClient } from "../src/lib/sample-client";

const prisma = new PrismaClient();

// Helper: date N days ago
function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(8, 0, 0, 0);
  return d;
}

function hoursAgo(n: number): Date {
  return new Date(Date.now() - n * 60 * 60 * 1000);
}

async function seed() {
  console.log("Seeding database...\n");

  const passwordHash = await bcrypt.hash("demo1234", 10);

  // ─────────────────────────────────────────────
  // Idempotency helpers
  // ─────────────────────────────────────────────

  async function ensureUser(opts: {
    email: string;
    name: string;
    role: "COACH" | "CLIENT";
  }) {
    // Every account seeded here shares one public password, so the demo lock
    // must recognise it: otherwise it stays signable-in on a deployed build
    // with credentials that are printed on the login page and sit in this
    // repo. isDemoAccount names its accounts exactly, so a new one added
    // here has to be added there too; fail loudly rather than ship a hole.
    if (!isDemoAccount(opts.email)) {
      throw new Error(
        `Seeded demo account ${opts.email} is not covered by isDemoAccount(): ` +
          `add it to DEMO_CLIENT_EMAILS/DEMO_LOGIN_EMAILS in src/lib/demo.ts, ` +
          `or NEXT_PUBLIC_DEMO_MODE will not gate it.`
      );
    }
    const existing = await prisma.user.findFirst({
      where: { email: { equals: opts.email, mode: "insensitive" }, deletedAt: null },
    });
    if (existing) return existing;
    return prisma.user.create({
      data: { email: opts.email, passwordHash, name: opts.name, role: opts.role },
    });
  }

  async function ensureExercise(
    coachId: string,
    ex: {
      name: string;
      category: string;
      trackingType?: "REPS" | "TIME";
      defaultSets?: number;
      defaultReps?: number;
      defaultRest?: number;
    }
  ) {
    const trackingType = ex.trackingType ?? "REPS";
    const existing = await prisma.exercise.findFirst({
      where: { coachId, name: ex.name, deletedAt: null },
    });
    if (existing) {
      // Older seeds dropped the tracking type, so timed exercises read as reps
      if (existing.trackingType !== trackingType) {
        return prisma.exercise.update({ where: { id: existing.id }, data: { trackingType } });
      }
      return existing;
    }
    return prisma.exercise.create({
      data: {
        coachId,
        name: ex.name,
        category: ex.category as never,
        trackingType,
        defaultSets: ex.defaultSets,
        defaultReps: ex.defaultReps,
        defaultRest: ex.defaultRest,
      },
    });
  }

  async function ensureMessage(
    senderId: string,
    recipientId: string,
    content: string,
    opts: { readAt: Date | null; createdAt: Date }
  ) {
    const existing = await prisma.message.findFirst({
      where: { senderId, recipientId, content },
    });
    if (existing) return existing;
    return prisma.message.create({
      data: { senderId, recipientId, content, readAt: opts.readAt, createdAt: opts.createdAt },
    });
  }

  // ─────────────────────────────────────────────
  // 1. COACH
  // ─────────────────────────────────────────────
  const coachUser = await ensureUser({
    email: "coach@logbook.fit",
    name: "Sarah Johnson",
    role: "COACH",
  });
  const coachProfile = await prisma.coachProfile.upsert({
    where: { userId: coachUser.id },
    create: {
      userId: coachUser.id,
      bio: "Strength & conditioning coach specializing in progressive overload programs",
    },
    update: {},
  });
  const coachProfileId = coachProfile.id;
  console.log(`✓ Coach: ${coachUser.name} (${coachUser.email})`);

  async function ensureCheckIn(
    clientId: string,
    data: {
      status: "PENDING" | "CLIENT_RESPONDED" | "COMPLETED";
      effortRating?: "EASY" | "MEDIUM" | "HARD";
      /** One of the form's four answers */
      clientFeeling?: "FRESH" | "NORMAL" | "TIRED" | "RUN_DOWN";
      /** "Anything else for your coach?" Unique per check-in in this seed. */
      painBlockers?: string | null;
      clientRespondedAt?: Date;
      coachFeedback?: string;
      planAdjustment?: boolean;
      coachRespondedAt?: Date;
      completedAt?: Date;
      createdAt: Date;
    }
  ) {
    // No unique key on check-ins: match the client's note (unique per check-in
    // in this seed), or any open PENDING check-in for content-less ones.
    // Databases seeded before the feeling became one of four answers hold
    // the note in clientFeeling; those rows are found too and converge.
    const existing = await prisma.checkIn.findFirst({
      where: data.painBlockers
        ? {
            coachId: coachProfileId,
            clientId,
            OR: [
              { painBlockers: data.painBlockers },
              // The first sentence is enough to recognise the old row
              { clientFeeling: { startsWith: data.painBlockers.slice(0, 20) } },
            ],
          }
        : { coachId: coachProfileId, clientId, status: "PENDING" },
    });
    if (existing) {
      if (existing.clientFeeling !== (data.clientFeeling ?? null) || existing.painBlockers !== (data.painBlockers ?? null)) {
        return prisma.checkIn.update({
          where: { id: existing.id },
          data: { clientFeeling: data.clientFeeling ?? null, painBlockers: data.painBlockers ?? null },
        });
      }
      return existing;
    }
    return prisma.checkIn.create({ data: { coachId: coachProfileId, clientId, ...data } });
  }

  // ─────────────────────────────────────────────
  // 2. EXERCISE LIBRARY
  // ─────────────────────────────────────────────
  const exercises: Record<string, string> = {};
  for (const ex of QUICK_START_EXERCISES) {
    const rec = await ensureExercise(coachProfileId, ex);
    exercises[ex.name] = rec.id;
  }
  // Add HIIT/conditioning exercises not in the quick-start library
  const hiitExercises = [
    { name: "Burpee", category: "FULL_BODY" as const, defaultSets: 4, defaultReps: 12 },
    { name: "Jump Squat", category: "LEGS" as const, defaultSets: 4, defaultReps: 20 },
    { name: "Mountain Climber", category: "CORE" as const, defaultSets: 4, defaultReps: 20 },
    { name: "Push-Up", category: "CHEST" as const, defaultSets: 4, defaultReps: 15 },
    { name: "Kettlebell Swing", category: "FULL_BODY" as const, defaultSets: 4, defaultReps: 15 },
    { name: "Box Jump", category: "LEGS" as const, defaultSets: 4, defaultReps: 12 },
    { name: "Battle Rope", category: "FULL_BODY" as const, trackingType: "TIME" as const, defaultSets: 4, defaultReps: 30 },
    { name: "Rowing Machine", category: "CARDIO" as const, trackingType: "TIME" as const, defaultSets: 5, defaultReps: 300 },
    { name: "Assault Bike", category: "CARDIO" as const, trackingType: "TIME" as const, defaultSets: 5, defaultReps: 300 },
    { name: "Thrusters", category: "FULL_BODY" as const, defaultSets: 4, defaultReps: 12 },
  ];

  for (const ex of hiitExercises) {
    const rec = await ensureExercise(coachProfileId, ex);
    exercises[ex.name] = rec.id;
  }

  console.log(`✓ ${QUICK_START_EXERCISES.length + hiitExercises.length} exercises ensured`);

  // ─────────────────────────────────────────────
  // 3. CLIENTS
  // ─────────────────────────────────────────────
  async function ensureClient(email: string, name: string) {
    const user = await ensureUser({ email, name, role: "CLIENT" });
    const profile = await prisma.clientProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id },
      update: {},
    });
    return { user, profile };
  }

  const mike = await ensureClient("client@logbook.fit", "Mike Chen");
  const emma = await ensureClient("emma@demo.logbook.fit", "Emma Wilson");
  const alex = await ensureClient("alex@demo.logbook.fit", "Alex Rodriguez");
  const jordan = await ensureClient("jordan@demo.logbook.fit", "Jordan Lee");

  // Coach-client relationships: converge to ACTIVE so re-seeding revives a
  // demo roster where relationships were ended via terminate/unsubscribe
  for (const client of [mike, emma, alex, jordan]) {
    await prisma.coachClientRelationship.upsert({
      where: { coachId_clientId: { coachId: coachProfileId, clientId: client.profile.id } },
      // Weekly auto check-ins on, so the seeded workspace can demo the loop
      create: {
        coachId: coachProfileId,
        clientId: client.profile.id,
        status: "ACTIVE",
        checkInScheduleEnabled: true,
        checkInIntervalDays: 7,
      },
      update: { status: "ACTIVE", endedAt: null, endedBy: null, checkInScheduleEnabled: true },
    });
  }
  console.log(`✓ 4 clients ensured & linked to coach`);

  // ─────────────────────────────────────────────
  // 4. PLANS
  // ─────────────────────────────────────────────
  type ExTemplate = {
    name: string;
    sets: number;
    reps: number;
    /** Top of a rep range: reps 8 + repsMax 10 reads "8-10" */
    repsMax?: number;
    weight?: number;
    trackingType?: "REPS" | "TIME";
    /** Done back to back with the exercise above */
    supersetWithPrevious?: boolean;
  };
  type DayTemplate = { name: string; exercises: ExTemplate[] };

  async function ensurePlan(data: { name: string; description: string; durationWeeks: number }) {
    const existing = await prisma.plan.findFirst({
      where: { coachId: coachProfileId, name: data.name, deletedAt: null },
    });
    if (existing) return existing;
    return prisma.plan.create({ data: { coachId: coachProfileId, workoutsPerWeek: 4, ...data } });
  }

  // A client trains on their own copy of a template (clone-on-assign, see
  // src/lib/plan-clone.ts), so the seed makes one copy per client rather than
  // pointing everyone at the template. Found again by its source template
  // and the client on it.
  async function ensureInstance(
    template: { id: string; name: string; description: string | null; durationWeeks: number },
    clientProfileId: string
  ) {
    const profile = await prisma.clientProfile.findUnique({
      where: { id: clientProfileId },
      select: { activePlan: { select: { id: true, sourceTemplateId: true } } },
    });
    if (profile?.activePlan?.sourceTemplateId === template.id) {
      return prisma.plan.findUniqueOrThrow({ where: { id: profile.activePlan.id } });
    }
    // Seeded before clone-on-assign: the client's workouts hang off the
    // template itself. Drop them; they are re-created on the copy below.
    await prisma.workoutCompletion.deleteMany({ where: { clientId: clientProfileId, planId: template.id } });
    return prisma.plan.create({
      data: {
        coachId: coachProfileId,
        name: template.name,
        description: template.description,
        durationWeeks: template.durationWeeks,
        workoutsPerWeek: 4,
        sourceTemplateId: template.id,
      },
    });
  }

  // Days are sequential workout days (orderIndex 1..N, rest days implicit).
  // weeklyWeightIncrement adds linear weight progression across weeks.
  async function ensurePlanWeeks(
    planId: string,
    dayTemplates: DayTemplate[],
    numWeeks: number,
    weeklyWeightIncrement: number
  ) {
    const weeks: { weekId: string; days: { dayId: string; exerciseIds: string[] }[] }[] = [];

    for (let weekNum = 1; weekNum <= numWeeks; weekNum++) {
      const week = await prisma.week.upsert({
        where: { planId_weekNumber: { planId, weekNumber: weekNum } },
        create: { planId, weekNumber: weekNum },
        update: {},
      });

      const weekDays: { dayId: string; exerciseIds: string[] }[] = [];

      for (let d = 0; d < dayTemplates.length; d++) {
        const tmpl = dayTemplates[d];
        const day = await prisma.day.upsert({
          where: { weekId_orderIndex: { weekId: week.id, orderIndex: d + 1 } },
          create: { weekId: week.id, orderIndex: d + 1, name: tmpl.name },
          update: {},
        });

        const weIds: string[] = [];
        for (let i = 0; i < tmpl.exercises.length; i++) {
          const ex = tmpl.exercises[i];
          const exerciseId = exercises[ex.name];
          if (!exerciseId) {
            console.warn(`  ⚠ Exercise not found: ${ex.name}`);
            continue;
          }

          const weightProgression = ex.weight
            ? ex.weight + (weekNum - 1) * weeklyWeightIncrement
            : undefined;

          const we = await prisma.workoutExercise.upsert({
            where: { dayId_orderIndex: { dayId: day.id, orderIndex: i } },
            create: {
              dayId: day.id,
              exerciseId,
              orderIndex: i,
              trackingType: ex.trackingType ?? "REPS",
              sets: ex.sets,
              reps: ex.reps,
              repsMax: ex.repsMax ?? null,
              supersetWithPrevious: ex.supersetWithPrevious ?? false,
              weight: weightProgression,
            },
            // Converge older seeded rows onto ranges and supersets
            update: { repsMax: ex.repsMax ?? null, supersetWithPrevious: ex.supersetWithPrevious ?? false },
          });
          weIds.push(we.id);
        }

        weekDays.push({ dayId: day.id, exerciseIds: weIds });
      }

      weeks.push({ weekId: week.id, days: weekDays });
    }

    return weeks;
  }

  // Plan 1: 4-Week Strength Foundation (assigned to Mike, Alex, Jordan)
  const strengthPlan = await ensurePlan({
    name: "4-Week Strength Foundation",
    description:
      "Progressive strength program for intermediate lifters. Focus on compound movements with linear weight progression.",
    durationWeeks: 4,
  });

  const strengthDays: DayTemplate[] = [
    {
      name: "Upper Body Push",
      exercises: [
        { name: "Barbell Bench Press", sets: 4, reps: 8, weight: 135 },
        { name: "Overhead Press", sets: 3, reps: 8, weight: 95 },
        { name: "Incline Dumbbell Press", sets: 3, reps: 10, repsMax: 12, weight: 50 },
        { name: "Tricep Pushdown", sets: 3, reps: 12, repsMax: 15, supersetWithPrevious: true },
      ],
    },
    {
      name: "Lower Body",
      exercises: [
        { name: "Barbell Back Squat", sets: 4, reps: 6, weight: 185 },
        { name: "Romanian Deadlift", sets: 3, reps: 10, weight: 135 },
        { name: "Leg Press", sets: 3, reps: 12, weight: 270 },
        { name: "Calf Raise", sets: 4, reps: 15 },
      ],
    },
    {
      name: "Upper Body Pull",
      exercises: [
        { name: "Barbell Row", sets: 4, reps: 8, weight: 135 },
        { name: "Pull-Up", sets: 3, reps: 8 },
        { name: "Face Pull", sets: 3, reps: 15 },
        { name: "Barbell Curl", sets: 3, reps: 10, weight: 65 },
      ],
    },
    {
      name: "Lower Body Power",
      exercises: [
        { name: "Conventional Deadlift", sets: 3, reps: 5, weight: 225 },
        { name: "Bulgarian Split Squat", sets: 3, reps: 10 },
        { name: "Leg Curl", sets: 3, reps: 12 },
        { name: "Hip Thrust", sets: 3, reps: 10, weight: 135 },
      ],
    },
  ];

  await ensurePlanWeeks(strengthPlan.id, strengthDays, 4, 5);
  console.log(`✓ Plan: ${strengthPlan.name} (4 weeks)`);

  // Plan 2: HIIT & Conditioning (assigned to Emma)
  const hiitPlan = await ensurePlan({
    name: "HIIT & Conditioning",
    description:
      "High-intensity interval training program for fat loss and cardiovascular fitness.",
    durationWeeks: 8,
  });

  // Create 2 weeks for HIIT (enough for demo)
  const hiitDays: DayTemplate[] = [
    {
      name: "HIIT Circuit A",
      exercises: [
        { name: "Burpee", sets: 4, reps: 12 },
        { name: "Jump Squat", sets: 4, reps: 20 },
        { name: "Mountain Climber", sets: 4, reps: 20 },
        { name: "Push-Up", sets: 4, reps: 15 },
      ],
    },
    {
      name: "HIIT Circuit B",
      exercises: [
        { name: "Kettlebell Swing", sets: 4, reps: 15 },
        { name: "Box Jump", sets: 4, reps: 12 },
        { name: "Battle Rope", sets: 4, reps: 30, trackingType: "TIME" },
        { name: "Plank", sets: 3, reps: 60, trackingType: "TIME" },
      ],
    },
    {
      name: "Conditioning",
      exercises: [
        { name: "Rowing Machine", sets: 5, reps: 300, trackingType: "TIME" },
        { name: "Assault Bike", sets: 5, reps: 300, trackingType: "TIME" },
      ],
    },
    {
      name: "Full Body HIIT",
      exercises: [
        { name: "Thrusters", sets: 4, reps: 12 },
        { name: "Pull-Up", sets: 4, reps: 8 },
        { name: "Kettlebell Swing", sets: 4, reps: 15 },
      ],
    },
  ];

  await ensurePlanWeeks(hiitPlan.id, hiitDays, 2, 0);
  console.log(`✓ Plan: ${hiitPlan.name} (2 weeks seeded of 8)`);

  // ─────────────────────────────────────────────
  // 5. ASSIGN PLANS TO CLIENTS
  // ─────────────────────────────────────────────
  // Keeps the existing planStartDate when the client is already on the plan, so
  // completion timestamps from the first run stay coherent on re-runs.
  async function ensureActivePlan(clientProfileId: string, planId: string, startDaysAgo: number) {
    const profile = await prisma.clientProfile.findUnique({ where: { id: clientProfileId } });
    if (profile?.activePlanId === planId && profile.planStartDate) return;
    await prisma.clientProfile.update({
      where: { id: clientProfileId },
      data: { activePlanId: planId, planStartDate: daysAgo(startDaysAgo) },
    });
  }

  // Each client gets their own copy of the template, as assigning does.
  async function assignCopy(
    clientProfileId: string,
    template: Parameters<typeof ensureInstance>[0],
    days: DayTemplate[],
    numWeeks: number,
    weeklyWeightIncrement: number,
    startDaysAgo: number
  ) {
    const instance = await ensureInstance(template, clientProfileId);
    const weeks = await ensurePlanWeeks(instance.id, days, numWeeks, weeklyWeightIncrement);
    await ensureActivePlan(clientProfileId, instance.id, startDaysAgo);
    return { planId: instance.id, weeks };
  }

  // Mike: on week 4 (started 3 weeks ago)
  const mikePlan = await assignCopy(mike.profile.id, strengthPlan, strengthDays, 4, 5, 21);
  // Emma: on week 2 (started about a week ago)
  const emmaPlan = await assignCopy(emma.profile.id, hiitPlan, hiitDays, 2, 0, 10);
  // Alex: on week 3 (started 2 weeks ago)
  const alexPlan = await assignCopy(alex.profile.id, strengthPlan, strengthDays, 4, 5, 14);
  // Jordan: started 2 weeks ago but dropped off (at risk: no workout in 9 days)
  const jordanPlan = await assignCopy(jordan.profile.id, strengthPlan, strengthDays, 4, 5, 14);

  console.log(`✓ Plans assigned to all clients`);

  // ─────────────────────────────────────────────
  // 6. WORKOUT COMPLETIONS (with set data)
  // ─────────────────────────────────────────────

  // Completion timing: workout days fall on Mon/Tue/Thu/Sat-style offsets within
  // each week (strength) or Mon/Tue/Thu/Fri (HIIT), preserved from when days
  // were weekday-indexed, so the demo timeline reads naturally.
  const STRENGTH_OFFSETS = [1, 2, 4, 6];
  const HIIT_OFFSETS = [1, 2, 4, 5];

  // Helper to ensure a completion with sets (keyed on clientId+planId+dayId)
  async function ensureCompletion(
    clientId: string,
    planId: string,
    day: { dayId: string; exerciseIds: string[] },
    opts: {
      completedDaysAgo: number;
      durationMin: number;
      effort: "EASY" | "MEDIUM" | "HARD";
      setsPerExercise?: number;
    }
  ) {
    const completedAt = daysAgo(opts.completedDaysAgo);
    const startedAt = new Date(completedAt.getTime() - opts.durationMin * 60 * 1000);

    const wc = await prisma.workoutCompletion.upsert({
      where: { clientId_planId_dayId: { clientId, planId, dayId: day.dayId } },
      create: {
        clientId,
        planId,
        dayId: day.dayId,
        status: "COMPLETED",
        startedAt,
        completedAt,
        completionPct: 100,
        exercisesDone: day.exerciseIds.length,
        exercisesTotal: day.exerciseIds.length,
        durationSec: opts.durationMin * 60,
        effortRating: opts.effort,
      },
      update: {},
    });

    // Create set completions for each exercise
    for (const weId of day.exerciseIds) {
      const setsCount = opts.setsPerExercise ?? 3;
      for (let s = 1; s <= setsCount; s++) {
        await prisma.setCompletion.upsert({
          where: {
            workoutCompletionId_workoutExerciseId_setNumber: {
              workoutCompletionId: wc.id,
              workoutExerciseId: weId,
              setNumber: s,
            },
          },
          create: {
            workoutCompletionId: wc.id,
            workoutExerciseId: weId,
            setNumber: s,
            completed: true,
            completedAt: wc.completedAt ?? completedAt,
          },
          update: {},
        });
      }
    }
    return wc;
  }

  // Mike's completions: Weeks 1-3 done, Week 4 Day 1 done yesterday
  const mikeId = mike.profile.id;
  const [sw1, sw2, sw3, sw4] = mikePlan.weeks;

  // Week 1: all 4 workout days
  for (let i = 0; i < sw1.days.length; i++) {
    await ensureCompletion(mikeId, mikePlan.planId, sw1.days[i], {
      completedDaysAgo: 21 - STRENGTH_OFFSETS[i] + 1,
      durationMin: 40 + Math.floor(Math.random() * 15),
      effort: "MEDIUM",
      setsPerExercise: 4,
    });
  }

  // Week 2: all 4 workout days
  for (let i = 0; i < sw2.days.length; i++) {
    await ensureCompletion(mikeId, mikePlan.planId, sw2.days[i], {
      completedDaysAgo: 14 - STRENGTH_OFFSETS[i] + 1,
      durationMin: 42 + Math.floor(Math.random() * 10),
      effort: "MEDIUM",
      setsPerExercise: 4,
    });
  }

  // Week 3: all 4 workout days
  for (let i = 0; i < sw3.days.length; i++) {
    await ensureCompletion(mikeId, mikePlan.planId, sw3.days[i], {
      completedDaysAgo: 7 - STRENGTH_OFFSETS[i] + 1,
      durationMin: 45 + Math.floor(Math.random() * 10),
      effort: i === sw3.days.length - 1 ? "HARD" : "MEDIUM",
      setsPerExercise: 4,
    });
  }

  // Week 4: first workout day done yesterday
  await ensureCompletion(mikeId, mikePlan.planId, sw4.days[0], {
    completedDaysAgo: 1,
    durationMin: 42,
    effort: "MEDIUM",
    setsPerExercise: 4,
  });

  console.log(`✓ Mike: 13 workout completions (wk1-3 full + wk4 day 1)`);

  // Emma's completions: Week 1 full, Week 2 partial
  const emmaId = emma.profile.id;
  const [hw1, hw2] = emmaPlan.weeks;

  for (let i = 0; i < hw1.days.length; i++) {
    await ensureCompletion(emmaId, emmaPlan.planId, hw1.days[i], {
      completedDaysAgo: 10 - HIIT_OFFSETS[i],
      durationMin: 35 + Math.floor(Math.random() * 10),
      effort: i < 2 ? "EASY" : "MEDIUM",
      setsPerExercise: 4,
    });
  }

  // Week 2: days 1 and 2 done
  for (let i = 0; i < 2; i++) {
    await ensureCompletion(emmaId, emmaPlan.planId, hw2.days[i], {
      completedDaysAgo: 3 - HIIT_OFFSETS[i] + 1,
      durationMin: 38,
      effort: "MEDIUM",
      setsPerExercise: 4,
    });
  }

  console.log(`✓ Emma: 6 workout completions`);

  // Alex's completions: Week 1 full, Week 2 only 3 days (missed one)
  const alexId = alex.profile.id;
  const [aw1, aw2, aw3] = alexPlan.weeks;

  for (let i = 0; i < aw1.days.length; i++) {
    await ensureCompletion(alexId, alexPlan.planId, aw1.days[i], {
      completedDaysAgo: 14 - STRENGTH_OFFSETS[i] + 1,
      durationMin: 50 + Math.floor(Math.random() * 10),
      effort: "MEDIUM",
      setsPerExercise: 4,
    });
  }

  // Week 2: missed last workout day
  for (let i = 0; i < 3; i++) {
    await ensureCompletion(alexId, alexPlan.planId, aw2.days[i], {
      completedDaysAgo: 7 - STRENGTH_OFFSETS[i] + 1,
      durationMin: 48,
      effort: i === 2 ? "HARD" : "MEDIUM",
      setsPerExercise: 4,
    });
  }

  // Most recent: yesterday
  await ensureCompletion(alexId, alexPlan.planId, aw3.days[0], {
    completedDaysAgo: 1,
    durationMin: 55,
    effort: "MEDIUM",
    setsPerExercise: 4,
  });

  console.log(`✓ Alex: 8 workout completions`);

  // Jordan, only 2 completions, last one 9 days ago (at-risk, triggers >7 day threshold)
  const jordanId = jordan.profile.id;
  const [jw1] = jordanPlan.weeks;

  await ensureCompletion(jordanId, jordanPlan.planId, jw1.days[0], {
    completedDaysAgo: 12,
    durationMin: 35,
    effort: "HARD",
    setsPerExercise: 3,
  });

  await ensureCompletion(jordanId, jordanPlan.planId, jw1.days[1], {
    completedDaysAgo: 9,
    durationMin: 30,
    effort: "HARD",
    setsPerExercise: 3,
  });

  console.log(`✓ Jordan: 2 workout completions (last 9 days ago: at risk)`);

  // ─────────────────────────────────────────────
  // 7. CHECK-INS
  // ─────────────────────────────────────────────

  // Mike: 4 completed
  await ensureCheckIn(mikeId, {
    status: "COMPLETED",
    effortRating: "EASY",
    clientFeeling: "FRESH",
    painBlockers: "Felt great this week. The weights are manageable, maybe time to bump up?",
    clientRespondedAt: daysAgo(18),
    coachFeedback: "Great to hear! I've bumped your bench by 10 lbs starting next week. Keep the form tight.",
    planAdjustment: true,
    coachRespondedAt: daysAgo(17),
    completedAt: daysAgo(17),
    createdAt: daysAgo(19),
  });

  await ensureCheckIn(mikeId, {
    status: "COMPLETED",
    effortRating: "MEDIUM",
    clientFeeling: "NORMAL",
    painBlockers: "Good week overall. Hit a bench PR at 145 lbs! Squat felt solid too.",
    clientRespondedAt: daysAgo(11),
    coachFeedback: "That's a 10 lb PR on bench \u2014 awesome progress! Keep the squat form dialed in at this weight before we move up.",
    planAdjustment: false,
    coachRespondedAt: daysAgo(10),
    completedAt: daysAgo(10),
    createdAt: daysAgo(12),
  });

  await ensureCheckIn(mikeId, {
    status: "COMPLETED",
    effortRating: "HARD",
    clientFeeling: "TIRED",
    painBlockers: "Tough week. Felt tired going into deadlifts. Lower back was a bit tight after the session.",
    clientRespondedAt: daysAgo(4),
    coachFeedback: "Let's reduce deadlift volume to 3x3 next week and add cat-cow stretches to your warm-up. If the tightness persists, let me know and we'll adjust further.",
    planAdjustment: true,
    coachRespondedAt: daysAgo(3),
    completedAt: daysAgo(3),
    createdAt: daysAgo(5),
  });

  // Most recent check-in: fully completed
  await ensureCheckIn(mikeId, {
    status: "COMPLETED",
    effortRating: "MEDIUM",
    clientFeeling: "FRESH",
    painBlockers: "This week went great! Bench is at 155, another PR. The back stretches you recommended are helping a lot.",
    clientRespondedAt: daysAgo(2),
    coachFeedback: "155 on bench \u2014 incredible! You're making amazing progress. Let's keep the current weights one more week to lock in form before we push further.",
    planAdjustment: false,
    coachRespondedAt: daysAgo(1),
    completedAt: daysAgo(1),
    createdAt: daysAgo(3),
  });

  console.log(`✓ Mike: 4 check-ins (all completed)`);

  // Emma: 1 completed
  await ensureCheckIn(emmaId, {
    status: "COMPLETED",
    effortRating: "MEDIUM",
    clientFeeling: "FRESH",
    painBlockers: "Really enjoying the HIIT circuits! Could I add an extra session on Saturdays?",
    clientRespondedAt: daysAgo(5),
    coachFeedback: "I love the enthusiasm! Let's hold off on adding a 5th day for now \u2014 your body needs time to adapt. We'll reassess after week 4.",
    planAdjustment: false,
    coachRespondedAt: daysAgo(4),
    completedAt: daysAgo(4),
    createdAt: daysAgo(6),
  });

  console.log(`✓ Emma: 1 check-in (completed)`);

  // Alex: 2 completed
  await ensureCheckIn(alexId, {
    status: "COMPLETED",
    effortRating: "HARD",
    clientFeeling: "RUN_DOWN",
    painBlockers: "Struggled this week. Work has been stressful and I missed a session.",
    clientRespondedAt: daysAgo(8),
    coachFeedback: "No worries about the missed session \u2014 life happens. Focus on the sessions you do make and keep the quality high. Consider a 5-min walk before training to reset.",
    planAdjustment: false,
    coachRespondedAt: daysAgo(7),
    completedAt: daysAgo(7),
    createdAt: daysAgo(9),
  });

  await ensureCheckIn(alexId, {
    status: "COMPLETED",
    effortRating: "MEDIUM",
    clientFeeling: "NORMAL",
    painBlockers: "Much better this week. Got back on track with all sessions. The pre-workout walk tip is a game changer.",
    clientRespondedAt: daysAgo(2),
    coachFeedback: "That's great to hear! Consistency > perfection. Let's keep this momentum going.",
    planAdjustment: false,
    coachRespondedAt: daysAgo(1),
    completedAt: daysAgo(1),
    createdAt: daysAgo(3),
  });

  // Current check-in: client responded, awaiting coach review
  await ensureCheckIn(alexId, {
    status: "CLIENT_RESPONDED",
    effortRating: "MEDIUM",
    clientFeeling: "FRESH",
    painBlockers: "Feeling strong this week! The pre-workout walks are becoming a habit. Squats felt heavy but manageable.",
    clientRespondedAt: hoursAgo(4),
    createdAt: daysAgo(1),
  });

  console.log(`✓ Alex: 3 check-ins (2 completed, 1 awaiting coach review)`);

  // Jordan, 1 pending (no response yet, sent 5 days ago)
  await ensureCheckIn(jordanId, {
    status: "PENDING",
    createdAt: daysAgo(5),
  });

  console.log(`✓ Jordan: 1 check-in (pending: no response)`);

  // ─────────────────────────────────────────────
  // 8. MESSAGES
  // ─────────────────────────────────────────────

  // Mike <-> Coach: rich conversation
  const mikeMessages = [
    { from: "client", content: "Hey Sarah! Just wanted to let you know I set up a small home gym in my garage. Got a rack, barbell, and adjustable dumbbells.", daysAgo: 20 },
    { from: "coach", content: "That's awesome Mike! Having your own setup will make it so much easier to stay consistent. How's the space?", daysAgo: 20 },
    { from: "client", content: "It's perfect. Enough room for everything. Also picked up some bumper plates so I can deadlift without worrying about noise.", daysAgo: 19 },
    { from: "coach", content: "Love it! Quick tip \u2014 make sure you have enough clearance overhead for the press. Some garage ceilings are tight.", daysAgo: 19 },
    { from: "client", content: "Good call, I have about 8 feet. Should be fine for OHP. Quick question about squats \u2014 should I be going below parallel?", daysAgo: 17 },
    { from: "coach", content: "Great question! Yes, aim for just below parallel \u2014 hip crease below knee cap. If mobility is limiting you, we can add some ankle mobility drills to your warm-up.", daysAgo: 17 },
    { from: "client", content: "Got it. I've been watching my form on video and I think my knees cave in a bit at the bottom.", daysAgo: 15 },
    { from: "coach", content: "That's common and usually a cue issue. Try 'screwing your feet into the floor' \u2014 externally rotate as you descend. Also, try a slightly wider stance.", daysAgo: 15 },
    { from: "client", content: "Tried the wider stance today and it felt SO much better. Knees tracked over toes perfectly. Thanks!", daysAgo: 13 },
    { from: "coach", content: "Excellent! That's the kind of feedback I love. Keep filming your sets when you can \u2014 it's the best way to self-check.", daysAgo: 13 },
    { from: "client", content: "Had a rough session today. Missed my last rep on bench at 145. Felt like my right arm gave out first.", daysAgo: 10 },
    { from: "coach", content: "That happens. If one arm is lagging, try adding a set of single-arm dumbbell press at the end of push day. It'll even things out over time.", daysAgo: 10 },
    { from: "client", content: "Will do! Also, any tips on pre-workout nutrition? I've been training fasted in the morning and running out of steam.", daysAgo: 8 },
    { from: "coach", content: "Try a small meal 60-90 min before \u2014 something like oatmeal with banana, or toast with peanut butter. Even a protein shake 30 min before can make a big difference.", daysAgo: 8 },
    { from: "client", content: "Tried the oatmeal + banana before today's session. Night and day difference. Had way more energy through the whole workout.", daysAgo: 6 },
    { from: "coach", content: "Nutrition is the easiest performance hack! Glad it helped. How's the shoulder feeling with the overhead press?", daysAgo: 6 },
    { from: "client", content: "Actually, I noticed a slight pinch in my left shoulder at the top of OHP. Not painful, just uncomfortable.", daysAgo: 5 },
    { from: "coach", content: "Let's swap OHP for seated dumbbell press for the next 2 weeks. DBs let your shoulders find their natural groove. Also add band pull-aparts to warm up \u2014 2x15.", daysAgo: 5 },
    { from: "client", content: "Did DB press today \u2014 felt much better on the shoulders. Also hit a bench PR at 155! That's a 10 lb jump since we started!", daysAgo: 2 },
    { from: "coach", content: "155! That's incredible progress in 3 weeks. Your consistency is paying off big time. Let's keep the DB press for now and reassess the shoulder next week.", daysAgo: 2 },
    { from: "client", content: "Thanks Sarah! Honestly this is the most structured I've ever been with training. Having a coach makes a huge difference.", daysAgo: 1, unread: true },
  ];

  for (const msg of mikeMessages) {
    const senderId = msg.from === "client" ? mike.user.id : coachUser.id;
    const recipientId = msg.from === "client" ? coachUser.id : mike.user.id;
    const isUnread = "unread" in msg && msg.unread;
    await ensureMessage(senderId, recipientId, msg.content, {
      readAt: isUnread ? null : daysAgo(msg.daysAgo),
      createdAt: daysAgo(msg.daysAgo),
    });
  }

  console.log(`✓ Mike: ${mikeMessages.length} messages (1 unread)`);

  // Emma <-> Coach
  const emmaMessages = [
    { from: "client", content: "Hi Sarah! Just finished my first HIIT circuit \u2014 those burpees are no joke!", daysAgo: 9 },
    { from: "coach", content: "Ha! They never get easier, you just get faster at them. How did you feel overall? Any exercises that felt too intense?", daysAgo: 9 },
    { from: "client", content: "The mountain climbers were tough but manageable. I modified the jump squats to regular squats for the last set.", daysAgo: 8 },
    { from: "coach", content: "Smart move on the modification. That's exactly what you should do \u2014 maintain form over intensity. The jump squats will come!", daysAgo: 8 },
    { from: "client", content: "Quick question \u2014 is it normal for my heart rate to stay elevated for like 20 min after the workout?", daysAgo: 4 },
    { from: "coach", content: "Totally normal for HIIT! That's called EPOC (excess post-exercise oxygen consumption). Your body is burning extra calories while recovering. It's a sign the workout was effective.", daysAgo: 4 },
  ];

  for (const msg of emmaMessages) {
    const senderId = msg.from === "client" ? emma.user.id : coachUser.id;
    const recipientId = msg.from === "client" ? coachUser.id : emma.user.id;
    await ensureMessage(senderId, recipientId, msg.content, {
      readAt: daysAgo(msg.daysAgo),
      createdAt: daysAgo(msg.daysAgo),
    });
  }

  console.log(`✓ Emma: ${emmaMessages.length} messages`);

  // Alex <-> Coach
  const alexMessages = [
    { from: "client", content: "Hey Sarah, sorry I missed Thursday's session. Work has been crazy with the project deadline.", daysAgo: 8 },
    { from: "coach", content: "No worries at all, Alex! Missing a session here and there is totally fine. What matters is getting back on track. Can you make it up this weekend?", daysAgo: 8 },
    { from: "client", content: "Yeah, I'll do the pull day on Saturday. Thanks for being understanding!", daysAgo: 7 },
    { from: "coach", content: "Of course! Life happens. The best program is the one you can stick to. Let me know how Saturday goes.", daysAgo: 7 },
    { from: "client", content: "Saturday session was solid! Also started doing the pre-workout walks you suggested. Really helps clear my head before training.", daysAgo: 5 },
    { from: "coach", content: "The walks are a game changer for stress management. Even 5 minutes of fresh air can shift your mindset. Glad it's working!", daysAgo: 5 },
  ];

  for (const msg of alexMessages) {
    const senderId = msg.from === "client" ? alex.user.id : coachUser.id;
    const recipientId = msg.from === "client" ? coachUser.id : alex.user.id;
    await ensureMessage(senderId, recipientId, msg.content, {
      readAt: daysAgo(msg.daysAgo),
      createdAt: daysAgo(msg.daysAgo),
    });
  }

  console.log(`✓ Alex: ${alexMessages.length} messages`);

  // Jordan <-> Coach: concern messages (coach reaching out about inactivity)
  const jordanMessages = [
    { from: "coach", content: "Hey Jordan! I noticed you haven't logged a workout in a few days. Everything okay?", daysAgo: 6 },
    { from: "client", content: "Yeah, I've been dealing with some personal stuff. I'll try to get back in this week.", daysAgo: 5 },
    { from: "coach", content: "No pressure at all. Take the time you need. When you're ready, even a lighter session can help. I'm here if you want to talk or adjust the program.", daysAgo: 5 },
    { from: "coach", content: "Just checking in again \u2014 no rush, but wanted you to know I'm here whenever you're ready to jump back in. We can scale things back if that helps.", daysAgo: 2, unread: true },
  ];

  for (const msg of jordanMessages) {
    const senderId = msg.from === "client" ? jordan.user.id : coachUser.id;
    const recipientId = msg.from === "client" ? coachUser.id : jordan.user.id;
    await ensureMessage(senderId, recipientId, msg.content, {
      readAt: msg.from === "coach" ? null : daysAgo(msg.daysAgo),
      createdAt: daysAgo(msg.daysAgo),
    });
  }

  console.log(`✓ Jordan: ${jordanMessages.length} messages (1 unread)`);

  // ─────────────────────────────────────────────
  // 9. EXERCISE FLAGS
  // ─────────────────────────────────────────────

  // Mike flagged OHP during a workout (shoulder pinch)
  const mikeW3D1 = sw3.days[0];
  const mikeW3D1Completion = await prisma.workoutCompletion.findFirst({
    where: { clientId: mikeId, dayId: mikeW3D1.dayId },
  });

  if (mikeW3D1Completion && mikeW3D1.exerciseIds[1]) {
    await prisma.exerciseFlag.upsert({
      where: {
        workoutCompletionId_workoutExerciseId: {
          workoutCompletionId: mikeW3D1Completion.id,
          workoutExerciseId: mikeW3D1.exerciseIds[1], // OHP is index 1
        },
      },
      create: {
        workoutCompletionId: mikeW3D1Completion.id,
        workoutExerciseId: mikeW3D1.exerciseIds[1],
        note: "Slight pinch in left shoulder at top of movement",
      },
      update: {},
    });
    console.log(`✓ Mike: 1 exercise flag (OHP shoulder pinch)`);
  }

  // ─────────────────────────────────────────────
  // 10. THE REST OF THE SHIPPED PRODUCT
  // ─────────────────────────────────────────────

  // The sample client every new coach gets (ClientProfile.isSample), so the
  // seeded roster shows the "sample" treatment and its one-tap removal.
  await createSampleClient(coachProfileId, coachUser.id);
  console.log("✓ Sample client");

  // A pending client invite, so the Getting Started card and the invite
  // page have something to show. Fixed token: /signup?invite=demo-invite
  await prisma.clientInvite.upsert({
    where: { token: "demo-invite" },
    create: {
      coachId: coachProfileId,
      token: "demo-invite",
      email: "new.client@example.com",
      note: "Looking forward to working together. Your first week is ready when you are.",
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
    // Re-seeding keeps the link alive
    update: { status: "PENDING", expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
  });
  console.log("✓ Pending client invite (/signup?invite=demo-invite)");

  // Waitlist rows for the admin dashboard: one waiting with attribution and
  // answers, one waiting with nothing, one already invited.
  const waitlist = [
    { email: "waiting.coach@example.com", source: "reddit", medium: "post", campaign: "launch", clientCount: "6-15", currentTool: "spreadsheets" },
    { email: "curious@example.com", source: "direct" },
    { email: "invited.coach@example.com", source: "newsletter", clientCount: "16-30", currentTool: "trainerize", status: "INVITED" as const, invitedAt: daysAgo(1), inviteToken: "demo-beta-invite" },
  ];
  for (const entry of waitlist) {
    await prisma.waitlistEntry.upsert({ where: { email: entry.email }, create: entry, update: {} });
  }
  console.log(`✓ ${waitlist.length} waitlist entries (beta invite: /signup?beta=demo-beta-invite)`);

  // The coach's own client account, paired so the nav's account switch has
  // somewhere to go (User.linkedUserId, stored on both rows).
  await prisma.user.update({ where: { id: coachUser.id }, data: { linkedUserId: mike.user.id } });
  await prisma.user.update({ where: { id: mike.user.id }, data: { linkedUserId: coachUser.id } });
  console.log("✓ Coach and client@logbook.fit linked for the account switch");

  // ─────────────────────────────────────────────
  // DONE
  // ─────────────────────────────────────────────
  console.log("\n✅ Seed complete!");
  console.log("─────────────────────────────────────");
  console.log("  Coach:   coach@logbook.fit / demo1234  (Sarah Johnson)");
  console.log("  Client:  client@logbook.fit / demo1234  (Mike Chen)");
  console.log("  Client:  emma@demo.logbook.fit / demo1234  (Emma Wilson)");
  console.log("  Client:  alex@demo.logbook.fit / demo1234  (Alex Rodriguez)");
  console.log("  Client:  jordan@demo.logbook.fit / demo1234  (Jordan Lee)");
  console.log("─────────────────────────────────────\n");
}

seed()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
