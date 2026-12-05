import { describe, expect, it } from "vitest";
import { FIRST_RUN_KEY, readFirstRun } from "./onboarding.js";
import { isGoFirstRun, resetGoSuite } from "./reset.js";

interface MemoryStore {
  readonly keys: Map<string, string>;
  readonly files: Map<string, Uint8Array>;
  readonly documents: { id: string; moduleId: string }[];
  readonly miniapps: string[];
  identity: string | null;
}

function memory(): MemoryStore {
  return {
    keys: new Map([
      ["suite-go:shell:tabs", "tabs"],
      ["suite-go:shell:theme", '{"preset":"suite"}'],
      ["suite-go:shell:density", "cozy"],
      ["suite-go:shell:first-run", "done"],
      ["suite-go:screens:index", "home"],
      ["suite-go:recents:list", "[]"],
      ["unrelated", "kept"],
    ]),
    files: new Map([["miniapp-files/suite/canvas/a.png", Uint8Array.of(1, 2, 3)]]),
    documents: [{ id: "doc-1", moduleId: "planner" }],
    miniapps: ["planner", "budget"],
    identity: '{"secretKey":"secret"}',
  };
}

function stores(store: MemoryStore, overrides: Partial<Parameters<typeof resetGoSuite>[0]> = {}) {
  return {
    keys: [...store.keys.keys()],
    removeKey: (key: string) => {
      store.keys.delete(key);
    },
    cancelReminders: async () => undefined,
    clearDocuments: async () => {
      store.documents.splice(0, store.documents.length);
    },
    removeMiniappFiles: async () => {
      store.files.clear();
    },
    removeIdentity: async () => {
      store.identity = null;
    },
    removeMiniapps: async () => {
      store.miniapps.splice(0, store.miniapps.length);
    },
    ...overrides,
  };
}

describe("the Suite Go Reset Suite adapter", () => {
  it("empties every store the shell owns", async () => {
    const store = memory();
    const result = await resetGoSuite(stores(store));

    expect(result.removedKeys).toBe(6);
    expect([...store.keys.keys()]).toEqual(["unrelated"]);
    expect(store.documents).toEqual([]);
    expect(store.files.size).toBe(0);
    expect(store.miniapps).toEqual([]);
  });

  it("removes the device identity and the first-run flag, so the wizard returns", async () => {
    const store = memory();
    await resetGoSuite(stores(store));

    expect(store.identity).toBeNull();
    expect(store.keys.has(FIRST_RUN_KEY)).toBe(false);
    expect(isGoFirstRun([...store.keys.keys()])).toBe(true);
    expect(
      readFirstRun({
        getItem: (key) => store.keys.get(key) ?? null,
        setItem: (key, value) => {
          store.keys.set(key, value);
        },
      }),
    ).toBe(true);
  });

  it("keeps a key that is not the shell's", async () => {
    const store = memory();
    await resetGoSuite(stores(store));

    expect(store.keys.get("unrelated")).toBe("kept");
  });

  it("cancels OS reminders before clearing the stores", async () => {
    const store = memory();
    const order: string[] = [];

    await resetGoSuite(
      stores(store, {
        cancelReminders: async () => {
          order.push("reminders");
        },
        removeKey: (key) => {
          order.push(`key:${key}`);
          store.keys.delete(key);
        },
      }),
    );

    expect(order[0]).toBe("reminders");
    expect(order.slice(1).every((step) => step.startsWith("key:"))).toBe(true);
  });

  it("leaves the stores alone when the reminder cancellation fails", async () => {
    const store = memory();
    await expect(
      resetGoSuite(
        stores(store, {
          cancelReminders: async () => {
            throw new Error("the alarm service refused");
          },
        }),
      ),
    ).rejects.toThrow("the alarm service refused");

    expect(store.keys.size).toBe(7);
    expect(store.documents).toHaveLength(1);
    expect(store.miniapps).toHaveLength(2);
    expect(store.identity).not.toBeNull();
  });

  it("reports a failure instead of claiming the wipe finished", async () => {
    const store = memory();
    await expect(
      resetGoSuite(
        stores(store, {
          removeIdentity: async () => {
            throw new Error("the identity file is busy");
          },
        }),
      ),
    ).rejects.toThrow("the identity file is busy");
    expect(store.identity).not.toBeNull();
  });
});
