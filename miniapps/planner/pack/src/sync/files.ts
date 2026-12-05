import { Effect } from "effect";
import type { FilesService } from "@suite/miniapp-runtime";
import type { SyncStoreFiles } from "@suite/miniapp-runtime/relay";

import { PlannerSyncError, describeCause } from "./errors";

/**
 * The pack's sync files, in its own scoped `files` root.
 *
 * The shared stores write relative paths; the superapp owns atomicity, parents and
 * the root, so a group, a cursor, a relay pin and a pending join are small files
 * there rather than `localStorage`. A missing file is `null`; any other read
 * failure is a real failure and travels up, because a store that treated an I/O
 * error as "nothing saved" would make a lost group look like a new one.
 *
 * The root the host grants is per miniapp and already namespaced, so no path here
 * leaves it. A workspace is only a key inside the root, never a directory walk.
 */
export function packStoreFiles(files: FilesService): SyncStoreFiles {
  return {
    read: (path) =>
      files.stat(path).then((entry) => (entry === null ? null : files.read(path))),
    write: (path, bytes) =>
      files.write(path, bytes, { atomic: true }).then(() => undefined),
    remove: (path) => files.remove(path).then(() => undefined, () => undefined),
  };
}

function isFilesService(files: Partial<FilesService> | null | undefined): files is FilesService {
  return (
    files !== null &&
    files !== undefined &&
    typeof files.read === "function" &&
    typeof files.write === "function" &&
    typeof files.stat === "function"
  );
}

/** The port, or the sentence a host without a files root gets instead of a crash. */
export function requireSyncFiles(
  files: Partial<FilesService> | null | undefined,
): Effect.Effect<SyncStoreFiles, PlannerSyncError> {
  if (!isFilesService(files)) {
    return Effect.fail(
      new PlannerSyncError({
        message: "This host gives Planner no files root, so sync state cannot be stored.",
      }),
    );
  }
  return Effect.succeed(packStoreFiles(files));
}

/** Read one file for a migration, mapping a missing one and an I/O error apart. */
export function readOptional(
  files: SyncStoreFiles,
  path: string,
): Effect.Effect<Uint8Array | null, PlannerSyncError> {
  return Effect.tryPromise({
    try: () => files.read(path),
    catch: (cause) => new PlannerSyncError({ message: describeCause(cause) }),
  });
}

/**
 * Adopt the per-workspace sync files the earlier Planner pack wrote.
 *
 * The previous layout kept everything under `sync/workspaces/<id>/`; the shared
 * stores key the same records as `sync/groups/<id>.mls`, `sync/relays/<id>.json`,
 * `sync/cursors/<id>.json` and `sync/pending/<id>.json`. The bytes and their
 * formats are identical, so a device that was already sharing a workspace keeps
 * its group, pin and cursor across the upgrade instead of needing a new invite.
 * Nothing is removed: the legacy file stays readable if a build rolls back.
 */
export function adoptLegacySyncState(
  files: SyncStoreFiles,
  workspaceId: string,
): Effect.Effect<void, PlannerSyncError> {
  const legacy = `sync/workspaces/${workspaceId}`;
  const pairs: ReadonlyArray<readonly [string, string]> = [
    [`${legacy}/group.mls`, `sync/groups/${workspaceId}.mls`],
    [`${legacy}/group.owner`, `sync/groups/${workspaceId}.owner`],
    [`${legacy}/relay.json`, `sync/relays/${workspaceId}.json`],
    [`${legacy}/cursor.json`, `sync/cursors/${workspaceId}.json`],
    [`${legacy}/pending.json`, `sync/pending/${workspaceId}.json`],
  ];
  const copy = (source: string, target: string): Effect.Effect<void, PlannerSyncError> =>
    Effect.gen(function* () {
      const existing = yield* readOptional(files, target);
      if (existing !== null) return;
      const previous = yield* readOptional(files, source);
      if (previous === null) return;
      yield* Effect.tryPromise({
        try: () => files.write(target, previous),
        catch: (cause) => new PlannerSyncError({ message: describeCause(cause) }),
      });
    });
  return Effect.forEach(pairs, ([source, target]) => copy(source, target), {
    discard: true,
    concurrency: 1,
  });
}
