import { type DeviceGroup, decodeGroup, encodeGroup } from "@suite/sync";
import { Effect, Schema, SchemaIssue } from "effect";

/**
 * The schemas for every byte shape a sync store keeps.
 *
 * Each codec is bytes in, the domain value out, and the reverse for a write, so a store has
 * one decode and one encode and no hand-written predicate that can drift from its writer. A
 * file whose bytes do not decode is a `SyncStoreError` with `corrupt: true` at the store (see
 * `loadRecord`), never `null`: a truncated sync file must not be read as "nothing saved".
 * The one exception is the pending join, which `loadDisposableRecord` clears instead, and
 * `decisions.md` records why.
 *
 * The bytes themselves are not a Schema. A record decodes because its *text* is decoded by a
 * `Schema` exactly once, and the MLS group decodes through `@suite/sync`'s own codec, wrapped
 * here once in `Effect.try`. Routing the raw `Uint8Array` through `Schema.Uint8Array` would
 * also refuse a perfectly good array from another realm, which is exactly what a jsdom test
 * hands over.
 */
export interface BytesCodec<T> {
  decode(bytes: Uint8Array): Effect.Effect<T, Schema.SchemaError>;
  encode(value: T): Effect.Effect<Uint8Array, Schema.SchemaError>;
}

/**
 * One stored JSON record, as bytes.
 *
 * `pretty` keeps the multi-line shape the contacts and pending-join files have always used,
 * so an existing file is replaced rather than reformatted; every record ends with a newline.
 */
export function jsonRecord<
  S extends Schema.Constraint & {
    readonly DecodingServices: never;
    readonly EncodingServices: never;
  },
>(schema: S, options: { readonly pretty?: boolean } = {}): BytesCodec<S["Type"]> {
  const codec = Schema.fromJsonString(schema);
  const decodeJson = Schema.decodeUnknownEffect(codec);
  const encodeJson = Schema.encodeEffect(codec);
  const indent = options.pretty === true ? 2 : undefined;

  return {
    decode: (bytes) => decodeJson(new TextDecoder().decode(bytes)),
    encode: (value) =>
      encodeJson(value).pipe(
        Effect.map((json) =>
          new TextEncoder().encode(
            `${indent === undefined ? json : JSON.stringify(JSON.parse(json), null, indent)}\n`,
          ),
        ),
      ),
  };
}

/**
 * The MLS group state, through `@suite/sync`'s group codec.
 *
 * A group refusal is reported as one `SchemaError`, so every store decodes through the same
 * error type and the caller has one thing to need to know.
 */
export const groupRecord: BytesCodec<DeviceGroup> = {
  decode: (bytes) =>
    Effect.try({
      try: () => decodeGroup(bytes),
      catch: (cause) => new Schema.SchemaError(groupIssue("decode", cause)),
    }),
  encode: (group) =>
    Effect.try({
      try: () => encodeGroup(group),
      catch: (cause) => new Schema.SchemaError(groupIssue("encode", cause)),
    }),
};

function groupIssue(operation: "decode" | "encode", cause: unknown): SchemaIssue.InvalidValue {
  return new SchemaIssue.InvalidValue(
    {
      message:
        operation === "decode"
          ? "that is not a group state"
          : "that group state could not be serialized",
    },
    cause,
  );
}
