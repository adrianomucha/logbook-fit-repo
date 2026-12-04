import { PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";
import { findPersonalBests, type PersonalBest } from "@logbook/shared/personal-bests";
import { MAX_SESSION_SEC, finishedSessionSec, plausibleSessionSec } from "@logbook/shared/session-duration";
import { NOTHING_LOGGED_COPY } from "@logbook/shared/workout-execution";

const NOTHING_LOGGED_MESSAGE = NOTHING_LOGGED_COPY.error;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Caller =
  | { role: "client"; clientProfileId: string }
  | { role: "coach"; coachProfileId: string; targetClientId: string };

export class WorkoutNotFoundError extends Error {
  constructor(id: string) {
    super(`Workout completion not found: ${id}`);
    this.name = "WorkoutNotFoundError";
  }
}

export class InvalidStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidStateError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

type SetInput = {
  workoutExerciseId: string;
  setNumber: number;
  completed: boolean;
  actualWeight?: number;
  actualReps?: number;
};

type ProgressResult = {
  recentCompletions: {
    id: string;
    completedAt: Date | null;
    completionPct: number | null;
    exercisesDone: number | null;
    exercisesTotal: number | null;
    durationSec: number | null;
    effortRating: string | null;
    day: { name: string | null; orderIndex: number } | null;
  }[];
  allCompletions: {
    id: string;
    clientId: string;
    planId: string;
    weekId: string;
    dayId: string;
    status: string;
    startedAt?: string;
    completedAt?: string;
    completionPct: number;
    exercisesDone: number;
    exercisesTotal: number;
    durationSec?: number;
    effortRating?: string;
    dayName?: string;
    setsDone: number;
    /** Finished by the idle sweep, not by the client */
    autoFinished: boolean;
  }[];
  stats: {
    totalWorkouts: number;
    avgCompletionPct: number;
    currentStreak: number;
    workoutsLast7Days: number;
    totalDurationSec: number;
  };
  /** Every personal best in the look-back window, newest first */
  personalBests: PersonalBest[];
};

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

class WorkoutServiceImpl {
  constructor(private readonly db: PrismaClient) {}

  // ---- Helpers (private) --------------------------------------------------

  private getClientId(caller: Caller): string {
    return caller.role === "client"
      ? caller.clientProfileId
      : caller.targetClientId;
  }

  private async verifyOwnership(
    clientId: string,
    completionId: string,
    include?: Record<string, unknown>,
  ) {
    const completion = await this.db.workoutCompletion.findFirst({
      where: { id: completionId, clientId },
      ...(include ? { include } : {}),
    });
    if (!completion) throw new WorkoutNotFoundError(completionId);
    return completion;
  }

  private buildSetCompletionData(
    completionId: string,
    exercises: { id: string; sets: number }[],
  ) {
    return exercises.flatMap((we) =>
      Array.from({ length: we.sets }, (_, i) => ({
        workoutCompletionId: completionId,
        workoutExerciseId: we.id,
        setNumber: i + 1,
        completed: false,
      })),
    );
  }

  // ---- Lifecycle methods --------------------------------------------------

  async start(caller: Caller, params: { dayId: string }) {
    const clientId = this.getClientId(caller);

    const client = await this.db.clientProfile.findUnique({
      where: { id: clientId },
      select: { activePlanId: true },
    });
    if (!client?.activePlanId) {
      throw new ValidationError("No active plan assigned");
    }

    const day = await this.db.day.findUnique({
      where: { id: params.dayId },
      include: {
        week: { select: { planId: true } },
        exercises: { orderBy: { orderIndex: "asc" } },
      },
    });
    if (!day || day.week.planId !== client.activePlanId) {
      throw new ValidationError("Day not found");
    }
    // A day the coach hasn't filled in yet is nothing to train
    if (day.exercises.length === 0) {
      throw new ValidationError("This workout has no exercises yet");
    }

    // Idempotent: return existing if already started
    const existing = await this.db.workoutCompletion.findFirst({
      where: { clientId, planId: client.activePlanId, dayId: params.dayId },
    });
    if (existing) {
      return { completion: existing, created: false };
    }

    try {
      const completion = await this.db.$transaction(async (tx) => {
        const wc = await tx.workoutCompletion.create({
          data: {
            clientId,
            planId: client.activePlanId!,
            dayId: params.dayId,
            status: "IN_PROGRESS",
            startedAt: new Date(),
            exercisesTotal: day.exercises.length,
            exercisesDone: 0,
            completionPct: 0,
          },
        });

        const setData = this.buildSetCompletionData(wc.id, day.exercises);
        if (setData.length > 0) {
          await tx.setCompletion.createMany({ data: setData });
        }

        return wc;
      });

      return { completion, created: true };
    } catch (e) {
      // Two concurrent starts (e.g. two tabs) race the find-then-create;
      // the loser hits the [clientId, planId, dayId] unique constraint.
      // Resolve it like the idempotent path instead of surfacing a 500.
      if (
        e instanceof Error &&
        "code" in e &&
        (e as { code?: string }).code === "P2002"
      ) {
        const winner = await this.db.workoutCompletion.findFirst({
          where: { clientId, planId: client.activePlanId, dayId: params.dayId },
        });
        if (winner) return { completion: winner, created: false };
      }
      throw e;
    }
  }

  async restart(caller: Caller, params: { completionId: string }) {
    const clientId = this.getClientId(caller);
    const completion = await this.verifyOwnership(
      clientId,
      params.completionId,
      {
        day: {
          include: { exercises: { orderBy: { orderIndex: "asc" } } },
        },
      },
    ) as Awaited<ReturnType<typeof this.verifyOwnership>> & {
      day: { exercises: { id: string; sets: number }[] };
    };

    if (
      completion.status !== "IN_PROGRESS" &&
      completion.status !== "COMPLETED"
    ) {
      throw new InvalidStateError("Workout cannot be restarted");
    }

    const updated = await this.db.$transaction(async (tx) => {
      await tx.setCompletion.deleteMany({
        where: { workoutCompletionId: params.completionId },
      });
      await tx.exerciseFlag.deleteMany({
        where: { workoutCompletionId: params.completionId },
      });

      const wc = await tx.workoutCompletion.update({
        where: { id: params.completionId },
        data: {
          status: "IN_PROGRESS",
          startedAt: new Date(),
          completedAt: null,
          completionPct: 0,
          exercisesDone: 0,
          exercisesTotal: completion.day.exercises.length,
          durationSec: null,
          effortRating: null,
          // A fresh session gets its own nudge, and is the client's again
          idleReminderSentAt: null,
          autoFinishedAt: null,
        },
      });

      const setData = this.buildSetCompletionData(
        params.completionId,
        completion.day.exercises,
      );
      if (setData.length > 0) {
        await tx.setCompletion.createMany({ data: setData });
      }

      return wc;
    });

    return updated;
  }

  /**
   * Throw away a session that's still open: the day goes back to not
   * started, as if Start was never tapped. For a Start tapped by mistake,
   * or a session the client won't finish: without this the clock runs on
   * and Today offers "Resume" with no way out. Sets and flags go with it
   * (cascade); a message that referenced it keeps its text. A finished
   * workout is history and is restarted instead, never discarded.
   */
  async discard(caller: Caller, params: { completionId: string }) {
    const clientId = this.getClientId(caller);
    const completion = await this.verifyOwnership(clientId, params.completionId);

    if (completion.status !== "IN_PROGRESS") {
      throw new InvalidStateError("Only a workout in progress can be reset");
    }

    // Guarded on the status too, so a finish landing first is never undone
    const { count } = await this.db.workoutCompletion.deleteMany({
      where: { id: params.completionId, clientId, status: "IN_PROGRESS" },
    });
    if (count === 0) {
      throw new InvalidStateError("Only a workout in progress can be reset");
    }
    return { id: params.completionId, discarded: true as const };
  }

  async finish(
    caller: Caller,
    params: { completionId: string; effortRating?: string },
  ) {
    const clientId = this.getClientId(caller);
    const completion = await this.verifyOwnership(
      clientId,
      params.completionId,
      {
        day: {
          include: { exercises: { select: { id: true, sets: true } } },
        },
      },
    ) as Awaited<ReturnType<typeof this.verifyOwnership>> & {
      day: { exercises: { id: string; sets: number }[] };
    };

    // Allow updating effort rating on already-completed workouts
    if (completion.status === "COMPLETED") {
      if (params.effortRating) {
        return this.db.workoutCompletion.update({
          where: { id: params.completionId },
          data: { effortRating: params.effortRating as never },
        });
      }
      throw new InvalidStateError("Workout already completed");
    }

    const stats = await this.finishStats(
      params.completionId,
      completion.day.exercises,
      completion.startedAt,
      new Date(),
    );
    // Finishing with nothing logged isn't a workout: it would count as
    // trained for the client's week and tell the coach they showed up
    if (!stats) {
      throw new InvalidStateError(NOTHING_LOGGED_MESSAGE);
    }

    return this.db.workoutCompletion.update({
      where: { id: params.completionId },
      data: {
        status: "COMPLETED",
        completedAt: stats.finishedAt,
        completionPct: stats.completionPct,
        exercisesDone: stats.exercisesDone,
        exercisesTotal: stats.exercisesTotal,
        durationSec: stats.durationSec,
        ...(params.effortRating
          ? { effortRating: params.effortRating as never }
          : {}),
      },
    });
  }

  /**
   * Close a session the client left open, on their behalf (the idle sweep in
   * lib/idle-workouts.ts). Same stats as tapping Finish, except the session
   * ends at the last logged set rather than now: the sweep runs hours later,
   * and a workout done Monday evening must not land on Tuesday, or in the
   * next week, for adherence.
   *
   * Returns false, changing nothing, when there's nothing to close: the
   * session is no longer open (the client finished or restarted it while the
   * sweep ran) or nothing was logged. An empty session stays open on purpose:
   * finishing it would count a workout that never happened, and an abandoned
   * start is a signal the coach's review already surfaces.
   */
  async autoFinish(completionId: string, now: Date = new Date()): Promise<boolean> {
    const completion = await this.db.workoutCompletion.findUnique({
      where: { id: completionId },
      include: {
        day: { include: { exercises: { select: { id: true, sets: true } } } },
      },
    });
    if (!completion || completion.status !== "IN_PROGRESS") return false;

    const stats = await this.finishStats(
      completionId,
      completion.day.exercises,
      completion.startedAt,
      null,
    );
    if (!stats) return false;

    // Conditional on still being open, so a Finish tap racing the sweep wins
    // and keeps the client's own effort rating and finish time
    const { count } = await this.db.workoutCompletion.updateMany({
      where: { id: completionId, status: "IN_PROGRESS" },
      data: {
        status: "COMPLETED",
        completedAt: stats.finishedAt ?? now,
        completionPct: stats.completionPct,
        exercisesDone: stats.exercisesDone,
        exercisesTotal: stats.exercisesTotal,
        durationSec: stats.durationSec,
        autoFinishedAt: now,
      },
    });
    return count > 0;
  }

  /**
   * The numbers a finished session stores, or null when nothing was logged.
   * `finishedAt` null means "at the last logged set" (auto-finish); the
   * returned `finishedAt` is then that set's time.
   */
  private async finishStats(
    completionId: string,
    exercises: { id: string; sets: number }[],
    startedAt: Date | null,
    finishedAt: Date | null,
  ) {
    const totalSets = exercises.reduce((sum, ex) => sum + ex.sets, 0);
    const completedGroups = await this.db.setCompletion.groupBy({
      by: ["workoutExerciseId"],
      where: { workoutCompletionId: completionId, completed: true },
      _count: { _all: true },
    });
    const completedByExercise = new Map(
      completedGroups.map((g) => [g.workoutExerciseId, g._count._all]),
    );

    // Both counts are derived from the day's current exercises, clamped per
    // exercise: orphaned rows (a coach lowering set counts mid-workout leaves
    // completed rows beyond the new count) must not push stats past 100%.
    //
    // An exercise counts as done only when ALL its sets are completed:
    // the same definition the execution UI uses, so what the client saw
    // ("2 of 5 exercises") is what gets stored and shown to the coach.
    const completedSets = exercises.reduce(
      (sum, ex) =>
        sum + Math.min(completedByExercise.get(ex.id) ?? 0, ex.sets),
      0,
    );
    const exercisesDone = exercises.filter(
      (ex) => ex.sets > 0 && (completedByExercise.get(ex.id) ?? 0) >= ex.sets,
    ).length;

    if (completedSets === 0) return null;

    const completionPct =
      totalSets > 0 ? Math.round((completedSets / totalSets) * 100) : 0;
    // Start → Finish, unless the session was left open for days; then the
    // span of the logged sets is the honest answer
    const setSpan = await this.db.setCompletion.aggregate({
      where: { workoutCompletionId: completionId, completed: true },
      _min: { completedAt: true },
      _max: { completedAt: true },
    });
    const endedAt = finishedAt ?? setSpan._max.completedAt;
    const durationSec = endedAt
      ? finishedSessionSec(startedAt, endedAt, {
          first: setSpan._min.completedAt,
          last: setSpan._max.completedAt,
        })
      : null;

    return {
      finishedAt: endedAt,
      completionPct,
      exercisesDone,
      exercisesTotal: exercises.length,
      durationSec,
    };
  }

  async updateSets(
    caller: Caller,
    params: { completionId: string; sets: SetInput[] },
  ) {
    const clientId = this.getClientId(caller);
    const completion = await this.verifyOwnership(
      clientId,
      params.completionId,
    );

    // A completed workout's stats are frozen: accepting late writes (e.g. a
    // stray debounced save racing the finish) would contradict them
    if (completion.status === "COMPLETED") {
      throw new InvalidStateError("Workout already completed");
    }

    // Validate all workoutExerciseIds belong to the completion's day
    const uniqueWeIds = [...new Set(params.sets.map((s) => s.workoutExerciseId))];
    const validExercises = await this.db.workoutExercise.findMany({
      where: { id: { in: uniqueWeIds }, dayId: completion.dayId },
      select: { id: true },
    });
    const validIds = new Set(validExercises.map((e) => e.id));
    const invalidIds = uniqueWeIds.filter((id) => !validIds.has(id));
    if (invalidIds.length > 0) {
      throw new ValidationError(
        "workoutExerciseId(s) do not belong to this workout day",
      );
    }

    // A set keeps the time it was first ticked: editing its weight or reps
    // afterwards resends completed: true, and must not move that time
    // (a session left open falls back to the span of these times)
    const existing = await this.db.setCompletion.findMany({
      where: {
        workoutCompletionId: params.completionId,
        workoutExerciseId: { in: uniqueWeIds },
      },
      select: { workoutExerciseId: true, setNumber: true, completedAt: true },
    });
    const tickedAt = new Map(
      existing.map((e) => [`${e.workoutExerciseId}:${e.setNumber}`, e.completedAt])
    );
    const now = new Date();
    const completedAtFor = (s: SetInput) =>
      s.completed ? (tickedAt.get(`${s.workoutExerciseId}:${s.setNumber}`) ?? now) : null;

    await this.db.$transaction(
      params.sets.map((s) =>
        this.db.setCompletion.upsert({
          where: {
            workoutCompletionId_workoutExerciseId_setNumber: {
              workoutCompletionId: params.completionId,
              workoutExerciseId: s.workoutExerciseId,
              setNumber: s.setNumber,
            },
          },
          create: {
            workoutCompletionId: params.completionId,
            workoutExerciseId: s.workoutExerciseId,
            setNumber: s.setNumber,
            completed: s.completed,
            actualWeight: s.actualWeight,
            actualReps: s.actualReps,
            completedAt: completedAtFor(s),
          },
          update: {
            completed: s.completed,
            actualWeight: s.actualWeight,
            actualReps: s.actualReps,
            completedAt: completedAtFor(s),
          },
        }),
      ),
    );
  }

  async flagExercise(
    caller: Caller,
    params: {
      completionId: string;
      workoutExerciseId: string;
      note?: string;
    },
  ) {
    const clientId = this.getClientId(caller);
    const completion = await this.verifyOwnership(
      clientId,
      params.completionId,
    );

    if (completion.status === "COMPLETED") {
      throw new InvalidStateError("Workout already completed");
    }

    // Validate exercise belongs to the day
    const exerciseBelongsToDay = await this.db.workoutExercise.findFirst({
      where: { id: params.workoutExerciseId, dayId: completion.dayId },
      select: { id: true },
    });
    if (!exerciseBelongsToDay) {
      throw new ValidationError(
        "workoutExerciseId does not belong to this workout day",
      );
    }

    // Upsert: update if exists, create if not
    return this.db.exerciseFlag.upsert({
      where: {
        workoutCompletionId_workoutExerciseId: {
          workoutCompletionId: params.completionId,
          workoutExerciseId: params.workoutExerciseId,
        },
      },
      update: { note: params.note ?? null },
      create: {
        workoutCompletionId: params.completionId,
        workoutExerciseId: params.workoutExerciseId,
        note: params.note ?? null,
      },
    });
  }

  async unflagExercise(
    caller: Caller,
    params: { completionId: string; workoutExerciseId: string },
  ) {
    const clientId = this.getClientId(caller);
    const completion = await this.verifyOwnership(
      clientId,
      params.completionId,
    );

    if (completion.status === "COMPLETED") {
      throw new InvalidStateError("Workout already completed");
    }

    // deleteMany so removing an already-absent flag is a no-op, not an error
    await this.db.exerciseFlag.deleteMany({
      where: {
        workoutCompletionId: params.completionId,
        workoutExerciseId: params.workoutExerciseId,
      },
    });
  }

  async getProgress(caller: Caller): Promise<ProgressResult> {
    const clientId = this.getClientId(caller);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    // History/streak look-back window. The streak loop only scans 365 days, and
    // the progress UI only renders the active plan's history, so we bound the row
    // transfer to one year instead of pulling the client's full lifetime on every
    // load. All-time totals below still come from the database.
    const oneYearAgo = new Date();
    oneYearAgo.setDate(oneYearAgo.getDate() - 365);

    // All-time totals computed in the database (index: [clientId, status]) so we
    // never load every completion row into memory just to count and average them.
    const agg = await this.db.workoutCompletion.aggregate({
      where: { clientId, status: "COMPLETED" },
      _count: { _all: true },
      _avg: { completionPct: true },
    });
    // All-time, like totalWorkouts beside it on the Progress tab: the
    // one-year window below would undercount a long-time client. Sessions
    // left open for days (a stored "139h") are left out rather than let
    // one of them outweigh a month of training.
    const timed = await this.db.workoutCompletion.aggregate({
      where: {
        clientId,
        status: "COMPLETED",
        durationSec: { gt: 0, lte: MAX_SESSION_SEC },
      },
      _sum: { durationSec: true },
    });
    const totalWorkouts = agg._count._all;
    const avgCompletionPct = agg._avg.completionPct ?? 0;
    const totalDurationSec = timed._sum.durationSec ?? 0;

    // One bounded read (index: [clientId, completedAt]) feeds the history list,
    // the last-7-days slice, and the streak: no second full-table scan.
    const windowRaw = await this.db.workoutCompletion.findMany({
      where: {
        clientId,
        status: "COMPLETED",
        completedAt: { gte: oneYearAgo },
      },
      orderBy: { completedAt: "desc" },
      select: {
        id: true,
        planId: true,
        dayId: true,
        status: true,
        completedAt: true,
        startedAt: true,
        completionPct: true,
        exercisesDone: true,
        exercisesTotal: true,
        durationSec: true,
        effortRating: true,
        autoFinishedAt: true,
        day: { select: { name: true, orderIndex: true, weekId: true } },
      },
    });

    const streak = this.calculateStreak(
      windowRaw
        .map((c) => c.completedAt)
        .filter((d): d is Date => d !== null),
    );

    const recentCompletions = windowRaw
      .filter((c) => c.completedAt !== null && c.completedAt >= sevenDaysAgo)
      .map((c) => ({
        id: c.id,
        completedAt: c.completedAt,
        completionPct: c.completionPct,
        exercisesDone: c.exercisesDone,
        exercisesTotal: c.exercisesTotal,
        durationSec: plausibleSessionSec(c.durationSec) ?? null,
        effortRating: c.effortRating,
        day: c.day ? { name: c.day.name, orderIndex: c.day.orderIndex } : null,
      }));

    // Personal bests: every completed set the client has ever logged, with
    // what was actually lifted (the client's override, else the prescription).
    // Deliberately not bounded to the one-year window: a best has to beat
    // everything before it, and a record older than a year still counts:
    // otherwise 80 → 85 after an old 100 would read as a new best. Only the
    // bests themselves are trimmed to the window below. Rows are four small
    // columns (~4k a year for a 5×/week client).
    const setRows = await this.db.setCompletion.findMany({
      where: {
        completed: true,
        workoutCompletion: { clientId, status: "COMPLETED" },
      },
      select: {
        actualWeight: true,
        actualReps: true,
        workoutCompletionId: true,
        workoutCompletion: { select: { planId: true, completedAt: true } },
        workoutExercise: {
          select: {
            weight: true,
            reps: true,
            trackingType: true,
            exercise: { select: { id: true, name: true } },
          },
        },
      },
    });
    const personalBests = findPersonalBests(
      setRows.flatMap((r) =>
        r.workoutCompletion.completedAt
          ? [
              {
                exerciseId: r.workoutExercise.exercise.id,
                exerciseName: r.workoutExercise.exercise.name,
                trackingType: r.workoutExercise.trackingType,
                weight: r.actualWeight ?? r.workoutExercise.weight,
                reps: r.actualReps ?? r.workoutExercise.reps,
                completionId: r.workoutCompletionId,
                planId: r.workoutCompletion.planId,
                completedAt: r.workoutCompletion.completedAt.toISOString(),
              },
            ]
          : [],
      ),
    ).filter((b) => new Date(b.completedAt) >= oneYearAgo);

    // Sets actually logged per session, from the same rows: the history
    // shows the real count instead of guessing three per exercise
    const setsBySession = new Map<string, number>();
    for (const r of setRows) {
      setsBySession.set(r.workoutCompletionId, (setsBySession.get(r.workoutCompletionId) ?? 0) + 1);
    }

    const allCompletions = windowRaw.map((c) => ({
      id: c.id,
      clientId,
      planId: c.planId,
      weekId: c.day?.weekId ?? "",
      dayId: c.dayId,
      status: c.status,
      startedAt: c.startedAt?.toISOString() ?? undefined,
      completedAt: c.completedAt?.toISOString() ?? undefined,
      completionPct: c.completionPct ?? 0,
      exercisesDone: c.exercisesDone ?? 0,
      exercisesTotal: c.exercisesTotal ?? 0,
      durationSec: plausibleSessionSec(c.durationSec),
      effortRating: c.effortRating ?? undefined,
      // History spans plans; only the active plan's tree reaches the client.
      // Unnamed days read "Day N", as the plan adapter names them.
      dayName: c.day ? (c.day.name ?? `Day ${c.day.orderIndex}`) : undefined,
      setsDone: setsBySession.get(c.id) ?? 0,
      autoFinished: c.autoFinishedAt !== null,
    }));

    return {
      recentCompletions,
      allCompletions,
      personalBests,
      stats: {
        totalWorkouts,
        avgCompletionPct: Math.round(avgCompletionPct * 100) / 100,
        currentStreak: streak,
        workoutsLast7Days: recentCompletions.length,
        totalDurationSec,
      },
    };
  }

  // ---- Pure helpers (could be tested directly) ----------------------------

  calculateStreak(completedDates: Date[]): number {
    if (completedDates.length === 0) return 0;

    const dateSet = new Set<string>();
    for (const d of completedDates) {
      const normalized = new Date(d);
      normalized.setHours(0, 0, 0, 0);
      dateSet.add(normalized.toISOString());
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let streak = 0;
    for (let i = 0; i < 365; i++) {
      const checkDate = new Date(today);
      checkDate.setDate(checkDate.getDate() - i);
      checkDate.setHours(0, 0, 0, 0);

      if (dateSet.has(checkDate.toISOString())) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }

    return streak;
  }
}

// ---------------------------------------------------------------------------
// Singleton export
// ---------------------------------------------------------------------------

export const workoutService = new WorkoutServiceImpl(prisma);
