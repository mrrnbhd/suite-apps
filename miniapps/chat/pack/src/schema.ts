import { Effect, Schema } from "effect";

import { ChatSchemaError } from "./errors.js";

/**
 * The conversation document format.
 *
 * One Loro document per conversation. Metadata is a map and messages are an
 * append-only list; this module is the only place an untrusted payload is
 * decoded, so the rest of the pack works with the parsed type.
 */

export const CHAT_FORMAT = "suite.chat.conversation" as const;
export const CHAT_SCHEMA_VERSION = 1 as const;
export const CHAT_DOCUMENT_ID = "conversation" as const;

const nonEmpty = Schema.NonEmptyString;
const sequence = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export const ChatMessageSchema = Schema.Struct({
  id: nonEmpty,
  author: nonEmpty,
  /** ISO-8601, stored as text so a document exports without a runtime type. */
  sentAt: nonEmpty,
  body: Schema.String,
  replyTo: Schema.optional(nonEmpty),
  /** Explicit order; the list position is a storage detail, never the order. */
  sequence,
});

export type ChatMessage = Schema.Schema.Type<typeof ChatMessageSchema>;

/** A message before the document assigns its sequence. */
export type NewChatMessage = Omit<ChatMessage, "sequence">;

export const ConversationMetaSchema = Schema.Struct({
  id: nonEmpty,
  title: nonEmpty,
  members: Schema.Array(nonEmpty),
  createdAt: nonEmpty,
});

export type ConversationMeta = Schema.Schema.Type<typeof ConversationMetaSchema>;

const uniqueIds = Schema.makeFilter(
  (messages: ReadonlyArray<ChatMessage>) =>
    new Set(messages.map((message) => message.id)).size === messages.length ||
    "a conversation may not carry the same message id twice",
);

export const ConversationSnapshotSchema = Schema.Struct({
  format: Schema.Literal(CHAT_FORMAT),
  version: Schema.Literal(CHAT_SCHEMA_VERSION),
  meta: ConversationMetaSchema,
  messages: Schema.Array(ChatMessageSchema).check(uniqueIds),
});

export type ConversationSnapshot = Schema.Schema.Type<typeof ConversationSnapshotSchema>;

/**
 * The shape a v0 draft carried: messages had no explicit sequence and the
 * envelope had no format field. It is read only by the migration below.
 */
const LegacyMessageSchema = Schema.Struct({
  id: nonEmpty,
  author: nonEmpty,
  sentAt: nonEmpty,
  body: Schema.String,
  replyTo: Schema.optional(nonEmpty),
});

const LegacyConversationSchema = Schema.Struct({
  version: Schema.Literal(0),
  meta: ConversationMetaSchema,
  messages: Schema.Array(LegacyMessageSchema),
});

export type LegacyConversation = Schema.Schema.Type<typeof LegacyConversationSchema>;

const VersionProbe = Schema.Struct({
  version: Schema.Number,
});

function schemaFailure(error: Schema.SchemaError): ChatSchemaError {
  return new ChatSchemaError({ message: error.message });
}

/** Decode one snapshot, mapping Effect's schema error to this pack's tagged error. */
export function decodeConversation(
  value: unknown,
): Effect.Effect<ConversationSnapshot, ChatSchemaError> {
  return Effect.gen(function* () {
    const probe = yield* Schema.decodeUnknownEffect(VersionProbe)(value).pipe(
      Effect.mapError(schemaFailure),
    );
    if (probe.version === 0) {
      const legacy = yield* Schema.decodeUnknownEffect(LegacyConversationSchema)(value).pipe(
        Effect.mapError(schemaFailure),
      );
      return yield* migrateLegacy(legacy);
    }
    if (probe.version === 1) {
      return yield* Schema.decodeUnknownEffect(ConversationSnapshotSchema)(value).pipe(
        Effect.mapError(schemaFailure),
      );
    }
    return yield* new ChatSchemaError({
      message: `Conversation schema version ${probe.version} is newer than this build reads.`,
    });
  });
}

/**
 * v0 -> v1: assign the explicit sequence the old draft never stored.
 *
 * Array order is the only order a v0 draft has, so it is read once here and
 * written into each message. After this the order is the sequence plus the
 * timestamp, not the position a container happens to hold.
 */
export function migrateLegacy(
  legacy: LegacyConversation,
): Effect.Effect<ConversationSnapshot, ChatSchemaError> {
  const messages = legacy.messages.map((message, index) => ({
    ...message,
    sequence: index,
  }));
  return Effect.map(
    Schema.decodeUnknownEffect(ConversationSnapshotSchema)({
      format: CHAT_FORMAT,
      version: CHAT_SCHEMA_VERSION,
      meta: legacy.meta,
      messages,
    }).pipe(Effect.mapError(schemaFailure)),
    (snapshot) => snapshot,
  );
}

/** Kept as the public migration name; both versions go through one decoder. */
export const migrateChatSnapshot = decodeConversation;

export function encodeConversation(
  snapshot: ConversationSnapshot,
): Effect.Effect<unknown, ChatSchemaError> {
  return Schema.encodeEffect(ConversationSnapshotSchema)(snapshot).pipe(
    Effect.mapError(schemaFailure),
  );
}

export function serializeConversation(
  snapshot: ConversationSnapshot,
): Effect.Effect<string, ChatSchemaError> {
  return Effect.map(encodeConversation(snapshot), (encoded) => `${JSON.stringify(encoded, null, 2)}\n`);
}

export function parseConversationText(
  text: string,
): Effect.Effect<ConversationSnapshot, ChatSchemaError> {
  return Effect.gen(function* () {
    const value = yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: (cause) =>
        new ChatSchemaError({
          message: cause instanceof Error ? cause.message : String(cause),
        }),
    });
    return yield* decodeConversation(value);
  });
}

/**
 * The order every read and export uses: sequence, then sentAt, then id.
 *
 * Sequence is the primary order the writer assigns. The other two make the
 * order total when two offline peers happened to choose the same sequence, so a
 * reload never depends on the container's position.
 */
export function compareMessages(left: ChatMessage, right: ChatMessage): number {
  if (left.sequence !== right.sequence) return left.sequence - right.sequence;
  if (left.sentAt !== right.sentAt) return left.sentAt < right.sentAt ? -1 : 1;
  if (left.id === right.id) return 0;
  return left.id < right.id ? -1 : 1;
}

export function sortMessages(messages: ReadonlyArray<ChatMessage>): ChatMessage[] {
  return [...messages].sort(compareMessages);
}
