import type { DeviceGroup } from "@suite/sync";
import { Effect } from "effect";

import { SyncStoreError } from "../errors.js";
import { groupRecord } from "./codecs.js";
import { groupMarkerPath, storePath } from "./paths.js";
import type { SyncStoreFiles } from "./port.js";
import { encodeRecord, loadRecord, readRecord, writeRecord } from "./record.js";

/**
 * A device's MLS group state, per workspace, on disk beside the workspace.
 *
 * Losing this file is losing the ability to read the workspace: the group secret it holds
 * cannot be derived again from anything else this app has. The port writes it through a
 * temporary file — a half-written group is not a group — and replaces by a rename so a crash
 * leaves the previous one intact.
 *
 * A group file this build cannot decode fails with a `SyncStoreError` (`corrupt: true`) rather
 * than reading as an empty workspace: `null` means the file is absent, which every caller treats
 * as a first run. The bytes are left untouched, so a newer build can still open it.
 */
export interface GroupStore {
  load(): Promise<DeviceGroup | null>;
  save(group: DeviceGroup): Promise<void>;
  /** Whether this device started the group, rather than being added to it. */
  isOwned(): Promise<boolean>;
  markOwned(): Promise<void>;
}

export interface GroupStoreEffect {
  loadEffect(): Effect.Effect<DeviceGroup | null, SyncStoreError>;
  saveEffect(group: DeviceGroup): Effect.Effect<void, SyncStoreError>;
  isOwnedEffect(): Effect.Effect<boolean, SyncStoreError>;
  markOwnedEffect(): Effect.Effect<void, SyncStoreError>;
}

export function createGroupStore(
  files: SyncStoreFiles,
  workspaceId: string,
): GroupStore & GroupStoreEffect {
  const target = storePath("group", workspaceId);
  const marker = groupMarkerPath(workspaceId);
  const ownership = new TextEncoder().encode("owned\n");

  const loadEffect = (): Effect.Effect<DeviceGroup | null, SyncStoreError> =>
    loadRecord(files, "group", target, groupRecord);

  const saveEffect = (group: DeviceGroup): Effect.Effect<void, SyncStoreError> =>
    // Deferred, so an encoder that refuses this group rejects the caller's promise rather
    // than throwing from the call that built it.
    Effect.suspend(() => encodeRecord(groupRecord, group)).pipe(
      Effect.flatMap((bytes) => writeRecord(files, "group", target, bytes)),
      Effect.catchCause((cause) =>
        Effect.fail(
          new SyncStoreError("group", "write", cause, "The group file could not be written."),
        ),
      ),
    );

  /**
   * It decides one thing: who may claim ownership when the relay has no owner on record.
   *
   * A device that was let in must never be able to make that claim, whatever the relay has
   * forgotten, so the answer is written once at creation and read back from disk.
   */
  const isOwnedEffect = (): Effect.Effect<boolean, SyncStoreError> =>
    readRecord(files, "group", marker).pipe(Effect.map((bytes) => bytes !== null));

  const markOwnedEffect = (): Effect.Effect<void, SyncStoreError> =>
    writeRecord(files, "group", marker, ownership);

  return {
    load: () => Effect.runPromise(loadEffect()),
    save: (group) => Effect.runPromise(saveEffect(group)),
    isOwned: () => Effect.runPromise(isOwnedEffect()),
    markOwned: () => Effect.runPromise(markOwnedEffect()),
    loadEffect,
    saveEffect,
    isOwnedEffect,
    markOwnedEffect,
  };
}
