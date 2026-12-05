import { Effect, Schema } from "effect";
import { LoroDoc } from "loro-crdt";

import {
  ChatDocumentError,
  ChatSchemaError,
  describeCause,
  DuplicateMessageError,
} from "./errors.js";
import {
  CHAT_FORMAT,
  CHAT_SCHEMA_VERSION,
  ChatMessageSchema,
  type ChatMessage,
  ConversationMetaSchema,
  type ConversationMeta,
  type ConversationSnapshot,
  type NewChatMessage,
  compareMessages,
  decodeConversation,
} from "./schema.js";

const META_ROOT = "meta";
const MESSAGES_ROOT = "messages";

function randomPeerId(): bigint {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value === 0n ? 1n : value;
}

function writeMeta(doc: LoroDoc, meta: ConversationMeta): void {
  const map = doc.getMap(META_ROOT);
  map.set("id", meta.id);
  map.set("title", meta.title);
  map.set("members", [...meta.members]);
  map.set("createdAt", meta.createdAt);
}

function readConversation(doc: LoroDoc): Effect.Effect<ConversationSnapshot, ChatSchemaError> {
  return decodeConversation({
    format: CHAT_FORMAT,
    version: CHAT_SCHEMA_VERSION,
    meta: doc.getMap(META_ROOT).toJSON(),
    messages: doc.getList(MESSAGES_ROOT).toJSON(),
  }).pipe(
    Effect.map((snapshot) => ({
      ...snapshot,
      messages: [...snapshot.messages].sort(compareMessages),
    })),
  );
}

function schemaFailure(error: Schema.SchemaError): ChatSchemaError {
  return new ChatSchemaError({ message: error.message });
}

/**
 * The only writer of one conversation.
 *
 * Every message is validated before it enters the document and is appended, never
 * edited. The writer owns the explicit sequence; the reader sorts by sequence,
 * sentAt and id so a reload and an export have one stable order.
 */
export class ChatDocument {
  readonly #doc: LoroDoc;

  private constructor(doc: LoroDoc) {
    this.#doc = doc;
  }

  static create(meta: ConversationMeta): Effect.Effect<ChatDocument, ChatSchemaError> {
    return Effect.gen(function* () {
      const parsed = yield* Schema.decodeUnknownEffect(ConversationMetaSchema)(meta).pipe(
        Effect.mapError(schemaFailure),
      );
      const doc = new LoroDoc();
      writeMeta(doc, parsed);
      doc.commit();
      return new ChatDocument(doc);
    });
  }

  /** Open the Loro snapshot the superapp's document service stored. */
  static fromSnapshot(
    bytes: Uint8Array,
  ): Effect.Effect<ChatDocument, ChatSchemaError | ChatDocumentError> {
    return Effect.gen(function* () {
      const doc = yield* Effect.try({
        try: () => {
          const opened = LoroDoc.fromSnapshot(bytes);
          // A replica must not reuse the peer id baked into the snapshot, or its
          // first edit collides with the document that produced it.
          opened.setPeerId(randomPeerId());
          return opened;
        },
        catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
      });
      // Parse once at the document boundary: a stored payload that this build
      // cannot read is a refusal here, not a surprise in a projection later.
      yield* readConversation(doc);
      return new ChatDocument(doc);
    });
  }

  /** Build a document from an already-decoded export or import payload. */
  static fromConversation(
    snapshot: ConversationSnapshot,
  ): Effect.Effect<ChatDocument, ChatSchemaError> {
    const doc = new LoroDoc();
    writeMeta(doc, snapshot.meta);
    const list = doc.getList(MESSAGES_ROOT);
    for (const message of snapshot.messages) list.push(message);
    doc.commit();
    return Effect.succeed(new ChatDocument(doc));
  }

  snapshot(): Uint8Array {
    this.#doc.commit();
    return this.#doc.export({ mode: "snapshot" });
  }

  observe(listener: (update: Uint8Array) => void): () => void {
    return this.#doc.subscribeLocalUpdates((bytes) => listener(bytes));
  }

  applyUpdate(update: Uint8Array): Effect.Effect<void, ChatDocumentError> {
    return Effect.try({
      try: () => {
        this.#doc.import(update);
        this.#doc.commit();
      },
      catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
    });
  }

  getSnapshot(): ConversationSnapshot {
    return Effect.runSync(readConversation(this.#doc));
  }

  getMessage(id: string): ChatMessage | undefined {
    return this.getSnapshot().messages.find((message) => message.id === id);
  }

  appendMessage(
    input: NewChatMessage,
  ): Effect.Effect<ChatMessage, DuplicateMessageError | ChatSchemaError | ChatDocumentError> {
    const document = this;
    return Effect.gen(function* () {
      const current = yield* readConversation(document.#doc);
      if (current.messages.some((message) => message.id === input.id)) {
        return yield* new DuplicateMessageError({
          id: input.id,
          message: `A message with id ${input.id} already exists in this conversation.`,
        });
      }
      const nextSequence =
        current.messages.reduce((highest, message) => Math.max(highest, message.sequence), -1) + 1;
      const message = yield* Schema.decodeUnknownEffect(ChatMessageSchema)({
        ...input,
        sequence: nextSequence,
      }).pipe(Effect.mapError(schemaFailure));
      yield* Effect.try({
        try: () => {
          document.#doc.getList(MESSAGES_ROOT).push(message);
          document.#doc.commit();
        },
        catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
      });
      return message;
    });
  }
}
