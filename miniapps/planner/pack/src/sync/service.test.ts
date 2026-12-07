import { toSyncWorkspaceId as syncWorkspaceId } from "./service";
import type { RelayConnection, RelayService } from "@suite/miniapp-runtime";
import {
  deriveFriendCode,
  type FriendInviteBody,
  formatInvite,
  friendInvitePayload,
} from "@suite/sync";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "@effect/vitest";

import { WorkspaceDocument } from "../core/index.js";
import type { FilesService } from "@suite/miniapp-runtime";
import { memoryScopedFiles } from "../test/scopedFiles";
import { packStoreFiles } from "./files";
import { loadOrCreateIdentity } from "./identity";
import { createPlannerSync, type PlannerSync } from "./service";

const now = new Date("2026-11-24T09:00:00.000Z");
const SOME_KEY = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

function fakeRelay(): {
  readonly relay: RelayService;
  readonly sent: Uint8Array[];
} {
  const sent: Uint8Array[] = [];
  return {
    sent,
    relay: {
      async connect(): Promise<RelayConnection> {
        return {
          async send(frame) {
            sent.push(new Uint8Array(frame));
          },
          onFrame() {
            return () => undefined;
          },
          onClose() {
            return () => undefined;
          },
          async close() {
            return;
          },
        };
      },
    },
  };
}

function setup(options: { readonly relay?: RelayService } = {}): {
  store: ReturnType<typeof memoryScopedFiles>;
  relay: ReturnType<typeof fakeRelay>;
  service: PlannerSync;
  updates: Uint8Array[];
  setSnapshot(bytes: Uint8Array | null): void;
} {
  const store = memoryScopedFiles();
  const relay = fakeRelay();
  let snapshot: Uint8Array | null = null;
  const updates: Uint8Array[] = [];
  const host: Parameters<typeof createPlannerSync>[0]["host"] = {
    files: store.service as unknown as FilesService,
    ...(options.relay === undefined ? {} : { relay: options.relay }),
    info: async () => ({ platform: "linux" }),
  };
  const service = createPlannerSync({
    host,
    workspace: async () => "workspace_1",
    onDocumentUpdate: (update) => {
      updates.push(update);
    },
    onDocumentSnapshot: () => snapshot,
    now: () => now,
  });
  return {
    store,
    relay,
    service,
    updates,
    setSnapshot(bytes: Uint8Array | null) {
      snapshot = bytes;
    },
  };
}

const running: PlannerSync[] = [];

describe("Planner's pack sync", () => {
  it("reports a host that refuses the relay capability as refused, not offline", async () => {
    const { service } = setup();
    running.push(service);

    const info = await service.enable("ws://127.0.0.1:8787/sync");

    expect(info.status.state).toBe("refused");
    if (info.status.state === "refused") {
      expect(info.status.reason).toMatch(/relay capability/u);
    }
  });

  it("keeps the installation key and contacts in the pack's own files root", async () => {
    const { service, store } = setup();
    running.push(service);
    const first = await service.info();
    await service.addContact({ code: deriveFriendCode(SOME_KEY), name: "Ada" });
    await service.dispose();
    running.pop();

    const second = createPlannerSync({
      host: { files: store.service as unknown as FilesService },
      workspace: async () => "workspace_1",
      onDocumentUpdate: () => undefined,
      onDocumentSnapshot: () => null,
      now: () => now,
    });
    running.push(second);
    const again = await second.info();

    expect(again.deviceId).toBe(first.deviceId);
    expect(again.friendCode).toBe(first.friendCode);
    expect(again.contacts.map((contact) => contact.name)).toEqual(["Ada"]);
    expect(store.files.has("sync/identity.json")).toBe(true);
    expect(store.files.has("sync/contacts.json")).toBe(true);
  });

  it("turns sync off, forgets a contact and adopts a changed workspace", async () => {
    const relay = fakeRelay();
    const { service, store } = setup({ relay: relay.relay });
    running.push(service);
    await service.info();
    expect((await service.enable("ws://127.0.0.1:8787/sync")).status.state).not.toBe("refused");

    const disabled = await service.disable();
    expect(disabled.status).toEqual({ state: "off" });

    const code = deriveFriendCode(SOME_KEY);
    await service.addContact({ code, name: "Ada" });
    const removed = await service.removeContact(code);
    expect(removed.contacts).toEqual([]);

    await service.workspaceChanged();
    expect((await service.info()).status).toEqual({ state: "off" });
    expect(store.files.has("sync/identity.json")).toBe(true);
  });

  it("refuses an address that is not a relay and a publish with no workspace", async () => {
    const { service } = setup({ relay: fakeRelay().relay });
    running.push(service);
    expect((await service.enable("https://relay.example")).status.state).toBe("refused");
    expect(() => service.publish(new Uint8Array([1]))).not.toThrow();
    expect((await service.info()).status).toEqual({ state: "off" });
  });

  it("reports a host without a files root instead of crashing", async () => {
    const service = createPlannerSync({
      host: { relay: fakeRelay().relay },
      workspace: async () => "workspace_1",
      onDocumentUpdate: () => undefined,
      onDocumentSnapshot: () => null,
      now: () => now,
    });
    running.push(service);
    const refused = await service.enable("ws://127.0.0.1:8787/sync");
    expect(refused.status.state).toBe("refused");
    if (refused.status.state === "refused") {
      expect(refused.status.reason).toMatch(/files root/u);
    }
    expect((await service.info()).status).toEqual({ state: "off" });
  });

  it("seals a document update before the host sees it", async () => {
    const relay = fakeRelay();
    const { service, setSnapshot } = setup({ relay: relay.relay });
    running.push(service);
    const doc = WorkspaceDocument.create({ now });
    doc.createTask({ title: "A secret task title" }, now);
    const snapshot = doc.snapshot();
    setSnapshot(snapshot);

    const info = await service.enable("ws://127.0.0.1:8787/sync");
    expect(info.status.state).not.toBe("refused");

    service.publish(snapshot);
    await vi.waitFor(() => expect(relay.sent.length).toBeGreaterThanOrEqual(2));

    const wire = relay.sent.map((frame) => new TextDecoder().decode(frame));
    expect(wire[0]).toContain('"type":"join"');
    expect(wire.some((text) => text.includes('"type":"frame"'))).toBe(true);
    // The host carries opaque bytes: not the task title, not a snapshot field.
    expect(wire.some((text) => text.includes("A secret task title"))).toBe(false);
    expect(wire.some((text) => text.includes("scheduledFor"))).toBe(false);
  });
});

describe("the clock a runtime verifies an invitation against", () => {
  it("accepts an invite live against the injected clock and stale against the wall clock, and refuses one stale against the injected clock", async () => {
    const joinerFiles = memoryScopedFiles();
    const joiner = createPlannerSync({
      host: { files: joinerFiles.service as unknown as FilesService, relay: fakeRelay().relay },
      workspace: async () => "workspace_1",
      onDocumentUpdate: () => undefined,
      onDocumentSnapshot: () => null,
      now: () => now,
    });
    running.push(joiner);
    const own = await joiner.info();
    if (own.workspaceId === null) throw new Error("the joiner has no workspace");

    // A separate installation writes the invitation, so it is a contact rather than
    // this device talking to itself.
    const owner = await Effect.runPromise(
      loadOrCreateIdentity(
        packStoreFiles(memoryScopedFiles().service as unknown as FilesService),
      ),
    );
    const ownerCode = deriveFriendCode(owner.publicKey);
    await joiner.addContact({ code: ownerCode, name: "Ada" });

    const inviteFor = (expiresAt: Date): string => {
      const body: FriendInviteBody = {
        from: { deviceId: owner.deviceId, publicKey: owner.publicKey },
        relay: { url: "ws://127.0.0.1:8787/sync", fingerprint: null },
        workspace: own.workspaceId as string,
        invite: "b".repeat(64),
        to: own.friendCode,
        expiresAt: expiresAt.toISOString(),
        nonce: "n".repeat(16),
      };
      return formatInvite({
        host: body.relay.url,
        workspaceId: body.workspace,
        inviteId: body.invite,
        friend: { ...body, signature: owner.sign(friendInvitePayload(body)) },
      });
    };

    // The wall clock is a day past the injected one, so an invitation written from the
    // injected clock has expired against it. Verification must read the injected clock:
    // the fake relay has no host behind it, so an accepted invitation reads "waiting"
    // and a refused one rejects before anything is sent.
    vi.setSystemTime(new Date(now.getTime() + 24 * 60 * 60 * 1000 + 60 * 1000));
    try {
      const live = inviteFor(new Date(now.getTime() + 60 * 60 * 1000));
      expect((await joiner.join(live)).status).toEqual({ state: "waiting" });

      const stale = inviteFor(new Date(now.getTime() - 60 * 60 * 1000));
      await expect(joiner.join(stale)).rejects.toThrow(/not valid: expired/u);
    } finally {
      vi.useRealTimers();
    }
  });

  it("verifies against the wall clock when no clock is injected", async () => {
    // The default the runtime falls back to when a superapp supplies no `now`. Every other
    // test injects a clock, so without this the fallback is the one line of the fix that
    // nothing runs — and a caller that omits `now` is exactly the case it exists for.
    const joinerFiles = memoryScopedFiles();
    const joiner = createPlannerSync({
      host: { files: joinerFiles.service as unknown as FilesService, relay: fakeRelay().relay },
      workspace: async () => "workspace_1",
      onDocumentUpdate: () => undefined,
      onDocumentSnapshot: () => null,
    });
    running.push(joiner);
    const own = await joiner.info();
    if (own.workspaceId === null) throw new Error("the joiner has no workspace");

    const owner = await Effect.runPromise(
      loadOrCreateIdentity(
        packStoreFiles(memoryScopedFiles().service as unknown as FilesService),
      ),
    );
    await joiner.addContact({ code: deriveFriendCode(owner.publicKey), name: "Ada" });

    const inviteFor = (expiresAt: Date): string => {
      const body: FriendInviteBody = {
        from: { deviceId: owner.deviceId, publicKey: owner.publicKey },
        relay: { url: "ws://127.0.0.1:8787/sync", fingerprint: null },
        workspace: own.workspaceId as string,
        invite: "b".repeat(64),
        to: own.friendCode,
        expiresAt: expiresAt.toISOString(),
        nonce: "n".repeat(16),
      };
      return formatInvite({
        host: body.relay.url,
        workspaceId: body.workspace,
        inviteId: body.invite,
        friend: { ...body, signature: owner.sign(friendInvitePayload(body)) },
      });
    };

    // A wall-clock invite is live, so `join` reaches "waiting" — that is the fallback path
    // working. A long-expired one is refused against the same useful clock.
    const live = inviteFor(new Date(Date.now() + 60 * 60 * 1000));
    expect((await joiner.join(live)).status).toEqual({ state: "waiting" });
    const stale = inviteFor(new Date(Date.now() - 60 * 60 * 1000));
    await expect(joiner.join(stale)).rejects.toThrow(/not valid: expired/u);
  });
});

describe("a workspace switch during a build", () => {
  it("installs the workspace that was asked for, not the one that finished first", async () => {
    let requested = "workspace_old";
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = memoryScopedFiles();
    const service = createPlannerSync({
      host: {
        files: store.service as unknown as FilesService,
        relay: fakeRelay().relay,
        // The device name is asked for part-way through a build, which is where the
        // switch lands: the old build is paused while the person opens a new workspace.
        info: async () => {
          await gate;
          return { platform: "linux" };
        },
      },
      workspace: async () => requested,
      onDocumentUpdate: () => undefined,
      onDocumentSnapshot: () => null,
      now: () => now,
    });
    running.push(service);

    const first = service.info();
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The person switches workspace while that build is still in flight.
    requested = "workspace_new";
    const second = service.info();
    release();

    const before = await first;
    const after = await second;

    expect(before.workspaceId).toBe(syncWorkspaceId("workspace_old"));
    expect(after.workspaceId).toBe(syncWorkspaceId("workspace_new"));
  });
});

describe("dispose during a build", () => {
  it("closes the build instead of leaving a lifecycle to reconnect", async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = memoryScopedFiles();
    const relay = fakeRelay();
    const service = createPlannerSync({
      host: {
        files: store.service as unknown as FilesService,
        relay: relay.relay,
        info: async () => {
          await gate;
          return { platform: "linux" };
        },
      },
      workspace: async () => "workspace_1",
      onDocumentUpdate: () => undefined,
      onDocumentSnapshot: () => null,
      now: () => now,
    });
    running.push(service);

    const pending = service.info();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await service.dispose();
    release();

    expect((await pending).status).toEqual({ state: "off" });
    // The lifecycle the build made was closed, so it never joined the relay.
    expect(relay.sent).toHaveLength(0);
    expect((await service.info()).status).toEqual({ state: "off" });
  });
});

// Dispose the services this suite started, after each test's assertions have run.
afterEach(async () => {
  for (const service of running.splice(0)) await service.dispose();
});
