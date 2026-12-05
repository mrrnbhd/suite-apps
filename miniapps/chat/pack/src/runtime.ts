import { Effect } from "effect";

import { DocumentReplica, type DocumentsService } from "@suite/miniapp-runtime";
import { ChatDocument } from "./document.js";
import {
  ChatDocumentError,
  ChatDocumentNotFound,
  type ChatSchemaError,
  ChatSaveError,
  describeCause,
} from "./errors.js";
import {
  type ConversationMeta,
  type ConversationSnapshot,
  decodeConversation,
  parseConversationText,
  serializeConversation,
} from "./schema.js";

/**
 * The local conversation session.
 *
 * The superapp owns the bytes; this session owns one conversation's document and
 * its replica. Edits merge locally, each local update is written through the
 * superapp document service, and export/import use Chat's own JSON envelope.
 */
export interface ChatSession {
  readonly documentId: string;
  readonly replica: DocumentReplica<ChatDocument, ConversationSnapshot>;
  save(): Effect.Effect<void, ChatSaveError>;
  export(): Effect.Effect<Uint8Array, ChatSchemaError>;
}

function saveFailure(cause: unknown): ChatSaveError {
  return new ChatSaveError({ message: describeCause(cause) });
}

function saveBytes(
  documents: DocumentsService,
  documentId: string,
  bytes: Uint8Array,
): Effect.Effect<void, ChatSaveError> {
  return Effect.tryPromise({
    try: () => documents.save(documentId, bytes),
    catch: saveFailure,
  }).pipe(Effect.asVoid);
}

function createSession(
  documents: DocumentsService,
  documentId: string,
  initial: ChatDocument,
): ChatSession {
  let current = initial;
  let replica: DocumentReplica<ChatDocument, ConversationSnapshot> | null = null;

  const commit = (): Promise<void> => {
    const document = replica?.document ?? current;
    return Effect.runPromise(saveBytes(documents, documentId, document.snapshot()));
  };

  replica = new DocumentReplica<ChatDocument, ConversationSnapshot>({
    doc: initial,
    load: (bytes) => {
      const document = Effect.runSync(ChatDocument.fromSnapshot(bytes));
      current = document;
      return document;
    },
    commit,
    errorLabel: "Suite Chat",
  });

  return {
    documentId,
    replica,
    save: () => saveBytes(documents, documentId, replica?.document.snapshot() ?? current.snapshot()),
    export: () =>
      Effect.map(
        serializeConversation(replica?.getSnapshot() ?? current.getSnapshot()),
        (text) => new TextEncoder().encode(text),
      ),
  };
}

/** Open an existing conversation through the superapp document service. */
export function openConversation(
  documents: DocumentsService,
  documentId: string,
): Effect.Effect<ChatSession, ChatDocumentNotFound | ChatDocumentError | ChatSchemaError> {
  return Effect.gen(function* () {
    const record = yield* Effect.tryPromise({
      try: () => documents.open(documentId),
      catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
    });
    if (record === null) {
      return yield* new ChatDocumentNotFound({
        documentId,
        message: `No conversation document named ${documentId} exists.`,
      });
    }
    const document = yield* ChatDocument.fromSnapshot(record.bytes);
    return createSession(documents, documentId, document);
  });
}

/** Create a conversation, persist its first snapshot, and return its session. */
export function createConversation(
  documents: DocumentsService,
  meta: ConversationMeta,
): Effect.Effect<ChatSession, ChatSchemaError | ChatDocumentError | ChatSaveError> {
  return Effect.gen(function* () {
    const document = yield* ChatDocument.create(meta);
    yield* Effect.tryPromise({
      try: () => documents.create(meta.id),
      catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
    });
    yield* saveBytes(documents, meta.id, document.snapshot());
    return createSession(documents, meta.id, document);
  });
}

/** Rebuild a conversation from the JSON bytes Chat exported. */
export function importConversation(
  documents: DocumentsService,
  documentId: string,
  bytes: Uint8Array,
): Effect.Effect<ChatSession, ChatSchemaError | ChatDocumentError | ChatSaveError> {
  return Effect.gen(function* () {
    const decoded = new TextDecoder().decode(bytes);
    const snapshot = yield* parseConversationText(decoded);
    const document = yield* ChatDocument.fromConversation(snapshot);
    yield* Effect.tryPromise({
      try: () => documents.create(documentId),
      catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
    });
    yield* saveBytes(documents, documentId, document.snapshot());
    return createSession(documents, documentId, document);
  });
}

/** Decode exported bytes without touching a document service, for a preview or a test. */
export function readExport(bytes: Uint8Array): Effect.Effect<ConversationSnapshot, ChatSchemaError> {
  return parseConversationText(new TextDecoder().decode(bytes));
}

export { decodeConversation };
