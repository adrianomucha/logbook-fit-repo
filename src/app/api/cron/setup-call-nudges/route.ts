import { NextResponse } from "next/server";
import { bearerToken, isValidCronToken } from "@/lib/admin";
import { CRON_JOBS, recordCronRun } from "@/lib/cron-runs";
import { runSetupCallNudges } from "@/lib/setup-call-nudge";
import { sendMissedWelcomes, sendSetupCallPrepReminders } from "@/lib/setup-call-emails";

// Up to three capped batches at the mailer's pace (lib/setup-call-nudge.ts)
export const maxDuration = 60;

/**
 * The daily waitlist emails, at 17:00 UTC (vercel.json), morning in the
 * Americas and evening in Europe. Authenticates with
 * `Authorization: Bearer $CRON_SECRET`. In order:
 *
 *  1. The welcome for anyone who left the confirmation card before it sent
 *     one (lib/setup-call-emails.ts).
 *  2. "Create your account before your call" for coaches with a call in the
 *     next 12 to 36 hours who haven't signed up (lib/setup-call-emails.ts).
 *  3. The one-time "book your setup call" reminder to coaches who joined 3
 *     to 14 days ago and didn't book (lib/setup-call-nudge.ts).
 *
 * Every invocation is recorded in `cron_runs` (see lib/cron-runs.ts).
 */
async function handle(req: Request) {
  if (!isValidCronToken(bearerToken(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await recordCronRun(
      CRON_JOBS.setupCallNudges,
      async () => {
        const welcomes = await sendMissedWelcomes();
        const prep = await sendSetupCallPrepReminders();
        const nudges = await runSetupCallNudges();
        return {
          welcomesSent: welcomes.sent,
          prepRemindersSent: prep.sent,
          bookingRemindersSent: nudges.sent,
          skipped: nudges.skipped,
          failures: welcomes.failures + prep.failures + nudges.failures,
        };
      },
      (r) => r.failures === 0
    );
    if (
      result.welcomesSent + result.prepRemindersSent + result.bookingRemindersSent > 0 ||
      result.failures > 0
    ) {
      console.log("[CRON] Waitlist emails:", JSON.stringify(result));
    }
    if (result.failures > 0) {
      console.error(`[CRON_ALERT] Waitlist emails finished with ${result.failures} failure(s).`);
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("[CRON_ALERT] Waitlist emails failed:", error);
    return NextResponse.json({ error: "Waitlist emails failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
