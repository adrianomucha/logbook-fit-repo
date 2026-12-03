import prisma from "@/lib/prisma";
import { sendSetupCallNoShow } from "@/lib/services/email";
import { setupCallBookingUrl, setupCallLink } from "@/lib/setup-call";

export type CallOutcome = "COMPLETED" | "NO_SHOW";

/** Statuses a call can be marked from: booked, or a mark being corrected */
const MARKABLE = ["BOOKED", "COMPLETED", "NO_SHOW"] as const;

export type MarkOutcomeResult =
  /** `emailed`: null when no email was asked for or due */
  | { ok: true; emailed: boolean | null }
  | { ok: false; reason: "not_found" | "no_call" | "not_started" | "changed" };

/**
 * Records how a setup call went, once its start time has passed: it
 * happened (COMPLETED), or the coach didn't show (NO_SHOW). A mark can be
 * corrected (completed to no-show and back).
 *
 * With `emailNoShow`, the change from booked to no-show also emails the
 * coach a link to book another time, so a correction or a second click
 * never sends it twice: the update is conditional on the status read, and
 * a concurrent change answers "changed".
 *
 * A coach marked as a no-show who books again goes back to BOOKED through
 * the Cal.com webhook, like any booking.
 */
export async function markCallOutcome(
  id: string,
  outcome: CallOutcome,
  { emailNoShow = false }: { emailNoShow?: boolean } = {},
  now = new Date()
): Promise<MarkOutcomeResult> {
  const entry = await prisma.waitlistEntry.findUnique({
    where: { id },
    select: {
      email: true,
      status: true,
      callStatus: true,
      callStartsAt: true,
      callTimeZone: true,
    },
  });
  if (!entry) return { ok: false, reason: "not_found" };
  const previous = entry.callStatus;
  if (!entry.callStartsAt || !previous || !(MARKABLE as readonly string[]).includes(previous)) {
    return { ok: false, reason: "no_call" };
  }
  if (entry.callStartsAt > now) return { ok: false, reason: "not_started" };

  const { count } = await prisma.waitlistEntry.updateMany({
    where: { id, callStatus: previous, callStartsAt: entry.callStartsAt },
    data: { callStatus: outcome },
  });
  if (count === 0) return { ok: false, reason: "changed" };

  const link = setupCallLink();
  if (outcome !== "NO_SHOW" || !emailNoShow || previous !== "BOOKED" || !link) {
    return { ok: true, emailed: null };
  }
  const emailed = await sendSetupCallNoShow(
    entry.email,
    setupCallBookingUrl(link, entry.email),
    { startsAt: entry.callStartsAt, timeZone: entry.callTimeZone },
    entry.status === "INVITED"
  );
  return { ok: true, emailed };
}
