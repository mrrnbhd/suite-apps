import { generateKeyPairSync, sign } from "node:crypto";
import { encodeBase64, RELAY_PROTOCOL_VERSION, type RelayWebSocket } from "@suite/sync";
import {
  PIN_MALFORMED_MESSAGE as NODE_PIN_MALFORMED,
  PIN_REQUIRED_MESSAGE as NODE_PIN_REQUIRED,
} from "@suite/sync/node";
import { describe, expect, it, vi } from "vitest";

import { PIN_MALFORMED_MESSAGE, PIN_REQUIRED_MESSAGE } from "./core.js";
import { createRelaySyncLifecycle, relaySocketFor } from "./relay.js";
import { createSyncStoresFor } from "./stores/index.js";
import type { SyncStoreFiles } from "./stores/port.js";

describe("the renderer sync entry", () => {
  it("keeps the Node pin sentences word for word", () => {
    // The core has no `node:` import, so the two lines a person reads are copied. A drift
    // would make the same certificate problem read two ways depending on the superapp.
    expect(PIN_REQUIRED_MESSAGE).toBe(NODE_PIN_REQUIRED);
    expect(PIN_MALFORMED_MESSAGE).toBe(NODE_PIN_MALFORMED);
  });

  it("hands the core a factory for the caller's socket, whatever the pin", () => {
    const socket = { send: () => undefined, close: () => undefined } as unknown as RelayWebSocket;
    const open = relaySocketFor(() => socket);
    expect(open(null)("ws://127.0.0.1:8787/sync")).toBe(socket);
    expect(open("AB".repeat(32))("wss://relay.example/sync")).toBe(socket);
  });
});

/** The bytes of a sync store, in memory. */
function memoryFiles(): SyncStoreFiles {
  const map = new Map<string, Uint8Array>();
  return {
    async read(path) {
      const bytes = map.get(path);
      return bytes === undefined ? null : new Uint8Array(bytes);
    },
    async write(path, bytes) {
      map.set(path, new Uint8Array(bytes));
    },
    async remove(path) {
      map.delete(path);
    },
  };
}

/** A device key the lifecycle can sign with. */
function identity() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(12);
  return {
    deviceId: [...raw].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
    publicKey: encodeBase64(raw),
    sign: (payload: Uint8Array | string) =>
      sign(null, Buffer.from(payload), privateKey).toString("base64"),
  };
}

/** A socket that records what the lifecycle sends and lets the test emit a greeting. */
function fakeSocket() {
  const listeners: {
    open: Array<() => void>;
    message: Array<(event: { data: unknown }) => void>;
    close: Array<() => void>;
    error: Array<(event: { error?: Error }) => void>;
  } = { open: [], message: [], close: [], error: [] };
  const socket: RelayWebSocket = {
    send: () => undefined,
    close: () => undefined,
    addEventListener(type: string, listener: never) {
      listeners[type as keyof typeof listeners].push(listener as never);
      if (type === "open") queueMicrotask(() => (listener as () => void)());
    },
  };
  return {
    socket,
    open() {
      for (const listener of listeners.open) listener();
    },
    emit(message: unknown) {
      for (const listener of listeners.message) listener({ data: JSON.stringify(message) });
    },
  };
}

describe("a catch-up behind the relay's retention", () => {
  it("reports the missing frame instead of pretending the workspace is current", async () => {
    const files = memoryFiles();
    const workspaceId = "a".repeat(64);
    const stores = createSyncStoresFor(files, workspaceId);
    // This device applied frame 0 before the relay dropped the frames it still needs.
    await stores.cursor.save(0);
    const host = fakeSocket();
    const gaps: Array<{ missingFrom: number; oldestIndex: number }> = [];
    const lifecycle = await createRelaySyncLifecycle({
      stores,
      workspaceId,
      deviceName: "a test device",
      identity,
      catchUpOn: "joined",
      webSocketFor: () => () => host.socket,
      onGap: (gap) => gaps.push(gap),
    });
    await lifecycle.connect("ws://127.0.0.1:8787/sync");
    host.emit({
      type: "joined",
      protocolVersion: RELAY_PROTOCOL_VERSION,
      workspaceId,
      newestEpoch: 3,
      frames: 5,
      oldestIndex: 5,
      members: [],
    });
    await vi.waitFor(() => expect(lifecycle.status().state).toBe("syncing"));
    await vi.waitFor(() => expect(gaps).toEqual([{ missingFrom: 1, oldestIndex: 5 }]));
    await lifecycle.disconnect();
  }, 15_000);
});
