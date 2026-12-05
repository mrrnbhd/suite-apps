import {
  BudgetDocument,
  type CreateBudgetInput,
  decodeBudgetFile,
  encodeRecords,
} from "./core/index.js";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { type BudgetMiniapp, type BudgetSuperapp, createBudgetMiniapp } from "./runtime";
import {
  type MemoryDocuments,
  type MemoryFiles,
  memoryDocuments,
  memoryFiles,
  textOf,
} from "./test/fakeHost";
import { Result } from "effect";

const baseInput: CreateBudgetInput = {
  name: "Household",
  currency: "USD",
  template: "blank",
};

function fixedClock(): Date {
  return new Date("2026-02-03T04:05:06.000Z");
}

const versionOneFile = (() => {
  for (const base of [
    process.cwd(),
    join(process.cwd(), "pack"),
    join(process.cwd(), "miniapps/budget/pack"),
  ]) {
    const path = join(base, "src/core/loro/fixtures/current-v1.budget.gz");
    if (existsSync(path)) return gunzipSync(readFileSync(path)).toString("utf8");
  }
  throw new Error("the version 1 fixture is missing");
})();

function setup(host: Partial<BudgetSuperapp> = {}): {
  miniapp: BudgetMiniapp;
  documents: MemoryDocuments;
  files: MemoryFiles;
} {
  const documents = memoryDocuments();
  const files = memoryFiles();
  const miniapp = createBudgetMiniapp({
    host: {
      documents,
      files,
      info: async () => ({ platform: "linux" }),
      ...host,
    },
    now: fixedClock,
  });
  return { miniapp, documents, files };
}

/** A real CRDT update, made by Budget's own document layer from the open state. */
function updateChangingCurrency(snapshot: Uint8Array, currency: string): Uint8Array {
  const source = BudgetDocument.fromSnapshot(snapshot);
  source.updateSettings({ currency });
  return source.loro.export({ mode: "update" });
}

let active: BudgetMiniapp | null = null;

afterEach(() => {
  active?.dispose();
  active = null;
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible",
  });
});

describe("the budget library", () => {
  it("creates a schema-initialised snapshot and lists every entry field", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;

    const opened = await miniapp.bridge.createBudget(baseInput);
    const stored = documents.files.get(opened.entry.id);
    expect(stored).toBeDefined();
    expect(stored?.byteLength).toBeGreaterThan(0);

    const document = BudgetDocument.fromSnapshot(stored as Uint8Array);
    expect(document.getMeta().name).toBe("Household");
    expect(document.getSettings().currency).toBe("USD");
    expect(document.listCategoryGroups()).toEqual([]);

    const entries = await miniapp.bridge.listBudgets();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: opened.entry.id,
      name: "Household",
      path: opened.entry.id,
      currency: "USD",
      createdAt: "2026-02-03T04:05:06.000Z",
    });
    expect(Number.isNaN(Date.parse(entries[0]?.lastOpenedAt ?? ""))).toBe(false);
    // The launcher's recency comes from the host's own summary.
    expect(entries[0]?.lastOpenedAt).toBe(new Date(1_002).toISOString());
  });

  it("opens under the id the host mints, not the name it was asked for", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;

    // Suite Go mints a UUID for the storage id; Desk uses the name. The miniapp
    // must take the host's answer for both the save and the open id.
    documents.create = async (name) => {
      const id = `host-${documents.files.size + 1}`;
      documents.files.set(id, new Uint8Array());
      return { id, name, size: 0, updatedAt: 1_000 };
    };
    const save = documents.save.bind(documents);
    documents.save = async (id, bytes) => {
      if (!documents.files.has(id)) throw new Error(`no document ${id}`);
      return save(id, bytes);
    };

    const opened = await miniapp.bridge.createBudget(baseInput);

    expect(opened.entry.id).toMatch(/^host-/u);
    expect(documents.files.has(opened.entry.id)).toBe(true);
    expect(documents.files.size).toBe(1);
    expect(miniapp.documentId()).toBe(opened.entry.id);
  });

  it("creates a starter template and starting account when asked", async () => {
    const { miniapp } = setup();
    active = miniapp;

    const opened = await miniapp.bridge.createBudget({
      ...baseInput,
      template: "essentials",
      startingAccount: {
        name: "Checking",
        type: "checking",
        startingBalanceMinor: 25_000,
      },
    });

    const document = BudgetDocument.fromSnapshot(opened.snapshot);
    expect(document.listCategoryGroups().length).toBeGreaterThan(0);
    expect(document.listAccounts()).toHaveLength(1);
    expect(document.listAccounts()[0]?.name).toBe("Checking");
  });

  it("opens, closes and reopens a stored budget without losing its name", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;

    const first = await miniapp.bridge.createBudget({ ...baseInput, name: "First" });
    await miniapp.bridge.createBudget({ ...baseInput, name: "Second" });
    await miniapp.bridge.closeBudget();

    const reopened = await miniapp.bridge.openBudget(first.entry.id);
    expect(reopened.entry.name).toBe("First");
    expect(BudgetDocument.fromSnapshot(reopened.snapshot).getMeta().name).toBe("First");
    expect(miniapp.documentId()).toBe(first.entry.id);
    // Opening writes the touch so the launcher's recency moves.
    expect(documents.saves.some((save) => save.id === first.entry.id)).toBe(true);
  });

  it("renames the document and refuses to remove the one that is open", async () => {
    const { miniapp } = setup();
    active = miniapp;

    const first = await miniapp.bridge.createBudget({ ...baseInput, name: "Old name" });
    const renamed = await miniapp.bridge.renameBudget(first.entry.id, "  New name  ");
    expect(renamed.name).toBe("New name");

    const entries = await miniapp.bridge.listBudgets();
    expect(entries[0]?.name).toBe("New name");

    await expect(miniapp.bridge.removeBudget(first.entry.id)).rejects.toThrow(
      /Close the budget before removing it/u,
    );
    await miniapp.bridge.closeBudget();

    const second = await miniapp.bridge.createBudget({ ...baseInput, name: "Other" });
    await miniapp.bridge.removeBudget(first.entry.id);
    await expect(miniapp.bridge.openBudget(first.entry.id)).rejects.toThrow(/no longer/u);
    expect((await miniapp.bridge.listBudgets()).map((entry) => entry.id)).toEqual([second.entry.id]);
  });

  it("keeps one unreadable document from blanking the rest of the library", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;

    const good = await miniapp.bridge.createBudget(baseInput);
    documents.files.set("empty.budget", new Uint8Array());
    documents.files.set("broken.budget", new Uint8Array([1, 2, 3]));

    const entries = await miniapp.bridge.listBudgets();
    expect(entries.map((entry) => entry.id)).toEqual([good.entry.id]);
    expect(miniapp.notices().join(" ")).toMatch(/left out of the library/u);
  });

  it("migrates a stored version 1 snapshot and saves the current schema", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;

    const decoded = decodeBudgetFile(versionOneFile);
    if (Result.isFailure(decoded)) throw decoded.failure;
    documents.files.set("v1.budget", decoded.success);

    const opened = await miniapp.bridge.openBudget("v1.budget");
    expect(opened.entry.name).toBe("Household");

    const stored = documents.files.get("v1.budget");
    expect(stored).toBeDefined();
    const snapshot = BudgetDocument.fromSnapshot(stored as Uint8Array).getSnapshot();
    expect(snapshot.meta.schemaVersion).toBe(2);
    expect(snapshot.meta.name).toBe("Household");
  });
});

describe("snapshots and durability", () => {
  it("loads the open snapshot, applies an update and writes only at a boundary", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;

    await miniapp.bridge.createBudget(baseInput);
    const update = updateChangingCurrency(await miniapp.bridge.loadSnapshot(), "EUR");

    await miniapp.bridge.commit(update);
    const inMemory = BudgetDocument.fromSnapshot(await miniapp.bridge.loadSnapshot());
    expect(inMemory.getSettings().currency).toBe("EUR");

    // A commit is not a save: the file still holds the currency created with.
    const stored = documents.files.get(miniapp.documentId() as string) as Uint8Array;
    expect(BudgetDocument.fromSnapshot(stored).getSettings().currency).toBe("USD");
    const savesBefore = documents.saves.length;

    await miniapp.flush();
    expect(documents.saves.length).toBe(savesBefore + 1);
    const flushed = documents.files.get(miniapp.documentId() as string) as Uint8Array;
    expect(BudgetDocument.fromSnapshot(flushed).getSettings().currency).toBe("EUR");
  });

  it("persists at pagehide and visibility boundaries", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;
    await miniapp.bridge.createBudget(baseInput);

    await miniapp.bridge.commit(updateChangingCurrency(await miniapp.bridge.loadSnapshot(), "CAD"));
    const beforeHide = documents.saves.length;
    window.dispatchEvent(new Event("pagehide"));
    await miniapp.settled();
    expect(documents.saves.length).toBe(beforeHide + 1);

    await miniapp.bridge.commit(updateChangingCurrency(await miniapp.bridge.loadSnapshot(), "GBP"));
    const beforeVisibility = documents.saves.length;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await miniapp.settled();
    expect(documents.saves.length).toBe(beforeVisibility + 1);

    const stored = documents.files.get(miniapp.documentId() as string) as Uint8Array;
    expect(BudgetDocument.fromSnapshot(stored).getSettings().currency).toBe("GBP");
  });

  it("reports a failed save through info and retries at the next boundary", async () => {
    const { miniapp, documents } = setup();
    active = miniapp;
    await miniapp.bridge.createBudget(baseInput);
    await miniapp.bridge.commit(updateChangingCurrency(await miniapp.bridge.loadSnapshot(), "JPY"));

    const original = documents.save.bind(documents);
    let failures = 1;
    documents.save = async (id, bytes) => {
      if (failures > 0) {
        failures -= 1;
        throw new Error("disk is full");
      }
      return original(id, bytes);
    };

    await expect(miniapp.flush()).rejects.toThrow(/disk is full/u);
    expect((await miniapp.bridge.info()).saveError).toMatch(/disk is full/u);

    await miniapp.flush();
    expect((await miniapp.bridge.info()).saveError).toBeNull();
  });
});

describe("external files", () => {
  it("exports a .budget through pickSave and imports it as a new document", async () => {
    const { miniapp, documents, files } = setup();
    active = miniapp;

    const created = await miniapp.bridge.createBudget({ ...baseInput, name: "Carry me" });
    const replaced: Uint8Array[] = [];
    const openedNames: string[] = [];
    miniapp.bridge.onBudgetReplaced((snapshot) => replaced.push(snapshot));
    miniapp.bridge.onBudgetOpened((info) => openedNames.push(info.entry.name));

    const exported = await miniapp.bridge.exportBudget();
    expect(exported.canceled).toBe(false);
    expect(exported.path).toMatch(/^Carry-me-\d{4}-\d{2}-\d{2}\.budget$/u);
    const written = files.saved.at(-1);
    expect(written).toBeDefined();
    expect(written?.closed).toBe(true);
    expect(Result.isSuccess(decodeBudgetFile(textOf(written?.bytes as Uint8Array)))).toBe(true);

    files.openQueue.push(written?.bytes as Uint8Array);
    const imported = await miniapp.bridge.importBudget();
    expect(imported.canceled).toBe(false);
    expect(imported.opened?.entry.name).toBe("Carry me");
    expect(imported.opened?.entry.id).not.toBe(created.entry.id);
    expect(documents.files.size).toBe(2);
    expect(replaced).toHaveLength(1);
    expect(openedNames).toEqual(["Carry me"]);
  });

  it("treats a cancelled save and a cancelled open as values", async () => {
    const { miniapp, files } = setup();
    active = miniapp;
    await miniapp.bridge.createBudget(baseInput);

    files.cancelSave = true;
    expect((await miniapp.bridge.exportBudget()).canceled).toBe(true);
    expect(files.saved).toHaveLength(0);

    // An empty queue is the picker's cancellation.
    expect((await miniapp.bridge.importBudget()).canceled).toBe(true);
    expect((await miniapp.bridge.openBudgetFile()).canceled).toBe(true);
    expect((await miniapp.bridge.readImportSource()).canceled).toBe(true);
  });

  it("imports a records export and returns its text for CSV and QIF sources", async () => {
    const { miniapp, files } = setup();
    active = miniapp;
    const created = await miniapp.bridge.createBudget(baseInput);
    const snapshot = BudgetDocument.fromSnapshot(await miniapp.bridge.loadSnapshot()).getSnapshot();

    files.openQueue.push(new TextEncoder().encode(encodeRecords(snapshot)));
    const imported = await miniapp.bridge.importBudget();
    expect(imported.canceled).toBe(false);
    expect(imported.opened?.entry.name).toBe("Household");
    expect(imported.opened?.entry.id).not.toBe(created.entry.id);

    files.openQueue.push(new TextEncoder().encode("Date,Amount\n2026-01-01,10.00\n"));
    const source = await miniapp.bridge.readImportSource();
    expect(source.canceled).toBe(false);
    expect(source.name).toBe("picker-input");
    expect(source.text).toContain("Date,Amount");
  });

  it("refuses a records import from a newer schema with its own sentence", async () => {
    const { miniapp, files } = setup();
    active = miniapp;
    const created = await miniapp.bridge.createBudget(baseInput);
    const snapshot = BudgetDocument.fromSnapshot(await miniapp.bridge.loadSnapshot()).getSnapshot();
    const envelope = JSON.parse(encodeRecords(snapshot)) as { schemaVersion: number };
    envelope.schemaVersion = 99;

    files.openQueue.push(new TextEncoder().encode(JSON.stringify(envelope)));
    await expect(miniapp.bridge.importBudget()).rejects.toThrow(/schema 99/u);
    expect(miniapp.documentId()).toBe(created.entry.id);
  });

  it("writes JSON, CSV and QIF records through pickSave", async () => {
    const { miniapp, files } = setup();
    active = miniapp;
    await miniapp.bridge.createBudget(baseInput);

    for (const format of ["json", "csv", "qif"] as const) {
      const result = await miniapp.bridge.exportRecords(format);
      expect(result.canceled).toBe(false);
      expect(result.path).toMatch(new RegExp(`-transactions\\.${format}$`, "u"));
    }

    expect(textOf(files.saved[0]?.bytes as Uint8Array)).toContain(
      '"format": "suite.budget.records"',
    );
    expect(textOf(files.saved[1]?.bytes as Uint8Array)).toContain("Date,Account,Payee");
    expect(textOf(files.saved[2]?.bytes as Uint8Array)).toContain("!Type:Bank");
  });

  it("turns an absent files service into sentences, not exceptions", async () => {
    const miniapp = createBudgetMiniapp({
      host: { documents: memoryDocuments(), info: async () => ({ platform: "linux" }) },
      now: fixedClock,
    });
    active = miniapp;
    await miniapp.bridge.createBudget(baseInput);

    await expect(miniapp.bridge.exportBudget()).resolves.toEqual({ canceled: true });
    await expect(miniapp.bridge.exportRecords("csv")).resolves.toEqual({ canceled: true });
    await expect(miniapp.bridge.importBudget()).resolves.toEqual({ canceled: true });
    await expect(miniapp.bridge.readImportSource()).resolves.toEqual({ canceled: true });

    const sentences = miniapp.notices().join(" ");
    expect(sentences).toMatch(/no file picker/u);
    expect(sentences).toMatch(/could not be exported/u);
  });

  it("turns a failing picker into a notice and a cancellation", async () => {
    const { miniapp, files } = setup();
    active = miniapp;
    await miniapp.bridge.createBudget(baseInput);

    files.failSave = new Error("no portal");
    await expect(miniapp.bridge.exportBudget()).resolves.toEqual({ canceled: true });
    expect(miniapp.notices().join(" ")).toMatch(/no portal/u);

    files.failOpen = new Error("no portal");
    await expect(miniapp.bridge.importBudget()).resolves.toEqual({ canceled: true });
    expect(miniapp.notices().join(" ")).toMatch(/no portal/u);
  });
});

describe("the remaining bridge surface", () => {
  it("reports the platform from window.suite.info()", async () => {
    const { miniapp } = setup({ info: async () => ({ platform: "darwin" }) });
    active = miniapp;
    await expect(miniapp.bridge.platform()).resolves.toBe("darwin");

    const { miniapp: withoutPlatform } = setup({ info: async () => ({}) });
    withoutPlatform.dispose();
    const unknown = createBudgetMiniapp({ host: {}, now: fixedClock });
    await expect(unknown.bridge.platform()).resolves.toBe("unknown");
    unknown.dispose();
  });

  it("makes reveal a notice and onCommand a no-op subscription", async () => {
    const { miniapp } = setup();
    active = miniapp;

    await expect(miniapp.bridge.revealBudget("budget-1.budget")).resolves.toBeUndefined();
    expect(miniapp.notices().join(" ")).toMatch(/cannot show it in a folder/u);

    const off = miniapp.bridge.onCommand(() => {
      throw new Error("no contributions should reach this listener");
    });
    expect(typeof off).toBe("function");
    expect(() => off()).not.toThrow();
  });
});
