import { type ConsentHarness, describeConsentRecord } from "@suite/superapp-runtime/policy/testing";
import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "../contract/index.js";
import { CONSENT_KEY, keyValueConsentStorage, openConsentRecord } from "./consent.js";

/**
 * The shared consent rules against Go's key-value adapter.
 *
 * These are the same assertions the desktop runs, opened through the shell's
 * store instead of a file, so the two superapps cannot drift apart silently.
 */

function memoryStore(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => {
      values.set(key, value);
    },
    delete: async (key) => {
      values.delete(key);
    },
    keys: async () => [...values.keys()],
  };
}

let store: KeyValueStore = memoryStore();

const harness: ConsentHarness = {
  name: "the Go key-value store",
  denialSentence: "Recent documents are off; this app may not read the superapp's recent list.",

  async setUp() {
    store = memoryStore();
  },

  async tearDown() {
    store = memoryStore();
  },

  async open(raw = null, options = {}) {
    if (raw !== null) await store.set(CONSENT_KEY, raw);
    const openRecord = (next = options) => openConsentRecord(store, next);
    return {
      record: await openRecord(),
      read: () => store.get(CONSENT_KEY),
      reopen: (next) => openRecord(next),
      quarantined: async () =>
        (await store.keys()).some((key) => key.startsWith(`${CONSENT_KEY}.corrupt-`)),
    };
  },
};

describeConsentRecord(harness);

describe("the key-value adapter", () => {
  it("holds the record under the shell key and quarantines beside it", async () => {
    const adapter = memoryStore();
    const storage = keyValueConsentStorage(adapter);

    expect(await storage.read()).toBeNull();

    await storage.write("record");
    expect(await adapter.get(CONSENT_KEY)).toBe("record");

    await storage.quarantine();
    expect(await adapter.get(CONSENT_KEY)).toBeNull();
    expect((await adapter.keys()).some((key) => key.startsWith(`${CONSENT_KEY}.corrupt-`))).toBe(
      true,
    );
  });
});
