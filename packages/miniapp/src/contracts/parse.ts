import { Result, Schema, SchemaIssue } from "effect";

/**
 * A parse outcome, shaped like `neverthrow`'s `Result` but without the
 * dependency. `@suite/miniapp/contracts` is installed by every app, including a
 * renderer, so it stays Effect `Schema` and nothing else; a caller that wants
 * `Result` maps this in one line at its own boundary.
 */
export type ContractParse<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly ContractIssue[] };

/** One reason a document was rejected, in the caller's own vocabulary. */
export interface ContractIssue {
  /** Dotted path into the document, or `""` for the document itself. */
  readonly path: string;
  readonly message: string;
}

/**
 * The one place this package decodes an untrusted document.
 *
 * Every schema is strict: a field the contract does not declare is refused, the
 * same way the previous strict object schemas refused it. Every failure is reported,
 * not just the first, so a refusal can name all of them at once.
 */
export function parseWith<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: unknown,
): ContractParse<S["Type"]> {
  const result = Schema.decodeUnknownResult(schema)(value, {
    errors: "all",
    onExcessProperty: "error",
  });
  if (Result.isSuccess(result)) return { ok: true, value: result.success };
  const formatted = SchemaIssue.makeFormatterStandardSchemaV1()(result.failure.issue);
  return {
    ok: false,
    issues: formatted.issues.map((issue) => ({
      path: (issue.path ?? []).map(String).join("."),
      message: issue.message,
    })),
  };
}

/** Whether one value decodes through `schema`; the boolean form of `parseWith`. */
export function parses<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: unknown,
): boolean {
  return parseWith(schema, value).ok;
}

/** A short, human sentence for the first issue; for logs and error copy. */
export function describeIssues(issues: readonly ContractIssue[]): string {
  const first = issues[0];
  if (!first) return "the document did not match the schema";
  return first.path.length > 0 ? `${first.path}: ${first.message}` : first.message;
}
