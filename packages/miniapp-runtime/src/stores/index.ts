/**
 * The sync stores, as Effect at the core.
 *
 * `SyncStores` is the shape the miniapps already use: every method returns a `Promise`, and
 * each is a `runPromise` edge over the `…Effect` method beside it. The converted lifecycle
 * uses the Effect forms; converting the miniapp call sites is a separate slice.
 */
import { createSyncStoresFor, type SyncStores } from "./factory.js";
import { createNodeStoreFiles } from "./node.js";

export { createSyncStoresFor, type SyncStores } from "./factory.js";

export interface SyncStorePaths {
  readonly dataDir: string;
  readonly workspaceId: string;
}

/** The Electron superapps' stores: the shared layout over `node:fs`. */
export function createSyncStores(paths: SyncStorePaths): SyncStores {
  return createSyncStoresFor(createNodeStoreFiles(paths.dataDir), paths.workspaceId);
}
