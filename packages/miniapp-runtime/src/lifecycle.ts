import { createNodeWebSocketFactory } from "@suite/sync/node";

import { createSyncLifecycleCore, type SyncLifecycle, type SyncLifecycleOptions } from "./core.js";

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

/**
 * The Electron superapp's lifecycle: a Node socket that pins the relay certificate.
 *
 * The shared core owns the group, cursor, queue and reconnect policy. This wrapper supplies
 * the one thing a renderer cannot: a TLS connection whose peer certificate can be hashed and
 * compared before a frame is sent. A miniapp supplies its own through `@suite/miniapp-runtime/relay`
 * because the superapp, not the miniapp, owns the socket.
 */
export async function createSyncLifecycle(options: SyncLifecycleOptions): Promise<SyncLifecycle> {
  return createSyncLifecycleCore(options, (fingerprint) =>
    fingerprint === null
      ? createNodeWebSocketFactory()
      : createNodeWebSocketFactory({ fingerprint }),
  );
}
