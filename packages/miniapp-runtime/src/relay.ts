import type { RelayWebSocketFactory } from "@suite/sync";
import { Effect } from "effect";

import {
  createSyncLifecycleCore,
  type OpenSyncWebSocket,
  type SyncLifecycle,
  type SyncLifecycleEffect,
  type SyncLifecycleOptions,
} from "./core.js";
import type { SyncStoreError } from "./errors.js";

export {
  DeviceRemoved,
  EchoRefused,
  EchoTimeout,
  type JoinRequestResult,
  type OpenSyncWebSocket,
  PIN_MALFORMED_MESSAGE,
  PIN_REQUIRED_MESSAGE,
  type PreparedJoin,
  type ReconnectPolicy,
  RelayClosed,
  RelayPinError,
  type SyncIdentity,
  type SyncLifecycle,
  type SyncLifecycleEffect,
  type SyncLifecycleOptions,
  type SyncStatus,
} from "./core.js";
export { SyncStoreError, type SyncStoreName } from "./errors.js";
export {
  createHostRelaySocketFactory,
  type HostRelaySocketOptions,
} from "./hostRelaySocket.js";
export type { ContactsStore, ContactsStoreEffect } from "./stores/contacts.js";
export type { CursorStore, CursorStoreEffect } from "./stores/cursor.js";
export { createSyncStoresFor, type SyncStores } from "./stores/factory.js";
export type { GroupStore, GroupStoreEffect } from "./stores/group.js";
export { groupMarkerPath, storePath, storePaths } from "./stores/paths.js";
export type {
  PendingIdentity,
  PendingJoin,
  PendingStore,
  PendingStoreEffect,
} from "./stores/pending.js";
export {
  decodeStoreText,
  encodeStoreText,
  type SyncStoreFiles,
} from "./stores/port.js";
export type {
  RelayConfig,
  RelayConfigStore,
  RelayConfigStoreEffect,
} from "./stores/relayConfig.js";

export interface RelaySyncLifecycleOptions extends SyncLifecycleOptions {
  /**
   * How to open a socket for a given certificate pin.
   *
   * A miniapp does not open the socket itself: its superapp does, and hands back a connection that
   * forwards opaque bytes. The miniapp's adapter turns that into the WebSocket shape the relay
   * client expects. A `null` fingerprint means a plaintext loopback relay.
   */
  readonly webSocketFor: OpenSyncWebSocket;
}

/**
 * The renderer lifecycle: the shared core with a caller-supplied socket.
 *
 * This entry imports no `node:` module. It is the one a miniapp uses, because a miniapp has no
 * filesystem, no TLS stack and no certificate to hash — only the superapp's relay service.
 *
 * The `Promise` form is the one the three miniapps call. `createRelaySyncLifecycleEffect` is
 * the same core with `SyncStoreError` on the error track, for a caller that composes.
 */
export function createRelaySyncLifecycle(
  options: RelaySyncLifecycleOptions,
): Promise<SyncLifecycle & SyncLifecycleEffect> {
  return Effect.runPromise(createRelaySyncLifecycleEffect(options));
}

export function createRelaySyncLifecycleEffect(
  options: RelaySyncLifecycleOptions,
): Effect.Effect<SyncLifecycle & SyncLifecycleEffect, SyncStoreError> {
  const { webSocketFor, ...rest } = options;
  return createSyncLifecycleCore(rest, webSocketFor);
}

/** A test seam, so a suite can hand the core a factory without a superapp. */
export function relaySocketFor(factory: RelayWebSocketFactory): OpenSyncWebSocket {
  return () => factory;
}

/** Re-export the store types the relay entry has always exposed. */
export type { SyncStores as RelayStores } from "./stores/factory.js";
