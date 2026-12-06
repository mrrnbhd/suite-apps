import { Effect } from "effect";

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
 * a cursor or a pending join and start the workspace over, which is the one thing these files
 * exist to prevent. The caller decides whether to recover, but it decides knowingly.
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
 * wraps the whole method so a refusal from a validator, a codec or the library below arrives
 * as the one tagged failure the caller expects.
 */
export function asWriteFailure(
  store: SyncStoreName,
): <A>(self: Effect.Effect<A, unknown>) => Effect.Effect<A, SyncStoreError> {
  return (self) =>
    self.pipe(
      Effect.catchCause((cause) =>
        Effect.fail(
          new SyncStoreError(store, "write", cause, `The ${store} file could not be written.`),
        ),
      ),
    );
}
