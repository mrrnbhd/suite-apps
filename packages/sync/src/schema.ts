import { Result, Schema, SchemaIssue, SchemaParser } from "effect";

/**
 * A parse outcome for a protocol record.
 *
 * Same shape as the contract parser in `@suite/miniapp`, and for the same reason:
 * `@suite/sync` is installed by a renderer as well as a server, so decoding stops
 * at a value and a list of issues rather than reaching for an Effect runtime. A
 * caller that wants an `Effect` maps this in one line at its own boundary.
 */
export type SyncParse<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly SyncIssue[] };

/** One reason a record was rejected, in the protocol's own vocabulary. */
export interface SyncIssue {
  /** Dotted path into the record, or `""` for the record itself. */
  readonly path: string;
  readonly message: string;
}

/**
 * The one place this package decodes untrusted bytes.
 *
 * Every protocol schema is strict: a field the wire format does not declare is
 * refused, which is what the previous `.strict()` objects did. Every failure is
 * reported, not just the first, so a refusal can name all of them at once.
 */
export function parseWith<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  value: unknown,
): SyncParse<S["Type"]> {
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
export function describeIssues(issues: readonly SyncIssue[]): string {
  const first = issues[0];
  if (!first) return "the record did not match the protocol";
  return first.path.length > 0 ? `${first.path}: ${first.message}` : first.message;
}

/**
 * Make one exported schema exact on its own.
 *
 * `parseWith` sets `onExcessProperty: "error"` at the boundary, but a consumer
 * that decodes an exported schema directly gets Effect's default, which strips an
 * undeclared field instead of refusing it. The previous `.strict()` objects
 * refused it, so the declared shape must too.
 *
 * Object-shaped schemas go through this; a scalar, enum or a union of them has no
 * keys of its own to refuse.
 */
export function strictSchema<S extends Schema.Constraint & { readonly DecodingServices: never }>(
  schema: S,
): S {
  const decode = SchemaParser.decodeUnknownEffect(schema);
  return Schema.declareConstructor<S["Type"], S["Encoded"], readonly [S]>()(
    [schema],
    () => (input, _ast, options) => decode(input, { ...options, onExcessProperty: "error" }),
  ) as unknown as S;
}
