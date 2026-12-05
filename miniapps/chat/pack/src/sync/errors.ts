import { Schema } from "effect";

/** A sync operation Chat could not complete, in one sentence. */
export class ChatSyncError extends Schema.TaggedError<ChatSyncError>()("ChatSyncError", {
  message: Schema.String,
}) {}

/** A pairing link Chat refused before it spent the invitation. */
export class ChatInviteError extends Schema.TaggedError<ChatInviteError>()("ChatInviteError", {
  reason: Schema.String,
  message: Schema.String,
}) {}

export function describeCause(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
