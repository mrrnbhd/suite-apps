import { Schema } from "effect";

/**
 * A failure a caller can branch on, because "the file is too large" and "the
 * disk is full" want different words in front of a user.
 *
 * One error class carries the whole vocabulary, as a literal union on `code`,
 * rather than one class per code. Callers already branch on `code`, the two
 * superapps match the class itself, and `catchTag("FileMechanicsError")` still
 * recovers every case at once; splitting it would widen every `E` union and
 * force a host to name six tags to say one thing.
 */
export const FileMechanicsErrorCode = Schema.Literals([
  "not-a-file",
  "too-large",
  "read-failed",
  "write-failed",
  "rename-failed",
  "prune-failed",
]);

export type FileMechanicsErrorCode = Schema.Schema.Type<typeof FileMechanicsErrorCode>;

export class FileMechanicsError extends Schema.TaggedError<FileMechanicsError>()(
  "FileMechanicsError",
  {
    code: FileMechanicsErrorCode,
    /** The path the operation named. Never a resolved real path of another root. */
    path: Schema.String,
    message: Schema.String,
    /** The underlying failure, when there was one. Schema keeps it serialisable. */
    cause: Schema.optional(Schema.Defect()),
  },
) {
  constructor(code: FileMechanicsErrorCode, path: string, cause?: unknown) {
    super({
      code,
      path,
      message: `${code}: ${path}`,
      ...(cause === undefined ? {} : { cause }),
    });
  }
}
