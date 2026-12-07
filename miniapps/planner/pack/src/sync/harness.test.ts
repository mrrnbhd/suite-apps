import { afterEach, describe, expect, it, vi } from "@effect/vitest";
import type { FilesService, RelayConnection, RelayService } from "@suite/miniapp-runtime";
import { parseFriendLink, parseInvite } from "@suite/sync";

import { WorkspaceDocument } from "../core/index.js";
import { memoryScopedFiles } from "../test/scopedFiles";
import { createPlannerSync, type PlannerSync } from "./service";
import {
  createSyncServer,
  ed25519Verifier,
  HostRegistry,
  MemoryHostStore,
  type SyncServer,
} from "../../../../../services/relay/src/relay-store/index.js";

/**
 * Two Planner instances and one local relay.
 *
 * The relay is the real headless server, not a fake: the superapp's opaque-frame
 * service opens a real socket, frames are sealed before they reach it, and the
 * relay numbers and stores what it cannot read. Nothing here represents a
 * task, a snapshot field or a document as plaintext on the relay side.
 */
const workspaceId = "workspace-harness";
const TITLE = "top secret task title";
const now = new Date("2026-12-05T12:00:00.000Z");

/**
 * A real socket to the relay, plus the ability to drop it.
 *
 * Dropping the socket is what a network that goes away looks like to the lifecycle:
 * the connection closes, the reconnect policy takes over, and the next join asks for
 * the frames after the durable cursor. That is the path the harness has to exercise;
 * disposing the service and building a new one is a cold start, not a reconnect.
 */
function hostRelay(): { relay: RelayService; drop(): void } {
  const sockets = new Set<WebSocket>();
  const relay: RelayService = {
    connect(request): Promise<RelayConnection> {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(request.url);
        sockets.add(socket);
        socket.addEventListener("close", () => sockets.delete(socket));
        socket.addEventListener("open", () => {
          resolve({
            async send(frame) {
              socket.send(new TextDecoder().decode(frame));
            },
            onFrame(listener) {
              const handler = (event: MessageEvent) => {
                listener(new TextEncoder().encode(String(event.data)));
              };
              socket.addEventListener("message", handler);
              return () => socket.removeEventListener("message", handler);
            },
            onClose(listener) {
              const handler = () => listener("closed");
              socket.addEventListener("close", handler);
              return () => socket.removeEventListener("close", handler);
            },
            async close() {
              socket.close();
            },
          });
        });
        socket.addEventListener("error", () => reject(new Error("the relay did not answer")));
      });
    },
  };
  return {
    relay,
    drop() {
      for (const socket of [...sockets]) socket.close();
      sockets.clear();
    },
  };
}

function memoryFiles(): ReturnType<typeof memoryScopedFiles> {
  return memoryScopedFiles();
}

const servers: SyncServer[] = [];
const services: PlannerSync[] = [];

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
    now: options.now ?? (() => now),
    ...(options.retentionDays === undefined ? {} : { retentionDays: options.retentionDays }),
  });
  servers.push(server);
  return server;
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timed out waiting for a sync state");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function instance(
  files: ReturnType<typeof memoryFiles>,
  document: WorkspaceDocument,
  received: Uint8Array[],
  relay: RelayService = hostRelay().relay,
): PlannerSync {
  const service = createPlannerSync({
    host: { relay, files: files.service as unknown as FilesService },
    // A fast backoff: the test asserts the policy ran, not how long it waited.
    reconnect: { delayMs: 20, maxDelayMs: 100 },
    workspace: async () => workspaceId,
    onDocumentUpdate: (update) => {
      received.push(update);
      document.applyUpdate(update);
    },
    onDocumentSnapshot: () => document.snapshot(),
    now: () => now,
  });
  services.push(service);
  return service;
}

async function pair(server: SyncServer) {
  const ownerFiles = memoryFiles();
  const joinerFiles = memoryFiles();
  const base = WorkspaceDocument.create({ now });
  const ownerDocument = base;
  const joinerDocument = WorkspaceDocument.fromSnapshot(base.snapshot());
  const ownerReceived: Uint8Array[] = [];
  const joinerReceived: Uint8Array[] = [];
  const joinerRelay = hostRelay();
  const owner = instance(ownerFiles, ownerDocument, ownerReceived);
  const joiner = instance(joinerFiles, joinerDocument, joinerReceived, joinerRelay.relay);

  await owner.enable(server.url);
  await waitFor(async () => (await owner.info()).status.state === "syncing");

  // Verification must use the injected clock. The wall clock is pinned a day after
  // `now`, so an owner's 24-hour invite is only valid against `now`. Dropping the
  // clock at the joiner's verification fails here, immediately, instead of on the
  // calendar date the fixture happens to reach.
  const wallClock = new Date(now.getTime() + 24 * 60 * 60 * 1000 + 60 * 1000);
  vi.setSystemTime(wallClock);
  let invitation: string | null = null;
  try {
    const invite = await owner.invite("editor");
    invitation = invite;
    expect(invite).not.toBeNull();
    if (invite === null) throw new Error("the owner wrote no invitation");
    await new Promise((resolve) => setTimeout(resolve, 100));

    const info = await owner.info();
    const link = parseFriendLink(info.friendLink ?? "");
    expect(link.ok).toBe(true);
    if (!link.ok) throw new Error(link.reason);
    await joiner.addContact({
      code: link.value.code,
      name: "Ada",
      ...(link.value.publicKey === null ? {} : { publicKey: link.value.publicKey }),
    });
    await joiner.join(invite);
  } finally {
    vi.useRealTimers();
  }
  await waitFor(async () => (await joiner.info()).status.state === "syncing");
  await waitFor(async () => (await owner.info()).members.length === 2);

  return {
    owner,
    joiner,
    joinerRelay,
    ownerFiles,
    joinerFiles,
    ownerDocument,
    joinerDocument,
    ownerReceived,
    joinerReceived,
    invite: invitation,
    wallClock,
  };
}

describe("two Planner instances and one local relay", () => {
  it("pairs, loses the socket, reconnects into the backlog and says nothing in plaintext", async () => {
    const store = new MemoryHostStore();
    const server = await startServer(store);
    const {
      owner,
      joiner,
      joinerRelay,
      joinerFiles,
      ownerDocument,
      joinerDocument,
      joinerReceived,
    } = await pair(server);

    const workspaceKey = (await owner.info()).workspaceId;
    ownerDocument.createTask({ title: TITLE, scheduledFor: "2026-12-05" }, now);
    owner.publish(ownerDocument.snapshot());
    // The greeting's own snapshot arrives first, then the frame the owner published.
    await waitFor(() => joinerDocument.listTasks().some((task) => task.title === TITLE));

    // The relay saw ciphertext only: no task text, no snapshot field, no title.
    const stored = JSON.stringify(await store.loadFrames(workspaceKey ?? ""));
    expect(stored).not.toContain(TITLE);
    expect(stored).not.toContain("scheduledFor");
    expect(stored).toContain(workspaceKey);

    // The socket goes away. The same instance has to notice and say so.
    joinerRelay.drop();
    await waitFor(async () => (await joiner.info()).status.state === "asleep");

    // Offline send: the joiner is gone, the owner edits, the relay keeps the frame.
    ownerDocument.createTask({ title: "sent while Grace was away" }, now);
    const beforeOffline = (await store.loadFrames(workspaceKey ?? "")).length;
    owner.publish(ownerDocument.snapshot());
    await waitFor(async () => (await store.loadFrames(workspaceKey ?? "")).length > beforeOffline);

    // Reconnect is the lifecycle's own policy: no `enable()` and no new instance.
    await waitFor(async () => (await joiner.info()).status.state === "syncing");
    await waitFor(() => joinerDocument.listTasks().length === 2);
    expect(joinerReceived.length).toBeGreaterThan(0);
    expect(joinerDocument.listTasks().map((task) => task.title).sort()).toEqual([
      "sent while Grace was away",
      TITLE,
    ]);

    // Replay idempotence: the same snapshot twice changes nothing in the document.
    owner.publish(ownerDocument.snapshot());
    const settled = joinerReceived.length;
    await waitFor(() => joinerReceived.length > settled);
    expect(joinerDocument.listTasks()).toHaveLength(2);

    // Reload: a fresh service over the same sync files still has the group and cursor.
    const reloaded = instance(
      joinerFiles,
      WorkspaceDocument.fromSnapshot(joinerDocument.snapshot()),
      [],
    );
    await reloaded.enable(server.url);
    await waitFor(async () => (await reloaded.info()).status.state === "syncing");
    expect((await reloaded.info()).deviceId).toBe((await joiner.info()).deviceId);
    expect(reloaded.gap()).toBeNull();
  });

  it("accepts an invite issued from the injected clock while the wall clock is a day later", async () => {
    const server = await startServer();

    // `pair()` issues the invitation from the injected `now` and verifies it while the
    // wall clock is pinned more than 24 hours later, so the invite is already expired
    // against the real clock. The joiner reaching a synced group is only possible if
    // verification read the same clock that issued it.
    const { owner, joiner, invite, wallClock } = await pair(server);

    expect(invite).not.toBeNull();
    if (invite === null) throw new Error("the owner wrote no invitation");
    const parsed = parseInvite(invite);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.value.friend === undefined) throw new Error("no signed envelope");
    expect(parsed.value.friend.expiresAt).toBe(
      new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    );
    expect(Date.parse(parsed.value.friend.expiresAt)).toBeLessThan(wallClock.getTime());
    expect((await joiner.info()).status.state).toBe("syncing");
    expect((await owner.info()).members).toHaveLength(2);
  });

  it("reports a frame the relay's retention dropped instead of skipping it", async () => {
    const store = new MemoryHostStore();
    const first = await startServer(store);
    const { owner, joiner, joinerFiles, ownerDocument } = await pair(first);
    const workspaceKey = (await owner.info()).workspaceId;

    await joiner.dispose();
    ownerDocument.createTask({ title: TITLE }, now);
    const beforeGap = (await store.loadFrames(workspaceKey ?? "")).length;
    owner.publish(ownerDocument.snapshot());
    await waitFor(async () => (await store.loadFrames(workspaceKey ?? "")).length > beforeGap);
    await first.close();

    // Restart the relay with no retention: it keeps the positions but drops the frames.
    const second = await startServer(store, {
      now: () => new Date("2030-01-01T00:00:00.000Z"),
      retentionDays: 0,
    });
    const back = instance(
      joinerFiles,
      WorkspaceDocument.fromSnapshot(ownerDocument.snapshot()),
      [],
    );
    await back.enable(second.url);
    await waitFor(() => back.gap() !== null);
    expect(back.gap()?.oldestIndex).toBeGreaterThan(back.gap()?.missingFrom ?? 0);
    const info = await back.info();
    expect(info.status.state).toBe("refused");
    if (info.status.state === "refused") {
      expect(info.status.reason).toMatch(/away longer than the relay keeps/u);
    }
  });
});
