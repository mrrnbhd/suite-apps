import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { FileStoreError, joinUnderRoot, LockTable, MINIAPP_FILE_MAX_BYTES } from "./core.js";

/**
 * The pure half of the miniapp-file rules.
 *
 * Suite Go's WebView cannot import the Node-backed store, so it imports this
 * entry instead. These tests pin what both superapps must refuse, and prove the
 * entry has no Node dependency by using it without a filesystem.
 */
describe("miniapp file core", () => {
  it("joins a validated path under a superapp root", () => {
    expect(joinUnderRoot("miniapp-files/alpha", "notes/today.txt")).toBe(
      "miniapp-files/alpha/notes/today.txt",
    );
    expect(joinUnderRoot("miniapp-files/alpha/", "", true)).toBe("miniapp-files/alpha/");
  });

  it("refuses a climb before it joins anything", () => {
    expect(() => joinUnderRoot("miniapp-files/alpha", "../beta/secret")).toThrow(FileStoreError);
    expect(() => joinUnderRoot("miniapp-files/alpha", "/etc/passwd")).toThrow(FileStoreError);
  });

  it("keeps one writer per path", async () => {
    const table = new LockTable();
    const lock = table.acquire("notes.txt", "alpha");

    expect(table.isLocked("notes.txt")).toBe(true);
    expect(() => table.acquire("notes.txt", "alpha")).toThrow(FileStoreError);

    await lock.release();
    expect(table.isLocked("notes.txt")).toBe(false);
  });

  it("takes no lock until the effect is run", async () => {
    const table = new LockTable();
    // Building the effect is not taking the lock: a caller that never runs it has not
    // reserved the path. `acquireEffect` took the lock in its constructor before.
    const pending = table.acquireEffect("notes.txt", "alpha");
    expect(table.isLocked("notes.txt")).toBe(false);

    const lock = await Effect.runPromise(pending);
    expect(table.isLocked("notes.txt")).toBe(true);
    await lock.release();
  });

  it("fails the second run rather than minting two tokens for one path", async () => {
    const table = new LockTable();
    const pending = table.acquireEffect("notes.txt", "alpha");
    await Effect.runPromise(pending);

    // Re-running the same effect must see the lock it already took.
    await expect(Effect.runPromise(pending)).rejects.toBeInstanceOf(FileStoreError);
  });

  it("releases every lock one owner holds", () => {
    const table = new LockTable();
    table.acquire("a.txt", "alpha");
    table.acquire("b.txt", "alpha");
    table.acquire("c.txt", "beta");

    table.releaseAll("alpha");

    expect(table.isLocked("a.txt")).toBe(false);
    expect(table.isLocked("c.txt")).toBe(true);
  });

  it("publishes the one byte cap a superapp must share", () => {
    expect(MINIAPP_FILE_MAX_BYTES).toBe(256 * 1024 * 1024);
  });
});
