import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isAdminEmail } from "@/lib/admin";
import { parseBody } from "@/lib/validations/parseBody";
import { setupCallOutcomeSchema } from "@/lib/validations/schemas";
import { markCallOutcome } from "@/lib/call-outcome";

export const dynamic = "force-dynamic";

const ERRORS = {
  not_found: { status: 404, error: "Waitlist entry not found" },
  no_call: { status: 409, error: "This entry has no setup call to mark" },
  not_started: { status: 409, error: "This call hasn't started yet" },
  changed: { status: 409, error: "This call just changed. Refresh and try again." },
} as const;

/**
 * PATCH /api/admin/waitlist/[id]/call: mark how a past setup call went,
 * from the admin's upcoming-calls view. Owner-only, session auth only.
 * Body: { outcome: "COMPLETED" | "NO_SHOW", email?: boolean }; with a
 * no-show, `email` also sends the coach a link to book another time (see
 * lib/call-outcome.ts).
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!isAdminEmail(session?.user?.email)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await parseBody(req, setupCallOutcomeSchema);
  if (!body.success) return body.response;

  try {
    const { id } = await params;
    const result = await markCallOutcome(id, body.data.outcome, {
      emailNoShow: body.data.email === true,
    });
    if (!result.ok) {
      const { status, error } = ERRORS[result.reason];
      return NextResponse.json({ error }, { status });
    }
    return NextResponse.json({ ok: true, emailed: result.emailed });
  } catch (error) {
    console.error("Setup call outcome error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
