import prisma from "@/lib/prisma";
import { SAMPLE_PLAN_NAME } from "@/lib/sample-client";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * How far ahead the admin's setup-calls view looks, and how far back it
 * keeps a past call that hasn't been marked completed or no-show yet
 */
export const CALL_PREP_DAYS = 14;

/**
 * Where a coach is before their setup call, which decides what the call is
 * for: "no-account" (they haven't used the invite: start from signing up),
 * "no-plan" (signed up, nothing built or imported: start from the import),
 * "has-plan" (a plan is in: fix what didn't come across).
 */
export type PrepStage = "no-account" | "no-plan" | "has-plan";

export interface CallPrepAccount {
  name: string;
  signedUpAt: Date;
  hasPhoto: boolean;
  hasBio: boolean;
  /** Plan templates, without the sample client's plan */
  planCount: number;
  /** The first few plan names, oldest first */
  planNames: string[];
  /** Active real clients (the sample client is left out) */
  activeClients: number;
  /** Invites that can still be accepted */
  pendingInvites: number;
  triedSampleClient: boolean;
}

export interface CallPrep {
  entryId: string;
  email: string;
  startsAt: Date;
  clientCount: string | null;
  currentTool: string | null;
  source: string | null;
  account: CallPrepAccount | null;
  stage: PrepStage;
  /** The call's time has passed and it isn't marked completed or no-show */
  needsOutcome: boolean;
}

export function prepStage(account: CallPrepAccount | null): PrepStage {
  if (!account) return "no-account";
  return account.planCount > 0 ? "has-plan" : "no-plan";
}

/**
 * Every booked setup call from CALL_PREP_DAYS ago to CALL_PREP_DAYS ahead,
 * oldest first, so past calls still waiting for an outcome come before the
 * upcoming ones. With what the coach has done so far: whether they signed
 * up, their plans, clients and invites. For the admin's one-glance view
 * before each call, and for marking how it went after.
 *
 * The coach's account is found by the waitlist entry's email, the same link
 * the dashboard's setup-call prompt uses.
 */
export async function upcomingCallPrep(now = new Date()): Promise<CallPrep[]> {
  const entries = await prisma.waitlistEntry.findMany({
    where: {
      callStatus: "BOOKED",
      callStartsAt: {
        gte: new Date(now.getTime() - CALL_PREP_DAYS * DAY_MS),
        lte: new Date(now.getTime() + CALL_PREP_DAYS * DAY_MS),
      },
    },
    orderBy: { callStartsAt: "asc" },
    select: {
      id: true,
      email: true,
      callStartsAt: true,
      clientCount: true,
      currentTool: true,
      source: true,
    },
  });
  if (entries.length === 0) return [];

  const users = await prisma.user.findMany({
    where: {
      email: { in: entries.map((e) => e.email) },
      role: "COACH",
      deletedAt: null,
    },
    select: {
      email: true,
      name: true,
      createdAt: true,
      avatarUrl: true,
      coachProfile: {
        select: {
          bio: true,
          plans: {
            where: {
              sourceTemplateId: null,
              deletedAt: null,
              name: { not: SAMPLE_PLAN_NAME },
            },
            orderBy: { createdAt: "asc" },
            select: { name: true },
          },
          clients: {
            where: { status: "ACTIVE" },
            select: { client: { select: { isSample: true } } },
          },
          invites: {
            where: { status: "PENDING", expiresAt: { gt: now } },
            select: { id: true },
          },
        },
      },
    },
  });
  const byEmail = new Map(users.map((u) => [u.email, u]));

  return entries.flatMap((entry) => {
    if (!entry.callStartsAt) return [];
    const user = byEmail.get(entry.email);
    const profile = user?.coachProfile;
    const account: CallPrepAccount | null =
      user && profile
        ? {
            name: user.name,
            signedUpAt: user.createdAt,
            hasPhoto: Boolean(user.avatarUrl),
            hasBio: Boolean(profile.bio?.trim()),
            planCount: profile.plans.length,
            planNames: profile.plans.slice(0, 3).map((p) => p.name),
            activeClients: profile.clients.filter((c) => !c.client.isSample).length,
            pendingInvites: profile.invites.length,
            triedSampleClient: profile.clients.some((c) => c.client.isSample),
          }
        : null;
    return [
      {
        entryId: entry.id,
        email: entry.email,
        startsAt: entry.callStartsAt,
        clientCount: entry.clientCount,
        currentTool: entry.currentTool,
        source: entry.source,
        account,
        stage: prepStage(account),
        needsOutcome: entry.callStartsAt <= now,
      },
    ];
  });
}

/**
 * "Today", "Tomorrow", "In 3 days", "Yesterday", "3 days ago" for a call,
 * by calendar day in the
 * admin's time zone (so a call at 1am tomorrow says "Tomorrow", not
 * "Today").
 */
export function callDayLabel(startsAt: Date, now: Date, timeZone: string): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const diff = Math.round(
    (Date.parse(day(startsAt)) - Date.parse(day(now))) / DAY_MS
  );
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return diff > 1 ? `In ${diff} days` : `${-diff} days ago`;
}

/** How past setup calls went, for the rate at the top of the view. */
export async function callOutcomeCounts(): Promise<{ completed: number; noShow: number }> {
  const [completed, noShow] = await Promise.all([
    prisma.waitlistEntry.count({ where: { callStatus: "COMPLETED" } }),
    prisma.waitlistEntry.count({ where: { callStatus: "NO_SHOW" } }),
  ]);
  return { completed, noShow };
}
