import { Schema } from "effect";

/**
 * The sync lifecycle's failures, as tagged values.
 *
 * Every one of these is a `Schema.TaggedError`, so a caller branches on `_tag` with `catchTag`
 * instead of matching a message, and the same value can be written to a log or across a
 * process boundary without a second shape. Each carries the sentence a person should read
 * when it reaches a dialog, because the miniapps wrap a cause in their own sentence with
 * `describeCause` — an error with an empty message would show an empty dialog.
 *
 * The `cause` field holds whatever the layer below threw (an MLS library refusal, a
 * `node:fs` rejection). `Schema.Defect` keeps it out of the encoded shape without typing it
 * as a string, so the original value is still there for a developer reading a log.
 */

/** The five files a workspace's sync state lives in. */
export const SyncStoreName = Schema.Literals(["group", "cursor", "pending", "relay", "contacts"]);
export type SyncStoreName = Schema.Schema.Type<typeof SyncStoreName>;

/**
 * A sync record could not be read, written or removed.
 *
 * The message names the record and the verb and nothing else: the port's path is relative to
 * a root the miniapp already knows, and an absolute path never travels into a renderer.
 *
 * `corrupt` is the one distinction a caller acts on: a file that exists but does not decode is
 * damage (`true`), and a rejected read or write is not (`false`). Both are failures; only the
 * first means the bytes are there and this build cannot understand them.
 */
export class SyncStoreError extends Schema.TaggedError<SyncStoreError>()("SyncStoreError", {
  store: SyncStoreName,
  operation: Schema.Literals(["read", "write", "remove"]),
  message: Schema.String,
  corrupt: Schema.Boolean,
  cause: Schema.Defect(),
}) {
  constructor(
    store: SyncStoreName,
    operation: "read" | "write" | "remove",
    cause: unknown,
    message?: string,
    corrupt = false,
  ) {
    super({
      store,
      operation,
      message: message ?? `The ${store} file could not be ${STORE_VERB[operation]}.`,
      corrupt,
      cause,
    });
  }
}

const STORE_VERB = {
  read: "read",
  write: "written",
  remove: "removed",
} as const;

/** The group operations `@suite/sync` performs, so a failure says which one refused. */
export const SyncGroupOperation = Schema.Literals([
  "create",
  "identity",
  "key-package",
  "add-device",
  "apply-commit",
  "join",
  "seal",
  "open",
]);
export type SyncGroupOperation = Schema.Schema.Type<typeof SyncGroupOperation>;

/**
 * The MLS group refused an operation.
 *
 * `@suite/sync` throws a plain `Error` for a malformed key package, a commit it cannot apply
 * and a message it cannot open. This is the one place those become a value; the sentence is
 * the domain's, and the library's own words stay in `cause` for a log.
 */
export class SyncGroupError extends Schema.TaggedError<SyncGroupError>()("SyncGroupError", {
  operation: SyncGroupOperation,
  message: Schema.String,
  cause: Schema.Defect(),
}) {
  constructor(operation: SyncGroupOperation, message: string, cause: unknown) {
    super({ operation, message, cause });
  }
}

/** The Node store port's filesystem steps, so a rejection says which one failed. */
export const NodeStoreOperation = Schema.Literals(["read", "write", "remove"]);
export type NodeStoreOperation = Schema.Schema.Type<typeof NodeStoreOperation>;

/**
 * A store file could not be read or replaced.
 *
 * Only the main process sees this one. The path is in the error because the superapp, not a
 * miniapp, reads the message; a miniapp's own port reports its refusal in its own words.
 */
export class NodeStoreError extends Schema.TaggedError<NodeStoreError>()("NodeStoreError", {
  operation: NodeStoreOperation,
  path: Schema.String,
  message: Schema.String,
  cause: Schema.Defect(),
}) {
  constructor(operation: NodeStoreOperation, path: string, cause: unknown) {
    super({
      operation,
      path,
      message: `The file could not be ${{ read: "read", write: "written", remove: "removed" }[operation]}.`,
      cause,
    });
  }
}

/** The main-process document store's steps. */
export const DocumentStoreOperation = Schema.Literals([
  "serialize",
  "prepare",
  "backup",
  "write",
  "rename",
  "export",
]);
export type DocumentStoreOperation = Schema.Schema.Type<typeof DocumentStoreOperation>;

/**
 * The authoritative document could not be written.
 *
 * `message` is the one line `MainDocumentStore.lastError` reports and the app logs; `cause`
 * keeps the rejection, usually an `ENOSPC` from `node:fs`.
 */
export class DocumentStoreError extends Schema.TaggedError<DocumentStoreError>()(
  "DocumentStoreError",
  {
    operation: DocumentStoreOperation,
    message: Schema.String,
    cause: Schema.Defect(),
  },
) {
  constructor(operation: DocumentStoreOperation, cause: unknown) {
    super({
      operation,
      message: cause instanceof Error ? cause.message : String(cause),
      cause,
    });
  }
}
