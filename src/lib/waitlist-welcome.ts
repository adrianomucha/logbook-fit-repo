import type { SetupCallStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { waitlistResendLimiter } from "@/lib/rate-limit";
import { sendWaitlistWelcome } from "@/lib/services/email";
import { offersSetupCall, setupCallBookingUrl, setupCallLink } from "@/lib/setup-call";

export type WelcomeOutcome = "sent" | "skipped" | "failed";

type WelcomeEntry = {
  id: string;
  email: string;
  status: "PENDING" | "INVITED" | "JOINED";
  clientCount: string | null;
  callStatus: SetupCallStatus | null;
  welcomeSentAt: Date | null;
};

/**
 * The "you're on the list" welcome, sent once the confirmation card is done
 * (and by the daily job for anyone who closed the tab first).
 *
 * Not sent to someone who booked a call or was already invited: their invite
 * is the email that matters, and "your invite comes when your spot opens"
 * would contradict it. A coach offered the call gets the booking link in
 * step 02; someone not coaching yet gets the plain version.
 *
 * The first send is claimed on welcomeSentAt, so the card and the job never
 * both send it. Someone who signs up again later (usually because they never
 * saw the first one) gets it re-sent, at most once a day per address.
 */
export async function sendWelcome(entry: WelcomeEntry, now = new Date()): Promise<WelcomeOutcome> {
  if (entry.status !== "PENDING" || entry.callStatus === "BOOKED") return "skipped";

  const link = setupCallLink();
  const bookingUrl =
    link && offersSetupCall(entry.clientCount)
      ? setupCallBookingUrl(link, entry.email)
      : null;

  if (entry.welcomeSentAt === null) {
    const { count } = await prisma.waitlistEntry.updateMany({
      where: { id: entry.id, welcomeSentAt: null },
      data: { welcomeSentAt: now },
    });
    if (count === 0) return "skipped";
    // Uses up today's re-send too, so a second trigger right after is a no-op
    await waitlistResendLimiter(entry.email);
    const ok = await sendWaitlistWelcome(entry.email, bookingUrl);
    if (!ok) {
      await prisma.waitlistEntry.updateMany({
        where: { id: entry.id, welcomeSentAt: now },
        data: { welcomeSentAt: null },
      });
      return "failed";
    }
    return "sent";
  }

  if (!(await waitlistResendLimiter(entry.email)).allowed) return "skipped";
  return (await sendWaitlistWelcome(entry.email, bookingUrl)) ? "sent" : "failed";
}

export const WELCOME_SELECT = {
  id: true,
  email: true,
  status: true,
  clientCount: true,
  callStatus: true,
  welcomeSentAt: true,
} as const;
