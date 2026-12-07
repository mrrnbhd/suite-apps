import { Cause, Effect, Option, Schema } from "effect";

import { SyncStoreError, type SyncStoreName } from "../errors.js";
import type { BytesCodec } from "./codecs.js";
import type { SyncStoreFiles } from "./port.js";

/**
 * One stored record, read and written through the byte port.
 *
 * The port is `Promise`-shaped because a miniapp supplies it from its own `files` service;
 * this module is where those promises become Effects, exactly once per operation. Above it a
 * store is an Effect whose failure is `SyncStoreError`, and a decode is one codec.
 */

/** Read a record's bytes, or `null` when the file is absent. */
export function readRecord(
  files: SyncStoreFiles,
  store: SyncStoreName,
  path: string,
): Effect.Effect<Uint8Array | null, SyncStoreError> {
  return Effect.tryPromise({
    try: () => files.read(path),
    catch: (cause) => new SyncStoreError(store, "read", cause),
  });
}

/** Replace a record's bytes. The port owns atomicity and parent directories. */
export function writeRecord(
  files: SyncStoreFiles,
  store: SyncStoreName,
  path: string,
  bytes: Uint8Array,
): Effect.Effect<void, SyncStoreError> {
  return Effect.tryPromise({
    try: () => files.write(path, bytes),
    catch: (cause) => new SyncStoreError(store, "write", cause),
  });
}

/** Remove a record. A file that is already gone is not a failure. */
export function removeRecord(
  files: SyncStoreFiles,
  store: SyncStoreName,
  path: string,
): Effect.Effect<void, SyncStoreError> {
  return Effect.tryPromise({
    try: () => files.remove(path),
    catch: (cause) => new SyncStoreError(store, "remove", cause),
  });
}

/**
 * Read and decode one record: `null` only when the file does not exist.
 *
 * The two outcomes are deliberately different. An absent file is "nothing saved", which every
 * store treats as a first run. A file that exists but does not decode is damage, and it is a
 * `SyncStoreError` — never `null`. Reading damage as a first run would silently drop a group,
 * a cursor or the contact list and start the workspace over, which is the one thing these files
 * exist to prevent. The caller decides whether to recover, but it decides knowingly.
 * `loadDisposableRecord` below is the one caller-chosen exception, and it says why.
 *
 * `corrupt` says which of the two failures it is, so a caller can tell damage that clearing a
 * record would fix from an I/O error that clearing it would not.
 *
 * A rejected read is the same failure for the same reason: a store that read an I/O error as
 * "empty" would make a lost group look like a new workspace.
 */
export function loadRecord<T>(
  files: SyncStoreFiles,
  store: SyncStoreName,
  path: string,
  codec: BytesCodec<T>,
): Effect.Effect<T | null, SyncStoreError> {
  return readRecord(files, store, path).pipe(
    Effect.flatMap((bytes) =>
      bytes === null
        ? Effect.succeed(null)
        : codec
            .decode(bytes)
            .pipe(
              Effect.mapError(
                (cause) =>
                  new SyncStoreError(
                    store,
                    "read",
                    cause,
                    `The ${store} file exists but could not be understood.`,
                    true,
                  ),
              ),
            ),
    ),
  );
}

/**
 * Read and decode one record, where damage is tolerated by clearing it.
 *
 * The pending join is the only record that may use this, and the choice is deliberate: it is
 * the most disposable record in the set. Losing it means asking for a new invitation, which
 * starts over. Refusing to build the lifecycle over it means every device with an invitation
 * in flight stops syncing — a key-package encoding change, or one truncated file, would take
 * sync down for the whole app rather than for one person's unfinished join.
 *
 * The other four stores stay strict because damage there loses membership, position, identity
 * or the contact list: the silent drop the rule exists to prevent. Here the damage is cleared
 * and reported as `null`, which is exactly what "no join is pending" means to every caller.
 */
export function loadDisposableRecord<T>(
  files: SyncStoreFiles,
  store: SyncStoreName,
  path: string,
  codec: BytesCodec<T>,
): Effect.Effect<T | null, SyncStoreError> {
  return readRecord(files, store, path).pipe(
    Effect.flatMap((bytes) =>
      bytes === null
        ? Effect.succeed(null)
        : codec.decode(bytes).pipe(
            Effect.matchEffect({
              onFailure: () => removeRecord(files, store, path).pipe(Effect.as(null)),
              onSuccess: (value) => Effect.succeed(value),
            }),
          ),
    ),
  );
}

/** Encode a value through its codec; a value this build could not have built is a defect. */
export function encodeRecord<T>(codec: BytesCodec<T>, value: T): Effect.Effect<Uint8Array> {
  return codec.encode(value).pipe(Effect.catchCause((cause) => Effect.die(cause)));
}

/**
 * Report anything a write throws as this store's `SyncStoreError`.
 *
 * A `Promise`-returning store method is a `runPromise` edge, and a throw that escapes while
 * the Effect is being *built* would reject nobody: the caller's `catch` never runs and the
 * exception escapes the bridge. Work is therefore deferred with `Effect.suspend`, and this
 * wraps the whole method so a refusal from a codec or the library below arrives as the one
 * tagged failure the caller expects.
 *
 * It deliberately does *not* rewrite a message: a validator's refusal is built where the rule
 * is known, and relabelling it here is how a mistyped friend code became "The contacts file
 * could not be written." A store that validates its input fails with its own sentence and this
 * leaves it alone; only a cause with no tagged failure of its own gets the file's sentence.
 */
export function asWriteFailure(
  store: SyncStoreName,
): <A>(self: Effect.Effect<A, unknown>) => Effect.Effect<A, SyncStoreError> {
  return (self) =>
    self.pipe(
      Effect.catchCause((cause) => {
        // A cancelled fiber is not a write refusal: re-fail the interrupt so a timeout or a
        // race still cancels instead of turning cancellation into a stored error.
        if (Cause.hasInterruptsOnly(cause)) {
          return Effect.failCause(cause as Cause.Cause<never>);
        }
        const said = Cause.findErrorOption(cause);
        // Match the tagged shape rather than an instance: a value from another realm fails
        // `instanceof`, which is why the codecs avoid it too.
        if (Option.isSome(said) && Schema.is(SyncStoreError)(said.value)) {
          return Effect.fail(said.value);
        }
        return Effect.fail(
          new SyncStoreError(store, "write", cause, `The ${store} file could not be written.`),
        );
      }),
    );
}
