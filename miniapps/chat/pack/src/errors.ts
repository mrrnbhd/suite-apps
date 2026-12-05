import { Schema } from "effect";

/**
 * Chat's typed errors.
 *
 * Every fallible operation in this pack names one of these in its error channel,
 * so a caller handles a value rather than an exception and a boundary refusal is
 * a sentence a person can read.
 */
export class ChatSchemaError extends Schema.TaggedError<ChatSchemaError>()("ChatSchemaError", {
  message: Schema.String,
}) {}

export class ChatDocumentError extends Schema.TaggedError<ChatDocumentError>()("ChatDocumentError", {
  message: Schema.String,
}) {}

export class DuplicateMessageError extends Schema.TaggedError<DuplicateMessageError>()(
  "DuplicateMessageError",
  {
    id: Schema.String,
    message: Schema.String,
  },
) {}

export class ChatDocumentNotFound extends Schema.TaggedError<ChatDocumentNotFound>()(
  "ChatDocumentNotFound",
  {
    documentId: Schema.String,
    message: Schema.String,
  },
) {}

export class ChatSaveError extends Schema.TaggedError<ChatSaveError>()("ChatSaveError", {
  message: Schema.String,
}) {}

export class ChatAtRestError extends Schema.TaggedError<ChatAtRestError>()("ChatAtRestError", {
  message: Schema.String,
}) {}

export class ChatReadStateError extends Schema.TaggedError<ChatReadStateError>()(
  "ChatReadStateError",
  {
    message: Schema.String,
  },
) {}

/** A third-party failure as a sentence, without throwing or branching on its shape twice. */
export function describeCause(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
