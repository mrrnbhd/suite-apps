import { RELAY_PROTOCOL_VERSION, type RelayWebSocket } from "@suite/sync";
import { Effect, Fiber } from "effect";
import { describe, expect, it } from "vitest";

import {
  createSyncLifecycleCore,
  EchoRefused,
  EchoTimeout,
  type OpenSyncWebSocket,
  RelayPinError,
} from "./core.js";
import { SyncStoreError } from "./errors.js";
import { createSyncStoresFor } from "./stores/factory.js";
import type { SyncStoreFiles } from "./stores/port.js";

/**
 * Waiting for the relay to number a frame, as a typed refusal.
 *
 * A revoke sends a commit and waits for the relay's numbered echo; every way that wait can end
 * used to be a plain `Error`, so a caller could only match on a message. These prove the
 * outcomes are now values on their own error track while the `Promise` edge a miniapp calls
 * still rejects with the same object.
 */

const workspaceId = "a".repeat(64);
/** Short, so a test that expects a timeout does not wait the production ten seconds. */
const echoTimeoutMs = 100;

function memoryFiles(): SyncStoreFiles {
  const map = new Map<string, Uint8Array>();
  return {
    read: (path) => Promise.resolve(map.get(path) ?? null),
    write: (path, bytes) => {
      map.set(path, new Uint8Array(bytes));
      return Promise.resolve();
    },
    remove: (path) => {
      map.delete(path);
      return Promise.resolve();
    },
  };
}

/** The same port, with one record already on disk, so a test can seed a damaged file. */
function seeded(damaged: Readonly<Record<string, string>>): SyncStoreFiles {
  const files = memoryFiles();
  const write = files.write;
  for (const [path, text] of Object.entries(damaged)) {
    void write(path, new TextEncoder().encode(text));
  }
  return files;
}

/** Build the lifecycle over a port, keeping the failure rather than throwing it. */
function build(
  files: SyncStoreFiles,
): Effect.Effect<{ readonly ok: true } | { readonly ok: false; readonly error: unknown }, never> {
  return createSyncLifecycleCore(
    {
      stores: createSyncStoresFor(files, workspaceId),
      workspaceId,
      deviceName: "this laptop",
      identity: () => ({ deviceId: "b".repeat(64), publicKey: "cHVibGlj", sign: () => "sig" }),
      reconnect: null,
      echoTimeoutMs,
    },
    () => () => joinedSocket().socket,
  ).pipe(
    Effect.match({
      onSuccess: () => ({ ok: true }) as const,
      onFailure: (error: SyncStoreError) => ({ ok: false, error }) as const,
    }),
  );
}

/** A socket the test drives: it answers the client's `join` and delivers host messages. */
function joinedSocket(): {
  readonly socket: RelayWebSocket;
  emit(message: unknown): void;
} {
  const message: Array<(event: { data: unknown }) => void> = [];
  const close: Array<() => void> = [];

  const socket: RelayWebSocket = {
    send() {
      // The client announces itself on `open`; a test's host has nothing to answer.
    },
    close() {
      for (const listener of close) listener();
    },
    addEventListener(type: string, listener: never) {
      if (type === "open") {
        // The client subscribes after the socket exists, so the connection is announced on
        // the turn after the listener arrives, never before it.
        queueMicrotask(() => (listener as () => void)());
      }
      if (type === "message") message.push(listener as (event: { data: unknown }) => void);
      if (type === "close") close.push(listener as () => void);
    },
  } as RelayWebSocket;

  return {
    socket,
    emit(payload) {
      const text = JSON.stringify(payload);
      for (const listener of message) listener({ data: text });
    },
  };
}

async function connected() {
  const { socket, emit } = joinedSocket();
  const openSocket: OpenSyncWebSocket = () => () => socket;
  const lifecycle = await Effect.runPromise(
    createSyncLifecycleCore(
      {
        stores: createSyncStoresFor(memoryFiles(), workspaceId),
        workspaceId,
        deviceName: "this laptop",
        identity: () => ({ deviceId: "b".repeat(64), publicKey: "cHVibGlj", sign: () => "sig" }),
        catchUpOn: "connect",
        reconnect: null,
        echoTimeoutMs,
      },
      openSocket,
    ),
  );
  await Effect.runPromise(lifecycle.connectEffect("ws://127.0.0.1:8787/sync"));
  emit({
    type: "joined",
    protocolVersion: RELAY_PROTOCOL_VERSION,
    workspaceId,
    newestEpoch: 1,
    frames: 0,
    members: [],
  });
  return { lifecycle, emit };
}

/** Start the wait on its own fiber, so the relay's answer can arrive while it is pending. */
async function startWaiting(effect: Effect.Effect<void, unknown>) {
  const fiber = Effect.runFork(Effect.result(effect));
  await new Promise((resolve) => setTimeout(resolve, 0));
  return fiber;
}

describe("a refused connection", () => {
  it("publishes a pin refusal instead of treating it as the host being asleep", async () => {
    // The refusal is a tagged Error subclass. Matching only a message or a name would publish
    // `asleep` and schedule a reconnect that can never succeed.
    const lifecycle = await Effect.runPromise(
      createSyncLifecycleCore(
        {
          stores: createSyncStoresFor(memoryFiles(), workspaceId),
          workspaceId,
          deviceName: "this laptop",
          identity: () => ({ deviceId: "b".repeat(64), publicKey: "cHVibGlj", sign: () => "sig" }),
          reconnect: null,
          echoTimeoutMs,
        },
        () => () => {
          throw new RelayPinError("The relay does not match the pinned certificate.");
        },
      ),
    );

    const status = await Effect.runPromise(lifecycle.connectEffect("ws://127.0.0.1:8787/sync"));
    expect(status).toEqual({
      state: "refused",
      reason: "The relay does not match the pinned certificate.",
    });
  });
});

describe("what a damaged record does at construction", () => {
  it("starts over a corrupt pending join, because an invitation is disposable", async () => {
    // `core.ts` loads pending eagerly, so a strict read would refuse `createSyncLifecycleCore`
    // before `clearEffect()` (the line that clears it after a welcome) could ever run. The
    // join is the most disposable record in the set: the person asks for another invitation,
    // and every other device keeps syncing.
    const outcome = await Effect.runPromise(
      build(seeded({ [`sync/pending/${workspaceId}.json`]: '{"private":{}}' })),
    );
    expect(outcome.ok).toBe(true);
  });

  it("refuses to start over a corrupt group, because that is membership", async () => {
    // The other side of the same rule: a group that cannot be read loses the workspace's
    // membership, and starting without it would silently drop every peer this device has.
    const outcome = await Effect.runPromise(
      build(seeded({ [`sync/groups/${workspaceId}.mls`]: "not a group" })),
    );
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw new Error("the lifecycle started over a corrupt group");
    expect(outcome.error).toBeInstanceOf(SyncStoreError);
    expect(outcome.error).toMatchObject({ store: "group", corrupt: true });
  });
});

describe("the sync lifecycle's echo refusals", () => {
  it("fails with an EchoRefused carrying the relay's reason when the host refuses the commit", async () => {
    const { lifecycle, emit } = await connected();
    const fiber = await startWaiting(lifecycle.waitForEchoEffect("the-commit"));

    emit({ type: "refused", reason: "stale-epoch" });

    const outcome = await Effect.runPromise(Fiber.join(fiber));
    expect(outcome._tag).toBe("Failure");
    if (outcome._tag !== "Failure") throw new Error("the wait did not refuse");
    expect(outcome.failure).toBeInstanceOf(EchoRefused);
    expect(outcome.failure).toMatchObject({
      _tag: "EchoRefused",
      reason: "stale-epoch",
      message: "the host refused the commit: stale-epoch",
    });
  });

  it("fails with an EchoTimeout when the relay never numbers the frame", async () => {
    const { lifecycle } = await connected();

    const outcome = await Effect.runPromise(Effect.result(lifecycle.waitForEchoEffect("never")));
    expect(outcome._tag).toBe("Failure");
    if (outcome._tag !== "Failure") throw new Error("the wait did not time out");
    expect(outcome.failure).toBeInstanceOf(EchoTimeout);
    expect(outcome.failure.message).toBe("The host did not confirm that the commit was stored.");
  });

  it("keeps the Promise edge rejecting with the same tagged value a miniapp catches", async () => {
    const { lifecycle, emit } = await connected();
    const waiting = lifecycle.awaitEcho("the-commit");
    await new Promise((resolve) => setTimeout(resolve, 0));

    emit({ type: "refused", reason: "not-owner" });

    const caught = await waiting.then(
      () => null,
      (error: unknown) => error,
    );
    expect(caught).toBeInstanceOf(EchoRefused);
    if (!(caught instanceof EchoRefused)) throw new Error("not the tagged refusal");
    expect(caught.reason).toBe("not-owner");
  });
});
