import { NextResponse } from "next/server";
import { withClient } from "@/lib/middleware/withAuth";
import { Session } from "next-auth";
import {
  workoutService,
  WorkoutNotFoundError,
  InvalidStateError,
} from "@/lib/services/workout";

/**
 * POST /api/client/workout/[id]/discard
 * Resets a workout in progress back to not started: deletes the completion
 * with its sets and flags, so the clock stops and Today offers Start again.
 */
export const POST = withClient(
  async (
    _req: Request,
    ctx: { params: Record<string, string> },
    _session: Session,
    clientProfileId: string
  ) => {
    try {
      const result = await workoutService.discard(
        { role: "client", clientProfileId },
        { completionId: ctx.params.id }
      );
      return NextResponse.json(result);
    } catch (e) {
      if (e instanceof WorkoutNotFoundError) {
        return NextResponse.json({ error: "Workout not found" }, { status: 404 });
      }
      if (e instanceof InvalidStateError) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      throw e;
    }
  }
);
