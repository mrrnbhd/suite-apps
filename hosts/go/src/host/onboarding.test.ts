import { describe, expect, it } from "vitest";
import { completeFirstRun, FIRST_RUN_KEY, readFirstRun } from "./onboarding.js";
import { resetGoSuite } from "./reset.js";

/** The two methods this module uses, over a Map so a test never touches a browser. */
function memory(entries: readonly (readonly [string, string])[] = []) {
  const values = new Map(entries);
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("Suite Go's first-run flag", () => {
  it("is true on a fresh install with no key", () => {
    expect(readFirstRun(memory())).toBe(true);
  });

  it("stays true while setup is in progress, so a relaunch starts at the apps step", () => {
    const store = memory();
    // Steps and selections live in the component, not the profile, so a partial run
    // writes nothing. Only completion changes the flag.
    expect(readFirstRun(store)).toBe(true);
    expect(store.values.size).toBe(0);
    expect(readFirstRun(store)).toBe(true);
  });

  it("is false after the wizard completes", () => {
    const store = memory();
    completeFirstRun(store);
    expect(store.values.get(FIRST_RUN_KEY)).toBe("done");
    expect(readFirstRun(store)).toBe(false);
  });

  it("treats an unexpected stored value as unfinished", () => {
    expect(readFirstRun(memory([[FIRST_RUN_KEY, "maybe"]]))).toBe(true);
  });

  it("returns to the wizard after Reset Suite clears the shell's keys", async () => {
    const store = memory([
      [FIRST_RUN_KEY, "done"],
      ["suite-go:shell:theme", '{"preset":"suite","mode":"system"}'],
      ["suite-go:shell:density", "cozy"],
      ["unrelated", "kept"],
    ]);

    await resetGoSuite({
      keys: [...store.values.keys()],
      removeKey: (key) => {
        store.values.delete(key);
      },
      cancelReminders: async () => undefined,
      clearDocuments: async () => undefined,
      removePackFiles: async () => undefined,
      removeIdentity: async () => undefined,
      removePacks: async () => undefined,
    });

    expect(store.values.has(FIRST_RUN_KEY)).toBe(false);
    expect(readFirstRun(store)).toBe(true);
    expect(store.values.get("unrelated")).toBe("kept");
  });
});
