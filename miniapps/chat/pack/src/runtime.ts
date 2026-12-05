import { Effect } from "effect";

import { DocumentReplica, type DocumentsService } from "@suite/miniapp-runtime";
import { ChatDocument } from "./document.js";
import {
  ChatAtRestError,
  ChatDocumentError,
  ChatDocumentNotFound,
  type ChatSchemaError,
  ChatSaveError,
  describeCause,
} from "./errors.js";
import { type ChatAtRest, openConversationDocument, sealConversationDocument } from "./atRest.js";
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
 * `atRest` is optional: when present, the bytes the superapp stores are the
 * minimal v2 ciphertext envelope instead of a Loro snapshot.
 */
export interface ChatSession {
  readonly documentId: string;
  readonly replica: DocumentReplica<ChatDocument, ConversationSnapshot>;
  save(): Effect.Effect<void, ChatSaveError | ChatAtRestError>;
  export(): Effect.Effect<Uint8Array, ChatSchemaError>;
}

type StoreError = ChatSaveError | ChatAtRestError;

function saveFailure(cause: unknown): ChatSaveError {
  return new ChatSaveError({ message: describeCause(cause) });
}

function saveBytes(
  documents: DocumentsService,
  documentId: string,
  bytes: Uint8Array,
  atRest: ChatAtRest | undefined,
): Effect.Effect<void, StoreError> {
  const payload = atRest === undefined
    ? Effect.succeed(bytes)
    : sealConversationDocument(atRest, documentId, bytes);
  return Effect.flatMap(payload, (sealed) =>
    Effect.tryPromise({
      try: () => documents.save(documentId, sealed),
      catch: saveFailure,
    }).pipe(Effect.asVoid),
  );
}

function loadBytes(
  documentId: string,
  bytes: Uint8Array,
  atRest: ChatAtRest | undefined,
): Uint8Array {
  if (atRest === undefined) return bytes;
  return Effect.runSync(openConversationDocument(atRest, documentId, bytes));
}

function createSession(
  documents: DocumentsService,
  documentId: string,
  initial: ChatDocument,
  atRest: ChatAtRest | undefined,
): ChatSession {
  let current = initial;
  let replica: DocumentReplica<ChatDocument, ConversationSnapshot> | null = null;

  const commit = (): Promise<void> => {
    const document = replica?.document ?? current;
    return Effect.runPromise(saveBytes(documents, documentId, document.snapshot(), atRest));
  };

  replica = new DocumentReplica<ChatDocument, ConversationSnapshot>({
    doc: initial,
    load: (bytes) => {
      const document = Effect.runSync(
        ChatDocument.fromSnapshot(loadBytes(documentId, bytes, atRest)),
      );
      current = document;
      return document;
    },
    commit,
    errorLabel: "Suite Chat",
  });

  return {
    documentId,
    replica,
    save: () =>
      saveBytes(
        documents,
        documentId,
        replica?.document.snapshot() ?? current.snapshot(),
        atRest,
      ),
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
  atRest?: ChatAtRest,
): Effect.Effect<ChatSession, ChatDocumentNotFound | ChatDocumentError | ChatSchemaError | ChatAtRestError> {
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
    const bytes =
      atRest === undefined
        ? record.bytes
        : yield* openConversationDocument(atRest, documentId, record.bytes);
    const document = yield* ChatDocument.fromSnapshot(bytes);
    return createSession(documents, documentId, document, atRest);
  });
}

/** Create a conversation, persist its first snapshot, and return its session. */
export function createConversation(
  documents: DocumentsService,
  meta: ConversationMeta,
  atRest?: ChatAtRest,
): Effect.Effect<ChatSession, ChatSchemaError | ChatDocumentError | StoreError> {
  return Effect.gen(function* () {
    const document = yield* ChatDocument.create(meta);
    yield* Effect.tryPromise({
      try: () => documents.create(meta.id),
      catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
    });
    yield* saveBytes(documents, meta.id, document.snapshot(), atRest);
    return createSession(documents, meta.id, document, atRest);
  });
}

/** Rebuild a conversation from the JSON bytes Chat exported. */
export function importConversation(
  documents: DocumentsService,
  documentId: string,
  bytes: Uint8Array,
  atRest?: ChatAtRest,
): Effect.Effect<ChatSession, ChatSchemaError | ChatDocumentError | StoreError> {
  return Effect.gen(function* () {
    const decoded = new TextDecoder().decode(bytes);
    const snapshot = yield* parseConversationText(decoded);
    // A new conversation gets a new identity, even when the file came from this
    // device. Two documents with one meta id would confuse the sync apply path.
    const document = yield* ChatDocument.fromConversation({
      ...snapshot,
      meta: { ...snapshot.meta, id: documentId },
    });
    yield* Effect.tryPromise({
      try: () => documents.create(documentId),
      catch: (cause) => new ChatDocumentError({ message: describeCause(cause) }),
    });
    yield* saveBytes(documents, documentId, document.snapshot(), atRest).pipe(
      Effect.tapError(() =>
        Effect.ignore(
          Effect.tryPromise({
            try: () => documents.remove(documentId),
            catch: () => new ChatDocumentError({ message: "the empty import was not removed" }),
          }),
        ),
      ),
    );
    return createSession(documents, documentId, document, atRest);
  });
}

/** Decode exported bytes without touching a document service, for a preview or a test. */
export function readExport(bytes: Uint8Array): Effect.Effect<ConversationSnapshot, ChatSchemaError> {
  return parseConversationText(new TextDecoder().decode(bytes));
}

export { decodeConversation };
