import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { SyncStoreError } from "../errors.js";
import { createContactsStore } from "./contacts.js";
import { createCursorStore } from "./cursor.js";
import { createPendingStore } from "./pending.js";
import type { SyncStoreFiles } from "./port.js";
import { createRelayConfigStore } from "./relayConfig.js";

/**
 * The store layer's typed refusals and its Effect edge.
 *
 * The stores still hand the miniapps a `Promise`, so the round-trip tests in `stores.test.ts`
 * stay the contract those callers see. These prove the half that is new: a read that rejects
 * is a `SyncStoreError` on the error track, and the Effect method beside each `Promise` one is
 * the same store.
 */

const workspaceId = "a".repeat(64);

function port(overrides: Partial<SyncStoreFiles> = {}): SyncStoreFiles & {
  readonly written: Map<string, Uint8Array>;
} {
  const written = new Map<string, Uint8Array>();
  return {
    written,
    read: (path) => Promise.resolve(written.get(path) ?? null),
    write: (path, bytes) => {
      written.set(path, new Uint8Array(bytes));
      return Promise.resolve();
    },
    remove: (path) => {
      written.delete(path);
      return Promise.resolve();
    },
    ...overrides,
  };
}

describe("the sync store's typed refusals", () => {
  it("reports a rejected read as a SyncStoreError naming the record", async () => {
    const files = port({
      read: () => Promise.reject(new Error("the host said no")),
    });
    const store = createCursorStore(files, workspaceId);

    const outcome = await Effect.runPromise(Effect.result(store.loadEffect()));
    expect(outcome._tag).toBe("Failure");
    if (outcome._tag !== "Failure") throw new Error("the read did not fail");
    expect(outcome.failure).toBeInstanceOf(SyncStoreError);
    expect(outcome.failure.store).toBe("cursor");
    expect(outcome.failure.operation).toBe("read");
    expect(outcome.failure.message).toBe("The cursor file could not be read.");
    expect(outcome.failure.cause).toBeInstanceOf(Error);
  });

  it("reports a rejected write as a SyncStoreError naming the operation", async () => {
    const files = port({
      write: () => Promise.reject(new Error("disk is full")),
    });
    const store = createCursorStore(files, workspaceId);

    const outcome = await Effect.runPromise(Effect.result(store.saveEffect(3)));
    expect(outcome._tag).toBe("Failure");
    if (outcome._tag !== "Failure") throw new Error("the write did not fail");
    expect(outcome.failure.operation).toBe("write");
    expect(outcome.failure.message).toBe("The cursor file could not be written.");
  });

  it("rejects rather than throwing for an input the contact book refuses", async () => {
    // A `Promise`-returning method that throws before returning rejects nobody: the caller's
    // `catch` never runs and the throw escapes the bridge. The book validates its input, so
    // the call returns a refused promise and the caller sees the tagged failure.
    const store = createContactsStore(port());
    const pending = store.remember([], { code: "not-a-code", name: "x", publicKey: "y" } as never);
    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).rejects.toMatchObject({ _tag: "SyncStoreError" });
  });

  it("tells a mistyped friend code apart from a file that could not be written", async () => {
    // The book's refusal is a sentence about the code somebody typed; relabelling it as a file
    // failure sends them to look at a file instead of at the field in front of them.
    const store = createContactsStore(port());
    const caught = await store.remember([], { code: "not-a-code", name: "x" } as never).then(
      () => null,
      (error: unknown) => error,
    );
    expect(caught).toBeInstanceOf(SyncStoreError);
    if (!(caught instanceof SyncStoreError)) throw new Error("the book did not refuse");
    expect(caught.message).not.toContain("could not be written");
    expect(caught.message).toContain("symbols");
    expect(caught.corrupt).toBe(false);
  });

  it("rejects rather than throwing for a key package the library refuses", async () => {
    const store = createPendingStore(port(), workspaceId);
    const pending = store.save(
      { name: "x", keyPackage: {} as never, privateKeys: {} as never },
      "ws://127.0.0.1:8787/sync",
    );
    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).rejects.toMatchObject({ _tag: "SyncStoreError" });
  });

  it("keeps the Promise method as an edge over the same Effect", async () => {
    const files = port();
    const store = createCursorStore(files, workspaceId);

    await store.save(4);
    expect(await store.load()).toBe(4);
    // The cursor is stored under the shared layout, byte for byte what the reader expects.
    expect([...files.written.keys()]).toEqual([`sync/cursors/${workspaceId}.json`]);
  });

  it("reports a damaged file as corrupt rather than as nothing saved", async () => {
    const files = port();
    files.written.set(
      `sync/cursors/${workspaceId}.json`,
      new TextEncoder().encode('{"version":1,"index":-1}'),
    );
    const store = createCursorStore(files, workspaceId);

    const outcome = await Effect.runPromise(Effect.result(store.loadEffect()));
    expect(outcome._tag).toBe("Failure");
    if (outcome._tag !== "Failure") throw new Error("the corrupt file was read as empty");
    expect(outcome.failure.corrupt).toBe(true);
    expect(outcome.failure.message).toBe("The cursor file exists but could not be understood.");

    const caught = await store.load().then(
      () => null,
      (error: unknown) => error,
    );
    expect(caught).toBeInstanceOf(SyncStoreError);
  });

  it("decodes a stored relay pin into the one fingerprint form the protocol compares", async () => {
    const files = port();
    files.written.set(
      `sync/relays/${workspaceId}.json`,
      new TextEncoder().encode(
        JSON.stringify({ version: 1, host: "wss://relay.test/sync", fingerprint: "ab".repeat(32) }),
      ),
    );
    const store = createRelayConfigStore(files, workspaceId);

    const loaded = await Effect.runPromise(store.loadEffect());
    expect(loaded?.host).toBe("wss://relay.test/sync");
    expect(loaded?.fingerprint).toBe(
      "AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB:AB",
    );
  });
});
