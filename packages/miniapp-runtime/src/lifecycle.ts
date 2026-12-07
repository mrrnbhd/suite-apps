import { createNodeWebSocketFactory } from "@suite/sync/node";
import { Effect } from "effect";

import {
  createSyncLifecycleCore,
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

/**
 * The Electron superapp's lifecycle: a Node socket that pins the relay certificate.
 *
 * The shared core owns the group, cursor, queue and reconnect policy. This wrapper supplies
 * the one thing a renderer cannot: a TLS connection whose peer certificate can be hashed and
 * compared before a frame is sent. A miniapp supplies its own through `@suite/miniapp-runtime/relay`
 * because the superapp, not the miniapp, owns the socket.
 *
 * The `Promise` form is the one the Electron superapps call; `createSyncLifecycleEffect` is
 * the same core with `SyncStoreError` on the error track.
 */
export function createSyncLifecycle(
  options: SyncLifecycleOptions,
): Promise<SyncLifecycle & SyncLifecycleEffect> {
  return Effect.runPromise(createSyncLifecycleEffect(options));
}

export function createSyncLifecycleEffect(
  options: SyncLifecycleOptions,
): Effect.Effect<SyncLifecycle & SyncLifecycleEffect, SyncStoreError> {
  return createSyncLifecycleCore(options, (fingerprint) =>
    fingerprint === null
      ? createNodeWebSocketFactory()
      : createNodeWebSocketFactory({ fingerprint }),
  );
}
