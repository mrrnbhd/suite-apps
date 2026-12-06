import { Schema } from "effect";

/**
 * Filesystem failures a miniapp may see.
 *
 * Messages are deliberately generic. Node's own errors carry absolute paths; the
 * superapp logs those and hands the miniapp a code it can act on.
 *
 * One error class carries the whole vocabulary as a literal union on `code`,
 * rather than one class per code. Both superapps catch this class and branch on
 * `code`, and `catchTag("FileStoreError")` still recovers every case at once;
 * splitting it would widen every `E` union for no gain.
 */
export const FileStoreErrorCode = Schema.Literals([
  "invalid-path",
  "outside-root",
  "symlink",
  "not-found",
  "not-a-file",
  "not-a-directory",
  "too-large",
  "conflict",
  "locked",
  "exists",
  "io",
]);

export type FileStoreErrorCode = Schema.Schema.Type<typeof FileStoreErrorCode>;

export class FileStoreError extends Schema.TaggedError<FileStoreError>()("FileStoreError", {
  code: FileStoreErrorCode,
  message: Schema.String,
  /** The underlying failure, when there was one. Schema keeps it serialisable. */
  cause: Schema.optional(Schema.Defect()),
}) {
  constructor(code: FileStoreErrorCode, message: string, cause?: unknown) {
    super({ code, message, ...(cause === undefined ? {} : { cause }) });
  }
}
