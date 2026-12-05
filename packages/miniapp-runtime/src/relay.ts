import type { RelayWebSocketFactory } from "@suite/sync";

import {
  createSyncLifecycleCore,
  type OpenSyncWebSocket,
  type SyncLifecycle,
  type SyncLifecycleOptions,
} from "./core.js";

export {
  EchoRefused,
  type JoinRequestResult,
  type OpenSyncWebSocket,
  PIN_MALFORMED_MESSAGE,
  PIN_REQUIRED_MESSAGE,
  type PreparedJoin,
  type ReconnectPolicy,
  RelayPinError,
  type SyncIdentity,
  type SyncLifecycle,
  type SyncLifecycleOptions,
  type SyncStatus,
} from "./core.js";
export {
  createHostRelaySocketFactory,
  type HostRelaySocketOptions,
} from "./hostRelaySocket.js";
export type { ContactsStore } from "./stores/contacts.js";
export type { CursorStore } from "./stores/cursor.js";
export { createSyncStoresFor, type SyncStores } from "./stores/factory.js";
export type { GroupStore } from "./stores/group.js";
export type { PendingIdentity, PendingJoin, PendingStore } from "./stores/pending.js";
export { decodeStoreText, encodeStoreText, type SyncStoreFiles } from "./stores/port.js";
export type { RelayConfig, RelayConfigStore } from "./stores/relayConfig.js";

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
 */
export async function createRelaySyncLifecycle(
  options: RelaySyncLifecycleOptions,
): Promise<SyncLifecycle> {
  const { webSocketFor, ...rest } = options;
  return createSyncLifecycleCore(rest, webSocketFor);
}

/** A test seam, so a suite can hand the core a factory without a superapp. */
export function relaySocketFor(factory: RelayWebSocketFactory): OpenSyncWebSocket {
  return () => factory;
}
