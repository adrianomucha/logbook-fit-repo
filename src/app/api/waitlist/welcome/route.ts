import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { parseBody } from "@/lib/validations/parseBody";
import { waitlistWelcomeSchema } from "@/lib/validations/schemas";
import { getClientIp, waitlistLimiter } from "@/lib/rate-limit";
import { WELCOME_SELECT, sendWelcome } from "@/lib/waitlist-welcome";

/**
 * POST /api/waitlist/welcome: the confirmation card is finished (or the page
 * is being closed before it was), so send the "you're on the list" welcome,
 * worded for what happened there. See lib/waitlist-welcome.ts for who gets
 * which version and who gets none. The page calls it once, with
 * navigator.sendBeacon when it's being closed; the daily job sends any that
 * didn't arrive.
 *
 * Always answers 204, whether or not anything was sent, so the endpoint
 * can't be used to test which emails are on the list. Someone could trigger
 * the welcome for another address on the list, but only once (it's claimed),
 * and a re-send at most once a day per address, as a repeat signup always
 * could.
 */
export async function POST(req: Request) {
  try {
    const { allowed } = await waitlistLimiter(getClientIp(req));
    if (!allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }

    const result = await parseBody(req, waitlistWelcomeSchema);
    if (!result.success) return result.response;

    const entry = await prisma.waitlistEntry.findUnique({
      where: { email: result.data.email },
      select: WELCOME_SELECT,
    });
    if (entry) await sendWelcome(entry);

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Waitlist welcome error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
