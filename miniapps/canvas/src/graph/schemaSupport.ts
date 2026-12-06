import { Effect, Result, Schema, SchemaParser } from "effect";

/**
 * The decoding boundary Canvas's document shares with every record in it.
 *
 * The graph is a pure core: it reads a stored record — a Loro map, a JSON
 * envelope, a template row — as `unknown` and turns it into a typed value
 * exactly once, here. Everything downstream works with the parsed type, so a
 * field is never re-checked and a writer never has to guess.
 *
 * Three helpers, because the call sites need three answers:
 *
 * - `decode` throws on a shape that cannot be accepted, for the writer's own
 *   invariants (a card it just built) where a refusal is a defect, not input.
 * - `accepts` answers yes/no, for a reader that repairs rather than refuses a
 *   stored record.
 * - `decodeResult` carries the failure as a value, for the document boundary
 *   that has to name why a file would not open.
 *
 * `exact` is the fourth, and it is a property of the schemas rather than a way
 * to call them: every exported object schema is passed through it, so a caller
 * that reaches for `decode`/`decodeUnknownSync` directly gets a refusal for an
 * undeclared key instead of a silent strip. Strictness lives in the schema, not
 * in this helper — the third port in a row (#649, #653, this one) left it in a
 * helper and shipped a schema that accepted a stray field.
 */

/**
 * Make an object schema exact: a key it does not declare is refused, not dropped.
 *
 * Effect's decoder strips an undeclared key by default
 * (`onExcessProperty: "ignore"`). Every object schema this module exports used to
 * be a Zod `.strict()` object, so a document with a stray field was refused;
 * leaving the default would quietly accept one, which is how a newer document's
 * field survives a decode into an older shape without anybody noticing.
 *
 * The wrapper decodes through the inner schema with `onExcessProperty: "error"`
 * forced on, so the rule reaches every nested object in the same parse even when
 * a caller passes no options. It keeps the schema's `Type` and `Encoded` and its
 * `.fields`, which the graph reads to build a schema from another's field
 * (`model.ts`); it does not keep other struct introspection, and nothing here
 * uses it.
 */
export function exact<S extends Schema.Constraint>(schema: S): S {
  const decode = SchemaParser.decodeUnknownEffect(schema);
  const wrapped = Schema.declareConstructor<S["Type"], S["Encoded"], readonly [S]>()(
    [schema as S],
    // The graph's schemas decode synchronously, so their services are `never` in
    // practice; the cast lets a schema built from `Schema.suspend` (whose
    // `DecodingServices` widens to `unknown`) still be wrapped without losing its
    // decoded type, which is the whole point of the constraint being loose here.
    () => (input, _ast, options) =>
      decode(input, { ...options, onExcessProperty: "error" }) as never,
  );
  const withFields = Object.assign(wrapped, {
    fields: (schema as { fields?: unknown }).fields,
  });
  return withFields as unknown as S;
}

/** A type with `readonly` stripped, so the graph's working values stay mutable. */
export type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

/** The decoded, mutable type of a schema. */
export type Parsed<S extends Schema.Constraint> = Mutable<Schema.Schema.Type<S>>;

/**
 * Decode a value the caller already trusts the shape of.
 *
 * A throw here is a program defect — the writer built the value it is about to
 * store — so it is deliberately the one throwing door in the core. An untrusted
 * boundary uses `decodeResult` or `accepts` instead.
 */
export function decode<S extends Schema.Constraint>(schema: S, value: unknown): Parsed<S> {
  return Schema.decodeUnknownSync(schema as unknown as Schema.ConstraintDecoder<unknown>)(
    value,
  ) as Parsed<S>;
}

/** Decode an untrusted value as a `Result`, so the caller can name the failure. */
export function decodeResult<S extends Schema.Constraint>(
  schema: S,
  value: unknown,
): Result.Result<Parsed<S>, Schema.SchemaError> {
  const result = Schema.decodeUnknownResult(schema as unknown as Schema.ConstraintDecoder<unknown>)(
    value,
  );
  return Result.isSuccess(result)
    ? Result.succeed(result.success as Parsed<S>)
    : Result.fail(result.failure);
}

/** Whether an untrusted value is this shape; a reader that repairs asks this. */
export function accepts<S extends Schema.Constraint>(schema: S, value: unknown): boolean {
  return Result.isSuccess(decodeResult(schema, value));
}

/** Whether an untrusted value is this shape, keeping the parsed value when it is. */
export function parse<S extends Schema.Constraint>(
  schema: S,
  value: unknown,
): Parsed<S> | undefined {
  const result = decodeResult(schema, value);
  return Result.isSuccess(result) ? result.success : undefined;
}

/**
 * A key that may be absent at the decoding boundary and is decoded with a
 * default, so the schema's output type has the field every time.
 *
 * `Schema.optionalKey` is exact-optional (a key that is absent but never
 * `undefined`); document records are written by older builds that can carry an
 * explicit `null` where a value is absent, which is why the default form is the
 * one this file reaches for most.
 */
export const withDefault = <S extends Schema.Constraint>(schema: S, value: S["Encoded"]) =>
  Schema.withDecodingDefault<S>(Effect.succeed(value))(schema);

/** A finite number: a coordinate no `NaN` or `Infinity` can reach. */
export const finite = Schema.Finite;

/** A non-negative integer, the timestamp and ordering shape every record uses. */
export const nonNegativeInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

/** A positive integer, for a count or a version. */
export const positiveInt = Schema.Int.check(Schema.isGreaterThan(0));

/** A non-empty string, the id and label shape every record uses. */
export const nonEmpty = Schema.String.check(Schema.isMinLength(1));

/** A number in `0..1`, the fraction shape connectors and label offsets use. */
export const fraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));
