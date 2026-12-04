import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ConsentHarness, describeConsentRecord } from "@suite/host-policy/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CONSENT_FILE, openConsentRecord } from "./consent.js";
import { installConsentInput } from "./firstRunInstall.js";

/**
 * The shared consent rules against the desktop's file adapter.
 *
 * The rules themselves are in `@suite/host-policy`, where both hosts run the
 * same suite; this file supplies the file beside the trust store and keeps the
 * one assertion that is about this host's wiring rather than its policy.
 */

let root = "";
let file = "";

const harness: ConsentHarness = {
  name: "the desktop file store",

  async setUp() {
    root = await mkdtemp(join(tmpdir(), "suite-desk-consent-"));
    file = join(root, CONSENT_FILE);
  },

  async tearDown() {
    await rm(root, { recursive: true, force: true });
  },

  async open(raw = null, options = {}) {
    if (raw !== null) await writeFile(file, raw, "utf8");
    const openRecord = (next = options) => openConsentRecord(file, next);
    return {
      record: await openRecord(),
      read: () => readFile(file, "utf8").catch(() => null),
      reopen: (next) => openRecord(next),
      quarantined: async () =>
        (await readdir(root).catch(() => [] as string[])).some((name) =>
          name.startsWith(`${CONSENT_FILE}.corrupt-`),
        ),
    };
  },

  denialSentence: "Recent documents are off; this app may not read the host's recent list.",
};

describeConsentRecord(harness);

describe("the desktop's install paths", () => {
  // spec: S4.2
  it("records install consent from a file install and a catalogue install through one recorder", async () => {
    // Both install paths in the main process must call the same recorder; the
    // catalogue path once skipped it, which left a catalogue install unanswered.
    const source = await readFile(new URL("./main.ts", import.meta.url), "utf8");
    const filePath = source.slice(
      source.indexOf("async function installPackFromFile"),
      source.indexOf("async function installPackFromCatalogue"),
    );
    const cataloguePath = source.slice(
      source.indexOf("async function installPackFromCatalogue"),
      source.indexOf("function catalogueActionFor"),
    );
    expect(filePath).toContain("recordInstallConsent(installed)");
    expect(cataloguePath).toContain("recordInstallConsent(installed)");
  });
});

describe("the desktop's install consent record", () => {
  beforeEach(async () => {
    await harness.setUp();
  });

  afterEach(async () => {
    await harness.tearDown();
  });

  // spec: S4.2, S2.5
  it("records only the required list, so optional relay and commands are never granted by installing", async () => {
    const handle = await harness.open();
    const pack = {
      id: "canvas",
      version: "0.1.13",
      publisher: { id: "suite" },
      // A Canvas/Planner-shaped manifest: these are required; relay and commands are optional.
      requiredCapabilities: ["documents", "files", "network", "identity.pack"],
      capabilities: ["documents", "files", "network", "identity.pack", "relay", "commands"],
    } as const;

    await handle.record.recordInstall(installConsentInput(pack));

    const base = {
      publisherId: "suite",
      packId: "canvas",
      version: "0.1.13",
      reason: "shown at install",
    };
    expect(handle.record.state({ ...base, capability: "documents" })).toBe("granted");
    expect(handle.record.entryFor({ ...base, capability: "relay" })).toBeNull();
    expect(handle.record.entryFor({ ...base, capability: "commands" })).toBeNull();

    const written = JSON.parse((await handle.read()) ?? "{}") as {
      entries: readonly { capability: string }[];
    };
    expect(written.entries.map((entry) => entry.capability).sort()).toEqual([
      "documents",
      "files",
      "identity.pack",
      "network",
    ]);
  });
});
