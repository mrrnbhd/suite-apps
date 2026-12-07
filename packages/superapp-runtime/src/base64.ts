import { Effect, Schema } from "effect";

/**
 * Bytes to text and back, for the one place the suite needs it: a snapshot
 * inside a JSON envelope.
 *
 * `btoa`/`atob` are global in Node 22 and in every browser, so this module has
 * no dependency and runs wherever an envelope is read. The chunking matters: a
 * `String.fromCharCode(...bytes)` over a multi-megabyte snapshot overflows the
 * argument limit and throws a stack error that reads like a corrupt file.
 *
 * `atob` is the one throwing call here, and it is wrapped once, in
 * `decodeBase64`. Everything else is total.
 */

const CHUNK_SIZE = 0x8000;

/** Base64 for a byte array, chunked so a large snapshot cannot blow the stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK_SIZE));
  }
  return btoa(binary);
}

/**
 * The one way `decodeBase64` fails: the text is not base64.
 *
 * Tagged and serialisable, so a caller can `catchTag` it like any other failure
 * rather than matching on a falsy return. It carries no sentence, because only
 * the caller knows what the value was meant to be.
 */
export class Base64DecodeFailure extends Schema.TaggedError<Base64DecodeFailure>()(
  "Base64DecodeFailure",
  { cause: Schema.optional(Schema.Defect()) },
) {}

/**
 * The decoded bytes, failing with `Base64DecodeFailure` when the text is not
 * base64 at all.
 *
 * An empty string is a legitimate empty payload and decodes to zero bytes; the
 * failure means the text is not base64, not that it decoded to nothing.
 */
export function decodeBase64(value: string): Effect.Effect<Uint8Array, Base64DecodeFailure> {
  return Effect.try({
    try: () => {
      const binary = atob(value);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      return bytes;
    },
    catch: (cause) => new Base64DecodeFailure({ cause }),
  });
}

/**
 * Bytes for a base64 string, or null when it is not base64 at all.
 *
 * The null-returning form is the one the envelope reader already branches on;
 * `decodeBase64` is the same decode with the failure on the error track.
 */
export function base64ToBytes(value: string): Uint8Array | null {
  return Effect.runSync(
    decodeBase64(value).pipe(Effect.catchTag("Base64DecodeFailure", () => Effect.succeed(null))),
  );
}
