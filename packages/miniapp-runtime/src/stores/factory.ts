import { type ContactsStore, type ContactsStoreEffect, createContactsStore } from "./contacts.js";
import { type CursorStore, type CursorStoreEffect, createCursorStore } from "./cursor.js";
import { createGroupStore, type GroupStore, type GroupStoreEffect } from "./group.js";
import { createPendingStore, type PendingStore, type PendingStoreEffect } from "./pending.js";
import type { SyncStoreFiles } from "./port.js";
import {
  createRelayConfigStore,
  type RelayConfigStore,
  type RelayConfigStoreEffect,
} from "./relayConfig.js";

/**
 * Every store one app keeps for one workspace, over any byte port.
 *
 * The app injects the port and its own root; the layout is the same one both desktop apps
 * already use (`sync/groups`, `sync/relays`, `sync/cursors`, `sync/pending`,
 * `sync/contacts.json`), so an existing workspace opens exactly where it did before. Contacts
 * stay in the app's own root: sharing the mechanics is not sharing the trust decision.
 *
 * Every store carries both shapes: the `Promise` methods the miniapps already await, and an
 * `…Effect` method beside each one whose failure is `SyncStoreError`. The core lifecycle uses
 * the Effect forms; converting the miniapp call sites is their own slice.
 *
 * This module imports no `node:` module. The Electron superapps add `createSyncStores` next door.
 */
export interface SyncStores {
  readonly group: GroupStore & GroupStoreEffect;
  readonly relay: RelayConfigStore & RelayConfigStoreEffect;
  readonly cursor: CursorStore & CursorStoreEffect;
  readonly pending: PendingStore & PendingStoreEffect;
  readonly contacts: ContactsStore & ContactsStoreEffect;
}

export function createSyncStoresFor(files: SyncStoreFiles, workspaceId: string): SyncStores {
  return {
    group: createGroupStore(files, workspaceId),
    relay: createRelayConfigStore(files, workspaceId),
    cursor: createCursorStore(files, workspaceId),
    pending: createPendingStore(files, workspaceId),
    contacts: createContactsStore(files),
  };
}
