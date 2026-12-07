import type { SyncStoreName } from "../errors.js";
import { SYNC_STORE_ROOT } from "./port.js";

/**
 * Where each sync record lives, in one place.
 *
 * The layout is the one both desktop apps already use, so an existing workspace opens where
 * it did before. It matters for one more reason now: a damaged record can be cleared from the
 * app, and clearing it means naming the same path a store writes. Two copies of a layout
 * would drift, and the copy that drifted would delete the wrong file.
 */
export function storePath(store: SyncStoreName, workspaceId: string): string {
  switch (store) {
    case "group":
      return `${SYNC_STORE_ROOT}/groups/${workspaceId}.mls`;
    case "cursor":
      return `${SYNC_STORE_ROOT}/cursors/${workspaceId}.json`;
    case "pending":
      return `${SYNC_STORE_ROOT}/pending/${workspaceId}.json`;
    case "relay":
      return `${SYNC_STORE_ROOT}/relays/${workspaceId}.json`;
    case "contacts":
      // Contacts are the installation's, not the workspace's: one list serves every workspace
      // this app holds, which is why it has no id in its name.
      return `${SYNC_STORE_ROOT}/contacts.json`;
  }
}

/**
 * The ownership marker beside a group.
 *
 * It has never carried the group's `.mls` suffix: an installation that was shared before this
 * module named the path has `<workspaceId>.owner`, and reading anywhere else would report a
 * device that joined a group as its owner. Keep the historical name so an upgrade keeps the
 * answer that was written at creation.
 */
export function groupMarkerPath(workspaceId: string): string {
  return `${SYNC_STORE_ROOT}/groups/${workspaceId}.owner`;
}

/**
 * Every file one record owns, for a caller that is about to delete it.
 *
 * The group has a second file beside it: the marker that says this device started the group,
 * and so may claim ownership when the relay has none. Clearing the group and leaving the marker
 * would let this device claim a group somebody else created — the marker answers a question
 * about a group that no longer exists. They go together or not at all.
 */
export function storePaths(store: SyncStoreName, workspaceId: string): readonly string[] {
  if (store !== "group") return [storePath(store, workspaceId)];
  return [storePath("group", workspaceId), groupMarkerPath(workspaceId)];
}
