import { access, copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentStoreError } from "../errors.js";
import { MainDocumentStore, type StoredDocument } from "./store.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** A document whose bytes and snapshot are both its one string value. */
class FixtureDocument implements StoredDocument<string> {
  #value: string;

  constructor(value = "one") {
    this.#value = value;
  }

  get value(): string {
    return this.#value;
  }

  set value(next: string) {
    this.#value = next;
  }

  snapshot(): Uint8Array {
    return encoder.encode(this.#value);
  }

  applyUpdate(update: Uint8Array): void {
    this.#value = decoder.decode(update);
  }

  getSnapshot(): string {
    return this.#value;
  }
}

const cleanups: string[] = [];
let directory = "";

async function fixture() {
  directory = await mkdtemp(join(tmpdir(), "suite-document-runtime-"));
  cleanups.push(directory);
  return {
    doc: new FixtureDocument(),
    path: join(directory, "fixture.document"),
    tempPath: join(directory, "fixture.document.tmp"),
    backupPath: join(directory, "fixture.backup.document"),
  };
}

beforeEach(async () => {
  directory = "";
});

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(cleanups.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("MainDocumentStore", () => {
  it("should write through a temp file and rename it into place", async () => {
    const { doc, path, tempPath } = await fixture();
    const store = new MainDocumentStore({
      doc,
      path,
      tempPath,
      serialize: (current) => current.getSnapshot(),
    });

    await store.flush();

    expect(await readFile(path, "utf8")).toBe("one");
    await expect(access(tempPath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("should keep the previous file in the backup before the rename", async () => {
    const { doc, path, backupPath } = await fixture();
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: (current) => current.getSnapshot(),
      backup: async (current) => {
        try {
          await copyFile(current, backupPath);
        } catch {
          // First save: there is no previous file to keep.
        }
      },
    });

    await store.flush();
    await expect(access(backupPath)).rejects.toMatchObject({ code: "ENOENT" });

    doc.value = "two";
    await store.flush();

    expect(await readFile(backupPath, "utf8")).toBe("one");
    expect(await readFile(path, "utf8")).toBe("two");
  });

  it("should copy before the temp write when the app asks for that order", async () => {
    const { doc, path, tempPath } = await fixture();
    let tempExisted = false;
    const store = new MainDocumentStore({
      doc,
      path,
      tempPath,
      serialize: (current) => current.getSnapshot(),
      backupOrder: "before-temp",
      backup: async () => {
        tempExisted = await access(tempPath).then(
          () => true,
          () => false,
        );
      },
    });

    await store.flush();

    expect(tempExisted).toBe(false);
    expect(await readFile(path, "utf8")).toBe("one");
  });

  it("should debounce a burst of edits into one save", async () => {
    vi.useFakeTimers();
    const { doc, path } = await fixture();
    const serialize = vi.fn((current: FixtureDocument) => current.getSnapshot());
    const store = new MainDocumentStore({ doc, path, serialize });

    store.scheduleSave();
    await vi.advanceTimersByTimeAsync(200);
    store.scheduleSave();
    await vi.advanceTimersByTimeAsync(399);

    await expect(access(path)).rejects.toMatchObject({ code: "ENOENT" });

    await vi.advanceTimersByTimeAsync(1);
    await store.flush();

    expect(serialize).toHaveBeenCalled();
    expect(await readFile(path, "utf8")).toBe("one");
  });

  it("should flush a pending save immediately and keep the chain alive after a failure", async () => {
    const { doc, path } = await fixture();
    let failing = true;
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: (current) => {
        if (failing) throw new Error("disk full");
        return current.getSnapshot();
      },
      logWriteError: () => {},
    });

    store.scheduleSave();
    await store.flush();

    expect(store.lastError).toBe("disk full");
    await expect(access(path)).rejects.toMatchObject({ code: "ENOENT" });

    failing = false;
    doc.value = "recovered";
    await store.flush();

    expect(store.lastError).toBeNull();
    expect(await readFile(path, "utf8")).toBe("recovered");
  });

  it("should apply a committed update and export the same serialized bytes", async () => {
    const { doc, path } = await fixture();
    const target = join(directory, "export.document");
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: (current) => current.getSnapshot(),
    });

    store.commit(encoder.encode("two"));
    await store.flush();
    await store.exportTo(target);

    expect(store.getSnapshot()).toBe("two");
    expect(Buffer.from(store.snapshot())).toEqual(Buffer.from("two"));
    expect(await readFile(target, "utf8")).toBe("two");
    expect(await readFile(path, "utf8")).toBe("two");
  });

  it("should refuse settled() when the last write failed, and resolve it when one succeeds", async () => {
    // A caller that awaited `settled` after a boundary is asking "did it reach disk?". A
    // failure that resolved would answer yes to a write that never happened.
    const { doc, path } = await fixture();
    let failing = true;
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: (current) => {
        if (failing) throw new Error("disk full");
        return current.getSnapshot();
      },
      logWriteError: () => {},
    });

    store.scheduleSave();
    await store.flush();
    await expect(store.settled()).rejects.toThrow("disk full");

    failing = false;
    doc.value = "recovered";
    await store.flush();
    await expect(store.settled()).resolves.toBeUndefined();
  });

  it("should fail writeEffect with a DocumentStoreError rather than dying", async () => {
    // `Effect.promise` turns a rejecting promise into a defect, so the declared error channel
    // was empty: `Effect.result` could only ever show a Die, and a caller that switched on
    // `_tag` was reading a channel nothing could enter.
    const { doc, path } = await fixture();
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: () => {
        throw new Error("disk full");
      },
      logWriteError: () => {},
    });

    const outcome = await Effect.runPromise(Effect.result(store.writeEffect()));
    expect(outcome._tag).toBe("Failure");
    if (outcome._tag !== "Failure") throw new Error("the write was reported as settled");
    expect(outcome.failure).toBeInstanceOf(DocumentStoreError);
    expect(outcome.failure._tag).toBe("DocumentStoreError");
    expect(outcome.failure.operation).toBe("serialize");
    expect(outcome.failure.message).toBe("disk full");
  });

  it("should hand settled() the failure the write recorded, not a rebuilt one", async () => {
    // The operation and the rejection under it are what a caller needs to say which step
    // failed; rebuilding from the message string loses both.
    const { doc, path } = await fixture();
    const rejecting: Array<{ code: string }> = [];
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: (current) => current.getSnapshot(),
      prepareDirectory: () => {
        const error = Object.assign(new Error("disk full"), { code: "ENOSPC" });
        rejecting.push(error);
        return Promise.reject(error);
      },
      logWriteError: () => {},
    });

    await store.flush();
    const caught = await store.settled().then(
      () => null,
      (error: unknown) => error,
    );
    expect(caught).toBeInstanceOf(DocumentStoreError);
    if (!(caught instanceof DocumentStoreError)) throw new Error("settled rebuilt the failure");
    expect(caught.operation).toBe("prepare");
    // The rejection itself, not a string made from it.
    expect(caught.cause).toBe(rejecting[0]);
    expect(caught.cause).toMatchObject({ code: "ENOSPC" });
  });

  it("should serialise a promise write and an Effect write on one chain", async () => {
    // Two callers asking at once — one through `flush`, one through `writeEffect` — must take
    // turns. If the Effect path skipped the chain, both would write from the same snapshot and
    // the slower one would win.
    const { doc, path } = await fixture();
    let active = 0;
    let most = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const store = new MainDocumentStore({
      doc,
      path,
      serialize: (current) => current.getSnapshot(),
      prepareDirectory: async () => {
        active += 1;
        most = Math.max(most, active);
        await gate;
        active -= 1;
      },
    });

    const viaFlush = store.flush();
    const viaEffect = Effect.runPromise(store.writeEffect());
    await Promise.resolve();
    release();
    await Promise.all([viaFlush, viaEffect]);

    expect(most).toBe(1);
  });

  it("should write the same fixture bytes before and after a second save", async () => {
    const { doc, path } = await fixture();
    const fixtureBytes = '{\n  "format": "suite.document-runtime.fixture",\n  "value": "one"\n}\n';
    const store = new MainDocumentStore({ doc, path, serialize: () => fixtureBytes });

    await store.flush();
    const first = await readFile(path, "utf8");

    await store.flush();
    const second = await readFile(path, "utf8");

    expect(first).toBe(fixtureBytes);
    expect(second).toBe(first);
  });
});
