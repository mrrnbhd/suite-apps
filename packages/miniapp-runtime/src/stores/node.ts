import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

import { Effect } from "effect";

import { NodeStoreError } from "../errors.js";
import type { SyncStoreFiles } from "./port.js";

/**
 * The Node implementation of the store port, rooted at an app's data directory.
 *
 * A write goes through a temporary sibling and is renamed over the target, with mode 0600:
 * half a group is not a group, and a private key is not shared with the account's other
 * users. This is the path both Electron superapps already used, kept byte-for-byte in layout.
 *
 * The core is three Effects with `NodeStoreError` on the error track. `createNodeStoreFiles`
 * is the `Promise` edge over them, because `SyncStoreFiles` is the seam a miniapp also
 * implements and the store factory takes that shape; converting the port to Effect is the
 * slice that converts the hosts, not this one.
 */
export function createNodeStoreFiles(dataDir: string): SyncStoreFiles {
  const files = nodeStoreFilesEffect(dataDir);
  return {
    read: (path) => Effect.runPromise(files.read(path)),
    write: (path, bytes) => Effect.runPromise(files.write(path, bytes)),
    remove: (path) => Effect.runPromise(files.remove(path)),
  };
}

/** The port as Effects; the form a main-process caller composes without a promise. */
export function nodeStoreFilesEffect(dataDir: string): {
  readonly read: (path: string) => Effect.Effect<Uint8Array | null, NodeStoreError>;
  readonly write: (path: string, bytes: Uint8Array) => Effect.Effect<void, NodeStoreError>;
  readonly remove: (path: string) => Effect.Effect<void, NodeStoreError>;
} {
  const absolute = (path: string): string => join(dataDir, path);

  return {
    /** A missing file is `null`; any other rejection is a failure the store reports. */
    read: (path) =>
      Effect.tryPromise({
        try: () => readFile(absolute(path)).then((bytes) => new Uint8Array(bytes)),
        catch: (cause) => new NodeStoreError("read", path, cause),
      }).pipe(
        Effect.catchTag("NodeStoreError", (failure) =>
          isMissing(failure.cause) ? Effect.succeed(null) : Effect.fail(failure),
        ),
      ),

    write: (path, bytes) =>
      Effect.tryPromise({
        try: () => writeAtomically(absolute(path), bytes),
        catch: (cause) => new NodeStoreError("write", path, cause),
      }),

    remove: (path) =>
      Effect.tryPromise({
        try: () => rm(absolute(path), { force: true }),
        catch: (cause) => new NodeStoreError("remove", path, cause),
      }),
  };
}

/**
 * A temporary sibling, written 0600, renamed over the target.
 *
 * The name is randomised so two overlapping writes cannot share a temp file, and a failed
 * write removes it rather than leaving a sibling the clear-on-damage path does not know about.
 * The flush comes before the rename: a crash must not leave the new name pointing at bytes the
 * filesystem has not written yet.
 */
function writeAtomically(target: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${target}.${randomUUID()}.tmp`;
  const discard = (): Promise<void> =>
    rm(temporary, { force: true }).then(
      () => undefined,
      () => undefined,
    );
  return mkdir(dirname(target), { recursive: true })
    .then(() => writeTemporary(temporary, bytes))
    .then(() => rename(temporary, target))
    .then(
      () => undefined,
      (cause) => discard().then(() => Promise.reject(cause)),
    );
}

/**
 * Write and flush a temporary file, closing the handle either way.
 *
 * The handle is closed on the failure path too, so a refused write does not leak a descriptor.
 * Chained rather than awaited: a new `async`/`await` here would add floor debt.
 */
function writeTemporary(path: string, bytes: Uint8Array): Promise<void> {
  return open(path, "wx", 0o600).then((handle) =>
    handle
      .writeFile(bytes)
      .then(() => handle.sync())
      .then(
        () => handle.close(),
        (cause) => handle.close().then(() => Promise.reject(cause)),
      ),
  );
}

/** Whether a rejection is a file that is simply not there. */
function isMissing(cause: unknown): boolean {
  return (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    (cause as { readonly code?: unknown }).code === "ENOENT"
  );
}
