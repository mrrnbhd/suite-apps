import { Result, Schema, SchemaIssue, SchemaParser } from "effect";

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
 * The sentence a record with a constrained key gives for a key that is not one.
 *
 * It is the sentence this contract always used. The struct-level default
 * ("Expected no excess property") describes a stray property; a record's key was
 * refused for its own shape, and saying so is more useful to a person.
 */
export const INVALID_RECORD_KEY = "Invalid key in record";

/**
 * Make one schema exact: a key the shape does not declare is refused, not dropped.
 *
 * **Why this exists.** Effect's decoder strips an undeclared key by default
 * (`onExcessProperty: "ignore"`). The document schemas this package publishes
 * used to be Zod `.strict()` objects, so an app decoding one directly got a
 * refusal for a stray key. Strictness therefore belongs to the schema, not to
 * one helper: a consumer reaching for the natural Effect equivalent of the old
 * `safeParse` (`Schema.decodeUnknownSync`, `decodeUnknownResult`, …) must get the
 * same answer as `parseWith`.
 *
 * **The rule, applied uniformly across this package.**
 *
 * - Every exported schema with an object shape (a struct, a record, or a union
 *   of them) is built through `strictSchema` or `strictRecord`.
 * - Every exported schema assembled from those (arrays, optional fields, unions)
 *   inherits the rule from its members, so it needs no wrapper of its own.
 * - A scalar or an enum schema stays the plain Effect schema: it has no keys to
 *   refuse.
 *
 * **How it works.** The wrapper decodes through the inner schema with
 * `onExcessProperty: "error"` forced on, so the option reaches every nested
 * object in the same parse and stays in force even when a caller supplies no
 * options of their own. The trade-off is that the returned schema keeps the
 * coding surface (its `Type` and `Encoded`, and composing it with `Schema.Array`,
 * `Schema.optional`, `Schema.Union` or a field) but not struct introspection such
 * as `.fields`: nothing in this package or its callers reads that.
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

/**
 * An exact record whose keys are constrained: a key outside the key schema is
 * refused with `INVALID_RECORD_KEY`, and a value must match the value schema.
 *
 * The key check is what makes a record strict. With the default settings a
 * record silently drops a key its key schema rejects; here that key is a refusal
 * at its own path, which is what the Zod `.record()` this replaced did.
 */
export function strictRecord<
  Key extends Schema.Record.Key & { readonly DecodingServices: never },
  Value extends Schema.Constraint & { readonly DecodingServices: never },
>(key: Key, value: Value): Schema.$Record<Key, Value> {
  return strictSchema(
    Schema.Record(key, value).annotate({ messageUnexpectedKey: INVALID_RECORD_KEY }),
  );
}

/**
 * The one place this package decodes an untrusted document.
 *
 * The exported schemas are exact on their own (see `strictSchema`); this helper
 * adds the two things a boundary needs on top of them: every failure is reported
 * rather than only the first, and the outcome is a value, not a thrown error.
 * Identical issues are reported once, so a union that refuses the same stray key
 * in two members does not say so twice.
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
  const seen = new Set<string>();
  const issues: ContractIssue[] = [];
  for (const issue of formatted.issues) {
    const entry = {
      path: (issue.path ?? []).map(String).join("."),
      message: issue.message,
    };
    const key = `${entry.path}\u0000${entry.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push(entry);
  }
  return { ok: false, issues };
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
