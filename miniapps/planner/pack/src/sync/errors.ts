import { Schema } from "effect";

/** A sync operation Planner could not complete, in one sentence. */
export class PlannerSyncError extends Schema.TaggedError<PlannerSyncError>()("PlannerSyncError", {
  message: Schema.String,
}) {}

/** A pairing link Planner refused before it spent the invitation. */
export class PlannerInviteError extends Schema.TaggedError<PlannerInviteError>()(
  "PlannerInviteError",
  {
    reason: Schema.String,
    message: Schema.String,
  },
) {}

export function describeCause(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
