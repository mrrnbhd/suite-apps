import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import {
  formatFingerprint,
  formatInvite,
  friendInvitePayload,
  parseFriendLink,
  parseInvite,
  type FriendInviteBody,
  type RelayWebSocket,
  type RelayWebSocketFactory,
} from "@suite/sync";
import type { RelayConnectOptions, RelayService } from "@suite/miniapp-runtime";
import {
  createSyncServer,
  ed25519Verifier,
  HostRegistry,
  MemoryHostStore,
  type SyncServer,
} from "../../../../../services/relay/src/relay-store/index.js";
import { testFilesService } from "../renderer/test/files.js";
import { createChatSyncControl, type ChatSyncControl } from "./control.js";
import { createFilesSyncPort } from "./files.js";
import { loadOrCreateIdentity } from "./identity.js";

const webSocket: RelayWebSocketFactory = (url) =>
  new WebSocket(url) as unknown as RelayWebSocket;

const WORKSPACE_FILE = "sync/chat-workspace.json";

function run<A, E>(effect: Effect.Effect<A, E>): Promise<A> {
  return Effect.runPromise(effect);
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs = 8_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("timed out waiting for a sync state");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function startServer(now: () => Date): Promise<SyncServer> {
  return createSyncServer({
    registry: new HostRegistry(),
    port: 0,
    store: new MemoryHostStore(),
    verifyFrame: ed25519Verifier,
    verifyRole: ed25519Verifier,
    now,
  });
}

const servers: SyncServer[] = [];
const controls: ChatSyncControl[] = [];

afterEach(async () => {
  for (const control of controls.splice(0)) await control.dispose();
  for (const server of servers.splice(0)) await server.close();
});

function control(
  files: ReturnType<typeof testFilesService>,
  name: string,
  now: () => Date,
  relay?: RelayService,
): ChatSyncControl {
  const created = createChatSyncControl({
    files,
    deviceName: name,
    now,
    ...(relay === undefined ? { webSocket } : { relay }),
  });
  controls.push(created);
  return created;
}

async function pairContacts(
  owner: ChatSyncControl,
  joiner: ChatSyncControl,
): Promise<void> {
  const ownerInfo = await run(owner.pairing());
  const link = parseFriendLink(ownerInfo.friendLink);
  expect(link.ok).toBe(true);
  if (!link.ok) throw new Error(link.reason);
  await run(
    joiner.addContact({
      code: link.value.code,
      name: "Ada",
      ...(link.value.publicKey === null ? {} : { publicKey: link.value.publicKey }),
    }),
  );
}

function workspaceIdOf(files: ReturnType<typeof testFilesService>): string | null {
  const bytes = files.map.get(WORKSPACE_FILE);
  if (bytes === undefined) return null;
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { workspaceId?: unknown };
  return typeof parsed.workspaceId === "string" ? parsed.workspaceId : null;
}

const ownerNow = () => new Date("2026-12-05T12:00:00.000Z");

describe("the Chat sync control", () => {
  it("lets a fresh device add a contact and then join the documented invitation", async () => {
    const server = await startServer(ownerNow);
    servers.push(server);
    const owner = control(testFilesService(), "Ada", ownerNow);
    const joinerFiles = testFilesService();
    const joiner = control(joinerFiles, "Grace", ownerNow);

    await pairContacts(owner, joiner);
    // Contacts belong to the installation, not to a group. Adding one must not
    // create a workspace id, or the invitation below is refused as "another workspace".
    expect(workspaceIdOf(joinerFiles)).toBeNull();

    await run(owner.connect(server.url));
    await waitFor(() => owner.status().state === "syncing");
    const invite = await run(owner.createInvite());
    await new Promise((resolve) => setTimeout(resolve, 50));

    await run(joiner.join(invite));
    const parsed = parseInvite(invite);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(workspaceIdOf(joinerFiles)).toBe(parsed.value.workspaceId);
  });

  it("does not write a workspace id for an expired invitation", async () => {
    const server = await startServer(ownerNow);
    servers.push(server);
    const owner = control(testFilesService(), "Ada", ownerNow);
    const joinerFiles = testFilesService();
    const joiner = control(
      joinerFiles,
      "Grace",
      () => new Date("2026-12-07T12:00:00.000Z"),
    );

    await pairContacts(owner, joiner);
    await run(owner.connect(server.url));
    await waitFor(() => owner.status().state === "syncing");
    const invite = await run(owner.createInvite());

    const exit = await Effect.runPromiseExit(joiner.join(invite));
    expect(exit._tag).toBe("Failure");
    expect(workspaceIdOf(joinerFiles)).toBeNull();
  });

  it("does not write a workspace id for a forged invitation", async () => {
    const server = await startServer(ownerNow);
    servers.push(server);
    const owner = control(testFilesService(), "Ada", ownerNow);
    const joinerFiles = testFilesService();
    const joiner = control(joinerFiles, "Grace", ownerNow);

    await pairContacts(owner, joiner);
    await run(owner.connect(server.url));
    await waitFor(() => owner.status().state === "syncing");
    const invite = await run(owner.createInvite());
    const parsed = parseInvite(invite);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.value.friend === undefined) return;

    const forged = formatInvite({
      host: parsed.value.host,
      workspaceId: parsed.value.workspaceId,
      inviteId: parsed.value.inviteId,
      friend: { ...parsed.value.friend, signature: "AA" },
    });
    const exit = await Effect.runPromiseExit(joiner.join(forged));
    expect(exit._tag).toBe("Failure");
    expect(workspaceIdOf(joinerFiles)).toBeNull();
  });

  it("leaves an existing workspace unchanged when a forged invitation is refused", async () => {
    const server = await startServer(ownerNow);
    servers.push(server);
    const owner = control(testFilesService(), "Ada", ownerNow);
    const joinerFiles = testFilesService();
    const existing = "a".repeat(64);
    joinerFiles.map.set(
      WORKSPACE_FILE,
      new TextEncoder().encode(`${JSON.stringify({ version: 1, workspaceId: existing })}\n`),
    );
    const joiner = control(joinerFiles, "Grace", ownerNow);

    await pairContacts(owner, joiner);
    await run(owner.connect(server.url));
    await waitFor(() => owner.status().state === "syncing");
    const invite = await run(owner.createInvite());
    const parsed = parseInvite(invite);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok || parsed.value.friend === undefined) return;

    const forged = formatInvite({
      host: parsed.value.host,
      workspaceId: parsed.value.workspaceId,
      inviteId: parsed.value.inviteId,
      friend: { ...parsed.value.friend, signature: "AA" },
    });
    const exit = await Effect.runPromiseExit(joiner.join(forged));
    expect(exit._tag).toBe("Failure");
    expect(workspaceIdOf(joinerFiles)).toBe(existing);
  });

  it("passes a wss invitation's pin to the relay socket on a fresh device", async () => {
    const ownerFiles = testFilesService();
    const owner = control(ownerFiles, "Ada", ownerNow);
    const ownerInfo = await run(owner.pairing());
    const link = parseFriendLink(ownerInfo.friendLink);
    expect(link.ok).toBe(true);
    if (!link.ok) return;

    const joinerFiles = testFilesService();
    const captured: RelayConnectOptions[] = [];
    const relay: RelayService = {
      connect(options) {
        captured.push(options);
        return Promise.reject(new Error("the test relay is offline"));
      },
    };
    const joiner = control(joinerFiles, "Grace", ownerNow, relay);
    await run(
      joiner.addContact({
        code: link.value.code,
        name: "Ada",
        ...(link.value.publicKey === null ? {} : { publicKey: link.value.publicKey }),
      }),
    );

    const identity = await run(loadOrCreateIdentity(createFilesSyncPort(ownerFiles)));
    const workspaceId = "c".repeat(64);
    const inviteId = "d".repeat(64);
    const pin = formatFingerprint("A".repeat(64));
    const body: FriendInviteBody = {
      from: { deviceId: identity.deviceId, publicKey: identity.publicKey },
      relay: { url: "wss://relay.invalid/sync", fingerprint: pin },
      workspace: workspaceId,
      invite: inviteId,
      expiresAt: "2026-12-06T12:00:00.000Z",
      nonce: "n".repeat(16),
    };
    const friend = { ...body, signature: identity.sign(friendInvitePayload(body)) };
    const invite = formatInvite({
      host: body.relay.url,
      workspaceId,
      inviteId,
      friend,
    });

    await run(joiner.join(invite)).catch(() => undefined);
    await waitFor(() => captured.length > 0);
    expect(captured[0]?.certificateSha256).toBe(pin);
    expect(captured[0]?.url).toBe("wss://relay.invalid/sync");
  });
  it("keeps one workspace when two first actions race", async () => {
    const server = await startServer(ownerNow);
    servers.push(server);
    const files = testFilesService();
    const owner = control(files, "Ada", ownerNow);

    await Promise.all([run(owner.connect(server.url)), run(owner.connect(server.url))]);
    const workspaceId = workspaceIdOf(files);
    expect(workspaceId).toMatch(/^[0-9a-f]{64}$/u);
    await waitFor(() => owner.status().state === "syncing");
    const invite = await run(owner.createInvite());
    const parsed = parseInvite(invite);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.workspaceId).toBe(workspaceId);
  });

});
