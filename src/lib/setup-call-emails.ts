import prisma from "@/lib/prisma";
import { sendSetupCallPrep } from "@/lib/services/email";
import { appBaseUrl, waitlistInvitePath } from "@/lib/waitlist";
import { WELCOME_SELECT, sendWelcome } from "@/lib/waitlist-welcome";
import { DAILY_BATCH, SEND_GAP_MS, sleep, type Pause } from "@/lib/setup-call-nudge";

const HOUR_MS = 60 * 60 * 1000;

/** Long enough that the confirmation card has certainly been left */
export const WELCOME_BACKSTOP_AFTER_HOURS = 1;
/**
 * The pre-call reminder covers calls starting 12 to 36 hours from the daily
 * run: a 24-hour window, so with one run a day every call falls in exactly
 * one. A call booked less than 12 hours ahead gets none; the invite arrived
 * minutes before.
 */
export const PREP_FROM_HOURS = 12;
export const PREP_TO_HOURS = 36;

type DailyResult = { sent: number; failures: number };

/**
 * The welcome for anyone who left the confirmation card before it sent one
 * (closed the tab, and the page's last-moment send didn't get through).
 * Same rules as the card's send (lib/waitlist-welcome.ts): still waiting,
 * no call booked.
 */
export async function sendMissedWelcomes(
  now = new Date(),
  pause: Pause = sleep
): Promise<DailyResult> {
  const entries = await prisma.waitlistEntry.findMany({
    where: {
      status: "PENDING",
      // Spelled out: `not: "BOOKED"` would also drop entries with no call
      // at all (SQL's <> never matches NULL)
      OR: [{ callStatus: null }, { callStatus: "CANCELLED" }],
      welcomeSentAt: null,
      createdAt: { lte: new Date(now.getTime() - WELCOME_BACKSTOP_AFTER_HOURS * HOUR_MS) },
    },
    orderBy: { createdAt: "asc" },
    take: DAILY_BATCH,
    select: WELCOME_SELECT,
  });

  let sent = 0;
  let failures = 0;
  for (const [i, entry] of entries.entries()) {
    if (i > 0) await pause(SEND_GAP_MS);
    try {
      const outcome = await sendWelcome(entry, now);
      if (outcome === "sent") sent += 1;
      if (outcome === "failed") failures += 1;
    } catch (error) {
      failures += 1;
      console.error("[CRON] Welcome backstop failed for an entry:", error);
    }
  }
  return { sent, failures };
}

/**
 * "Your call is coming up: create your account" for a coach who booked a
 * setup call and hasn't used their invite yet, so the call is spent on what
 * didn't import rather than on signing up. Reuses their invite token (no
 * rotation), so the link in the invite email keeps working. Once per entry.
 */
export async function sendSetupCallPrepReminders(
  now = new Date(),
  pause: Pause = sleep
): Promise<DailyResult> {
  const due = {
    status: "INVITED" as const,
    callStatus: "BOOKED" as const,
    callPrepSentAt: null,
    inviteToken: { not: null },
    callStartsAt: {
      gte: new Date(now.getTime() + PREP_FROM_HOURS * HOUR_MS),
      lte: new Date(now.getTime() + PREP_TO_HOURS * HOUR_MS),
    },
  };

  const entries = await prisma.waitlistEntry.findMany({
    where: due,
    orderBy: { callStartsAt: "asc" },
    take: DAILY_BATCH,
    select: {
      id: true,
      email: true,
      inviteToken: true,
      callStartsAt: true,
      callTimeZone: true,
    },
  });

  let sent = 0;
  let failures = 0;
  let first = true;
  for (const entry of entries) {
    if (!entry.inviteToken || !entry.callStartsAt) continue;
    try {
      // Re-checks every condition, so a signup since the read above wins
      const { count } = await prisma.waitlistEntry.updateMany({
        where: { id: entry.id, ...due },
        data: { callPrepSentAt: now },
      });
      if (count === 0) continue;

      if (!first) await pause(SEND_GAP_MS);
      first = false;

      const ok = await sendSetupCallPrep(
        entry.email,
        `${appBaseUrl()}${waitlistInvitePath(entry.inviteToken)}`,
        { startsAt: entry.callStartsAt, timeZone: entry.callTimeZone }
      );
      if (ok) {
        sent += 1;
      } else {
        failures += 1;
        await prisma.waitlistEntry.updateMany({
          where: { id: entry.id, callPrepSentAt: now },
          data: { callPrepSentAt: null },
        });
      }
    } catch (error) {
      failures += 1;
      console.error("[CRON] Pre-call reminder failed for an entry:", error);
    }
  }
  return { sent, failures };
}
