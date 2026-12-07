import type { FileHandle, FilesService, RelayConnection } from "@suite/miniapp-runtime";
import { createDeviceIdentity, createWorkspaceGroup, RELAY_PROTOCOL_VERSION } from "@suite/sync";
import { createSyncStoresFor } from "@suite/miniapp-runtime/relay";
import { describe, expect, it, vi } from "vitest";

import { createPackSyncAdapter } from "./adapter.js";
import { packStoreFiles } from "./files.js";

const workspaceId = "a".repeat(64);
const relayUrl = "ws://127.0.0.1:8787/sync";

/** The pack's `files` root, and the two handles a recovery errand needs. */
function fakeFiles(): FilesService & {
  readonly map: Map<string, Uint8Array>;
  readonly openQueue: Array<Uint8Array | null>;
  readonly saved: Array<{ name: string; bytes: Uint8Array }>;
} {
  const map = new Map<string, Uint8Array>();
  const openQueue: Array<Uint8Array | null> = [];
  const saved: Array<{ name: string; bytes: Uint8Array }> = [];

  const handleOf = (name: string, bytes: Uint8Array): FileHandle => {
    let contents = new Uint8Array(bytes);
    return {
      get info() {
        return { name, size: contents.byteLength, mtimeMs: 1_000 };
      },
      async read() {
        return new Uint8Array(contents);
      },
      async write(next) {
        contents = new Uint8Array(next);
      },
      async close() {},
    };
  };

  return {
    map,
    openQueue,
    saved,
    async list() {
      return [...map.entries()].map(([path, bytes]) => ({
        path,
        name: path.split("/").at(-1) ?? path,
        kind: "file" as const,
        size: bytes.byteLength,
        mtimeMs: 1_000,
      }));
    },
    async stat(path) {
      const bytes = map.get(path);
      return bytes === undefined
        ? null
        : {
            path,
            name: path.split("/").at(-1) ?? path,
            kind: "file" as const,
            size: bytes.byteLength,
            mtimeMs: 1_000,
          };
    },
    async mkdir() {},
    async read(path) {
      // The bridge file service throws for a missing path, which is why the quarantine
      // treats a refused read as "nothing to preserve" rather than failing the move.
      const bytes = map.get(path);
      if (bytes === undefined) throw new Error("not-found");
      return new Uint8Array(bytes);
    },
    async write(path, bytes) {
      map.set(path, new Uint8Array(bytes));
      return {
        path,
        name: path.split("/").at(-1) ?? path,
        kind: "file" as const,
        size: bytes.byteLength,
        mtimeMs: 1_000,
      };
    },
    async rename(from, to) {
      const bytes = map.get(from);
      if (bytes === undefined) throw new Error("not-found");
      map.delete(from);
      map.set(to, bytes);
    },
    async remove(path) {
      map.delete(path);
    },
    async backup(path) {
      return path;
    },
    async lock(path) {
      return { path, release: async () => undefined };
    },
    async pickOpen() {
      const next = openQueue.shift();
      return next === undefined || next === null ? null : handleOf("way-back-in.json", next);
    },
    async pickSave(suggestedName) {
      let contents = new Uint8Array();
      return {
        get info() {
          return { name: suggestedName, size: contents.byteLength, mtimeMs: 1_000 };
        },
        async read() {
          return new Uint8Array(contents);
        },
        async write(bytes: Uint8Array) {
          contents = new Uint8Array(bytes);
          saved.push({ name: suggestedName, bytes: contents });
        },
        async close() {},
      } satisfies FileHandle;
    },
    async importFile() {
      throw new Error("no import");
    },
    async importFolder() {
      return null;
    },
  };
}

function fakeRelay() {
  const connects: Array<{ url: string; certificateSha256?: string }> = [];
  const sent: string[] = [];
  let deliver: ((frame: Uint8Array) => void) | null = null;

  const relay = {
    async connect(options: { url: string; certificateSha256?: string }) {
      connects.push(options);
      return {
        async send(frame: Uint8Array) {
          sent.push(new TextDecoder().decode(frame));
        },
        onFrame(listener: (frame: Uint8Array) => void) {
          deliver = listener;
          return () => undefined;
        },
        onClose() {
          return () => undefined;
        },
        async close() {},
      } satisfies RelayConnection;
    },
  };

  return {
    relay,
    connects,
    sent,
    emit(message: unknown) {
      deliver?.(new TextEncoder().encode(JSON.stringify(message)));
    },
  };
}

async function seedGroup(files: FilesService) {
  const identity = await createDeviceIdentity("this laptop");
  const group = await createWorkspaceGroup(workspaceId, identity);
  await createSyncStoresFor(packStoreFiles(files), workspaceId).group.save(group);
  return { identity, group };
}

function joined(epoch: number) {
  return {
    type: "joined",
    protocolVersion: RELAY_PROTOCOL_VERSION,
    workspaceId,
    newestEpoch: epoch,
    frames: 0,
    members: [{ deviceId: "b".repeat(64), name: "the other laptop", role: "editor" }],
  };
}

describe("the pack's sync adapter", () => {
  it("answers a damaged record with a sentence and the record, not a rejected boot", async () => {
    // `ensure()` used to await `createPackSyncService` with no catch, so a damaged record
    // rejected every call: `status()` threw, nothing drew, and the pill said local. The strict
    // rule is right; leaving it with no door was not. This is the sentence and the fact.
    const files = fakeFiles();
    files.map.set(`sync/groups/${workspaceId}.mls`, new TextEncoder().encode("not a group"));
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });

    const info = await adapter.status();
    expect(info.status.state).toBe("off");
    expect(info.unreadable).toEqual({
      store: "group",
      message: "The group file exists but could not be understood.",
      corrupt: true,
    });
    expect(info.problem).toBe("The group file exists but could not be understood.");
  });

  it("reports a refused read without offering to move the record aside", async () => {
    // A permission failure answers the same question as corruption — the workspace may be
    // shared — but moving the bytes aside cannot fix it. The pill must not say "local", and
    // the quarantine door must stay closed.
    const files = fakeFiles();
    const groupPath = `sync/groups/${workspaceId}.mls`;
    files.map.set(groupPath, new TextEncoder().encode("not a group"));
    const read = files.read.bind(files);
    files.read = async (path) => {
      if (path === groupPath) throw new Error("permission denied");
      return read(path);
    };
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });

    const info = await adapter.status();
    expect(info.unreadable).toEqual({
      store: "group",
      message: "The group file could not be read.",
      corrupt: false,
    });

    const refused = await adapter.quarantineRecord("group");
    expect(refused.problem).toBe("Only a damaged record can be moved aside.");
    expect(files.map.has(groupPath)).toBe(true);
  });

  it("quarantines the one record it reported, and only that one", async () => {
    const files = fakeFiles();
    files.map.set(`sync/groups/${workspaceId}.mls`, new TextEncoder().encode("not a group"));
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });
    await adapter.status();

    // A record the host did not report is not the caller's to wipe, even by name: the door is
    // for the damage that was found, not a general reset button.
    const refused = await adapter.quarantineRecord("contacts");
    expect(refused.unreadable?.store).toBe("group");
    expect(files.map.has(`sync/groups/${workspaceId}.mls`)).toBe(true);

    const quarantined = await adapter.quarantineRecord("group");
    expect(files.map.has(`sync/groups/${workspaceId}.mls`)).toBe(false);
    expect(quarantined.unreadable).toBeUndefined();
    expect(quarantined.problem).toBeUndefined();

    // The damaged bytes are kept beside the original, not deleted: the group file is the
    // membership, so destroying it is the silent drop the strict rule exists to prevent.
    const aside = [...files.map.keys()].filter((key) => key.includes(".corrupt-"));
    expect(aside).toHaveLength(1);
    expect(new TextDecoder().decode(files.map.get(aside[0]!))).toBe("not a group");
  });

  it("drops the ownership marker with the group, so it cannot claim a new one", async () => {
    // The marker says this device started the group. Quarantining the group and leaving the
    // marker would let it claim ownership of a group somebody else created, which the marker
    // exists to prevent, so the two files move together.
    const files = fakeFiles();
    files.map.set(`sync/groups/${workspaceId}.mls`, new TextEncoder().encode("not a group"));
    // The marker keeps its historical name: `<workspace>.owner`, never `<workspace>.mls.owner`.
    files.map.set(`sync/groups/${workspaceId}.owner`, new TextEncoder().encode("owned\n"));
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });
    await adapter.status();

    await adapter.quarantineRecord("group");
    expect(files.map.has(`sync/groups/${workspaceId}.mls`)).toBe(false);
    expect(files.map.has(`sync/groups/${workspaceId}.owner`)).toBe(false);
    // Both files are preserved, under names that keep the group and its marker together.
    const aside = [...files.map.keys()].filter((key) => key.includes(".corrupt-"));
    expect(aside).toHaveLength(2);
    expect(aside.some((key) => key.includes(".owner.corrupt-"))).toBe(true);
    // The stamp is a filename, so it carries no `:` from an ISO timestamp.
    expect(aside.every((key) => /\.corrupt-\d+$/u.test(key))).toBe(true);
  });

  it("leaves every file in place when a copy is interrupted", async () => {
    // Copy-then-remove: if any copy fails, the record is untouched. A per-file move would
    // already have removed the group and could leave the ownership marker behind.
    const files = fakeFiles();
    const groupPath = `sync/groups/${workspaceId}.mls`;
    const markerPath = `sync/groups/${workspaceId}.owner`;
    files.map.set(groupPath, new TextEncoder().encode("not a group"));
    files.map.set(markerPath, new TextEncoder().encode("owned\n"));
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });
    await adapter.status();

    const write = files.write.bind(files);
    let quarantineWrites = 0;
    files.write = async (path, bytes) => {
      if (path.includes(".corrupt-")) {
        quarantineWrites += 1;
        if (quarantineWrites === 2) throw new Error("the disk is full");
      }
      return write(path, bytes);
    };

    const info = await adapter.quarantineRecord("group");
    expect(info.problem).toBe("the disk is full");
    expect(info.unreadable?.store).toBe("group");
    // Nothing was removed, so the group and its marker are still together.
    expect(files.map.has(groupPath)).toBe(true);
    expect(files.map.has(markerPath)).toBe(true);
  });

  it("aborts the move on a real read failure, which is not a missing file", async () => {
    // A missing file is `null` and has nothing to preserve. A permission or I/O failure on one
    // of the group files must not be treated as absent, or the marker could move while the
    // group stayed behind.
    const files = fakeFiles();
    const groupPath = `sync/groups/${workspaceId}.mls`;
    const markerPath = `sync/groups/${workspaceId}.owner`;
    files.map.set(groupPath, new TextEncoder().encode("not a group"));
    files.map.set(markerPath, new TextEncoder().encode("owned\n"));
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });
    await adapter.status();

    const read = files.read.bind(files);
    files.read = async (path) => {
      if (path === groupPath) throw new Error("permission denied");
      return read(path);
    };

    const info = await adapter.quarantineRecord("group");
    expect(info.problem).toBe("permission denied");
    expect(files.map.has(groupPath)).toBe(true);
    expect(files.map.has(markerPath)).toBe(true);
  });

  it("keeps sync working when the damaged record is the pending join", async () => {
    // The deliberate exception: a pending join is disposable, so it never reaches the person.
    const files = fakeFiles();
    files.map.set(`sync/pending/${workspaceId}.json`, new TextEncoder().encode('{"private":{}}'));
    const adapter = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });

    const info = await adapter.status();
    expect(info.unreadable).toBeUndefined();
    expect(info.problem).toBeUndefined();
    expect(files.map.has(`sync/pending/${workspaceId}.json`)).toBe(false);
  });

  it("refuses without the relay capability, and says why", async () => {
    const adapter = createPackSyncAdapter({
      files: fakeFiles(),
      relay: undefined,
      workspaceId: () => workspaceId,
    });

    expect(adapter.enabled).toBe(false);
    const info = await adapter.enable(relayUrl);
    expect(info.status.state).toBe("off");
    expect(info.problem).toMatch(/relay connection/u);
    expect(await adapter.invite("editor")).toBeNull();
  });

  it("keeps the same device and friend code across a reload", async () => {
    const files = fakeFiles();
    const first = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });
    const before = await first.status();
    await first.dispose();

    const second = createPackSyncAdapter({
      files,
      relay: fakeRelay().relay,
      workspaceId: () => workspaceId,
    });
    const after = await second.status();

    expect(after.deviceId).toBe(before.deviceId);
    expect(after.friendCode).toBe(before.friendCode);
    expect(files.map.has("sync/identity.json")).toBe(true);
    expect(files.map.has("sync/contacts.json")).toBe(false);
  });

  it("gives the host an address and a pin, never a document", async () => {
    const files = fakeFiles();
    const { group } = await seedGroup(files);
    const host = fakeRelay();
    const adapter = createPackSyncAdapter({
      files,
      relay: host.relay,
      workspaceId: () => workspaceId,
    });

    const info = await adapter.enable(relayUrl);
    expect(info.status.state).toBe("connecting");
    await vi.waitFor(() => expect(host.sent.length).toBeGreaterThan(0));
    host.emit(joined(group.epoch));
    await vi.waitFor(async () => expect((await adapter.status()).status.state).toBe("syncing"));

    const sentinel = "a card body that must never reach the host relay";
    await adapter.publish(Array.from(new TextEncoder().encode(sentinel)));
    await vi.waitFor(() => expect(host.sent.some((line) => line.includes('"kind":"application"'))).toBe(true));

    // The request is exactly the two values the capability accepts.
    expect(host.connects).toEqual([{ url: relayUrl }]);
    expect(Object.keys(host.connects[0] ?? {}).sort()).toEqual(["url"]);
    // The frame is sealed: the bytes and the workspace's document never appear on the wire.
    expect(host.sent.join("\n")).not.toContain(sentinel);
  });
});
