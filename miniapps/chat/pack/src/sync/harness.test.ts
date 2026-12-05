import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import { parseFriendLink, type RelayWebSocket, type RelayWebSocketFactory } from "@suite/sync";
import type { SyncStoreFiles } from "@suite/miniapp-runtime/relay";
import { ChatDocument } from "../document.js";
import type { ConversationMeta } from "../schema.js";
import { parseConversationText, serializeConversation } from "../schema.js";
import { createChatSync, type ChatSyncService } from "./service.js";
import {
  createSyncServer,
  ed25519Verifier,
  HostRegistry,
  MemoryHostStore,
  type SyncServer,
} from "../../../../../services/relay/src/relay-store/index.js";

/**
 * Two Chat instances, one local relay.
 *
 * The relay is the real headless server, not a fake: frames cross a socket, the
 * relay numbers and stores them, and the clients apply them in order. Nothing in
 * this test represents a document as plaintext on the relay side.
 */
const workspaceId = "b".repeat(64);
const meta: ConversationMeta = {
  id: "conversation-secret-1",
  title: "Top Secret Title",
  members: ["ada", "grace"],
  createdAt: "2026-12-05T09:00:00.000Z",
};
const BODY = "the eagle lands at midnight";

const webSocket: RelayWebSocketFactory = (url) =>
  new WebSocket(url) as unknown as RelayWebSocket;

function memoryFiles(): SyncStoreFiles & { readonly map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>();
  return {
    map,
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

const servers: SyncServer[] = [];
const services: ChatSyncService[] = [];

afterEach(async () => {
  for (const service of services.splice(0)) await service.dispose();
  for (const server of servers.splice(0)) await server.close();
});

async function startServer(
  store = new MemoryHostStore(),
  options: { now?: () => Date; retentionDays?: number } = {},
) {
  const server = await createSyncServer({
    registry: new HostRegistry(),
    port: 0,
    store,
    verifyFrame: ed25519Verifier,
    verifyRole: ed25519Verifier,
    now: options.now ?? (() => new Date("2026-12-05T12:00:00.000Z")),
    ...(options.retentionDays === undefined ? {} : { retentionDays: options.retentionDays }),
  });
  servers.push(server);
  return server;
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 8_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timed out waiting for a sync state");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function instance(files: SyncStoreFiles, name: string): Promise<ChatSyncService> {
  const service = await Effect.runPromise(
    createChatSync({ files, workspaceId, deviceName: name, webSocket }),
  );
  services.push(service);
  return service;
}

async function pair(server: SyncServer) {
  const filesA = memoryFiles();
  const filesB = memoryFiles();
  const owner = await instance(filesA, "Ada");
  const joiner = await instance(filesB, "Grace");

  await Effect.runPromise(owner.share(server.url));
  await waitFor(() => owner.status().state === "syncing");
  const invite = await Effect.runPromise(owner.createInvite("editor"));
  // Give the relay one turn to store the invitation before the joiner spends it.
  await new Promise((resolve) => setTimeout(resolve, 50));

  const link = parseFriendLink(owner.friendLink());
  expect(link.ok).toBe(true);
  if (!link.ok) throw new Error(link.reason);
  expect(link.value.publicKey).not.toBeNull();
  await Effect.runPromise(
    joiner.addContact({
      code: link.value.code,
      name: "Ada",
      ...(link.value.publicKey === null ? {} : { publicKey: link.value.publicKey }),
    }),
  );

  await Effect.runPromise(joiner.join(invite));
  await waitFor(() => joiner.status().state === "syncing");
  // The owner learns about the new member from the relay's roster.
  await waitFor(() => owner.members().length === 2);
  return { owner, joiner, filesB };
}

describe("two Chat instances and one local relay", () => {
  it("pairs, sends offline, reconnects, backfills, reloads and exports", async () => {
    const store = new MemoryHostStore();
    const server = await startServer(store);
    const { owner, joiner, filesB } = await pair(server);

    const document = await Effect.runPromise(ChatDocument.create(meta));
    await Effect.runPromise(
      document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: BODY,
      }),
    );

    const received: Uint8Array[] = [];
    joiner.onUpdate((update) => received.push(update));
    await Effect.runPromise(owner.publish(document.snapshot()));
    await waitFor(() => received.length === 1);

    const joined = await Effect.runPromise(ChatDocument.fromSnapshot(received[0] as Uint8Array));
    expect(joined.getSnapshot().messages.map((message) => message.body)).toEqual([BODY]);

    // The relay saw ciphertext only: no body, no title, no conversation id.
    const stored = JSON.stringify(await store.loadFrames(workspaceId));
    expect(stored).not.toContain(BODY);
    expect(stored).not.toContain(meta.title);
    expect(stored).not.toContain(meta.id);
    expect(stored).toContain(workspaceId);

    // Offline send: the joiner is gone, the owner edits, the relay keeps the frame.
    await joiner.dispose();
    await Effect.runPromise(
      document.appendMessage({
        id: "m2",
        author: "ada",
        sentAt: "2026-12-05T10:01:00.000Z",
        body: "sent while Grace was away",
      }),
    );
    const beforeOffline = (await store.loadFrames(workspaceId)).length;
    await Effect.runPromise(owner.publish(document.snapshot()));
    await waitFor(async () => (await store.loadFrames(workspaceId)).length > beforeOffline);

    // Reconnect and backfill from the durable cursor.
    const back = await instance(filesB, "Grace");
    received.length = 0;
    back.onUpdate((update) => received.push(update));
    await Effect.runPromise(back.share(server.url));
    await waitFor(() => received.length >= 1);
    const caughtUp = await Effect.runPromise(
      ChatDocument.fromSnapshot(received.at(-1) as Uint8Array),
    );
    expect(caughtUp.getSnapshot().messages.map((message) => message.id)).toEqual(["m1", "m2"]);

    // Reload: a fresh service over the same sync files still has the group and cursor.
    const reloaded = await instance(filesB, "Grace");
    await Effect.runPromise(reloaded.share(server.url));
    await waitFor(() => reloaded.status().state === "syncing");
    expect(reloaded.identity().deviceId).toBe(back.identity().deviceId);
    expect(reloaded.gap()).toBeNull();

    // Export/import at the document boundary still round-trips the ordered messages.
    const exported = await Effect.runPromise(serializeConversation(caughtUp.getSnapshot()));
    const imported = await Effect.runPromise(parseConversationText(exported));
    expect(imported).toEqual(caughtUp.getSnapshot());
  });

  it("reports a frame the relay's retention dropped instead of skipping it", async () => {
    const store = new MemoryHostStore();
    const first = await startServer(store);
    const { owner, joiner, filesB } = await pair(first);

    await joiner.dispose();
    const document = await Effect.runPromise(ChatDocument.create(meta));
    await Effect.runPromise(
      document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: BODY,
      }),
    );
    const beforeGap = (await store.loadFrames(workspaceId)).length;
    await Effect.runPromise(owner.publish(document.snapshot()));
    await waitFor(async () => (await store.loadFrames(workspaceId)).length > beforeGap);
    await first.close();

    // Restart the relay with no retention: it keeps the positions but drops the frames.
    const second = await startServer(store, {
      now: () => new Date("2030-01-01T00:00:00.000Z"),
      retentionDays: 0,
    });
    const gaps: Array<{ missingFrom: number; oldestIndex: number }> = [];
    const back = await instance(filesB, "Grace");
    back.onGap((gap) => gaps.push(gap));
    await Effect.runPromise(back.share(second.url));
    await waitFor(() => gaps.length > 0);
    expect(gaps[0]?.missingFrom).toBeGreaterThan(0);
    expect(gaps[0]?.oldestIndex).toBeGreaterThan(gaps[0]?.missingFrom ?? 0);
  });
});
