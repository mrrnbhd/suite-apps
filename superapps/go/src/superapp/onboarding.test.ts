import { describe, expect, it } from "vitest";
import {
  completeFirstRun,
  FIRST_RUN_KEY,
  firstRunDecision,
  firstRunRecord,
  isExistingProfile,
  markFirstRunStarted,
  probeFailureDecision,
  readFirstRun,
} from "./onboarding.js";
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

describe("Suite Go's first-run record", () => {
  it("is new on a fresh install with no key", () => {
    expect(firstRunRecord(memory())).toBe("new");
    expect(readFirstRun(memory())).toBe(true);
  });

  it("stays started while setup is in progress, so a relaunch keeps the wizard", () => {
    const store = memory();
    markFirstRunStarted(store);
    expect(firstRunRecord(store)).toBe("started");
    expect(readFirstRun(store)).toBe(true);
    // A relaunch reads the same value before any profile evidence is considered.
    expect(firstRunRecord(store)).toBe("started");
  });

  it("is done after the wizard completes", () => {
    const store = memory();
    completeFirstRun(store);
    expect(store.values.get(FIRST_RUN_KEY)).toBe("done");
    expect(firstRunRecord(store)).toBe("done");
    expect(readFirstRun(store)).toBe(false);
  });

  it("never downgrades a completed profile back to started", () => {
    const store = memory();
    completeFirstRun(store);
    markFirstRunStarted(store);
    expect(firstRunRecord(store)).toBe("done");
  });

  it("treats an unexpected stored value as new", () => {
    expect(firstRunRecord(memory([[FIRST_RUN_KEY, "maybe"]]))).toBe("new");
  });
});

describe("the first-run upgrade migration", () => {
  it("keeps the wizard for a genuinely fresh profile", () => {
    expect(isExistingProfile({ hasDocuments: false, hasTheme: false, hasMiniapps: false })).toBe(
      false,
    );
  });

  it.each([
    ["documents", { hasDocuments: true, hasTheme: false, hasMiniapps: false }],
    ["a theme choice", { hasDocuments: false, hasTheme: true, hasMiniapps: false }],
    ["installed apps", { hasDocuments: false, hasTheme: false, hasMiniapps: true }],
  ])("treats an existing profile with %s as already set up", (_label, evidence) => {
    expect(isExistingProfile(evidence)).toBe(true);
  });

  it("migrates a keyless profile with documents, theme or miniapps to the chrome", () => {
    expect(
      firstRunDecision("new", { hasDocuments: true, hasTheme: false, hasMiniapps: false }),
    ).toBe("chrome");
    expect(
      firstRunDecision("new", { hasDocuments: false, hasTheme: true, hasMiniapps: false }),
    ).toBe("chrome");
    expect(
      firstRunDecision("new", { hasDocuments: false, hasTheme: false, hasMiniapps: true }),
    ).toBe("chrome");
  });

  it("shows the wizard to a keyless profile with no history", () => {
    expect(
      firstRunDecision("new", { hasDocuments: false, hasTheme: false, hasMiniapps: false }),
    ).toBe("wizard");
    expect(firstRunDecision("new", null)).toBe("inspect");
  });

  it("keeps a started profile on the wizard even after setup evidence appears", () => {
    expect(
      firstRunDecision("started", { hasDocuments: false, hasTheme: true, hasMiniapps: false }),
    ).toBe("wizard");
    expect(
      firstRunDecision("started", { hasDocuments: true, hasTheme: true, hasMiniapps: true }),
    ).toBe("wizard");
  });

  it("sends a done profile to the chrome", () => {
    expect(firstRunDecision("done", null)).toBe("chrome");
  });

  it("keeps an existing profile out of setup when the document probe fails", () => {
    expect(probeFailureDecision({ hasTheme: true, hasMiniapps: false })).toBe("chrome");
    expect(probeFailureDecision({ hasTheme: false, hasMiniapps: true })).toBe("chrome");
    expect(probeFailureDecision({ hasTheme: true, hasMiniapps: true })).toBe("chrome");
    // With no other evidence the shell shows the retryable screen; it does not
    // claim the profile is fresh and it does not write `started`.
    expect(probeFailureDecision({ hasTheme: false, hasMiniapps: false })).toBe("inspect");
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
      removeMiniappFiles: async () => undefined,
      removeIdentity: async () => undefined,
      removeMiniapps: async () => undefined,
    });

    expect(store.values.has(FIRST_RUN_KEY)).toBe(false);
    expect(firstRunRecord(store)).toBe("new");
    expect(readFirstRun(store)).toBe(true);
    expect(store.values.get("unrelated")).toBe("kept");
  });
});
