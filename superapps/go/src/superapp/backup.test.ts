import { createBackup, openBackup } from "@suite/superapp-runtime/policy/backup";
import { describe, expect, it } from "vitest";
import { deriveMiniappKey, generateDeviceKey } from "../contract/index.js";
import {
  backupFileName,
  exportGoBackup,
  type GoBackupDocument,
  type GoBackupStore,
  inspectGoBackup,
  GoBackupRestoreError as RestoreError,
  restoreGoBackup,
} from "./backup.js";

const PASSPHRASE = "correct horse battery staple";
const MINIAPPS = [
  { id: "planner", publisher: "suite", version: "1.2.0", capabilities: ["documents"] },
  { id: "budget", publisher: "suite", version: "3.0.0", capabilities: ["documents"] },
];

function text(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function memoryStore(seed = true): {
  readonly store: GoBackupStore;
  readonly saved: { name: string; bytes: Uint8Array; key: string }[];
  readonly keys: Map<string, string>;
  readonly files: Map<string, Uint8Array>;
  readonly documents: GoBackupDocument[];
  identity: string | null;
} {
  const keys = new Map<string, string>();
  const files = new Map<string, Uint8Array>();
  const documents: GoBackupDocument[] = [];
  const saved: { name: string; bytes: Uint8Array; key: string }[] = [];
  let identity: string | null = null;
  if (seed) {
    keys.set("suite-go:shell:tabs", "tabs");
    keys.set("suite-go:shell:theme", '{"preset":"suite"}');
    keys.set("suite-go:screens:index", "home");
    files.set("miniapp-files/suite/canvas/assets/a.png", Uint8Array.of(0, 1, 2, 3));
    files.set("miniapp-files/beta~planner/note.txt", text("beta"));
    documents.push({
      id: "doc-1",
      moduleId: "planner",
      name: "workspace.planner",
      title: "Plan",
      bytes: text("SUITEDOC planner"),
      savedAt: 1_700_000_000_000,
    });
    identity = '{"version":1,"secretKey":"AA==","publicKey":"AA=="}\n';
  }
  const store: GoBackupStore = {
    async keys() {
      return [...keys.entries()];
    },
    async replaceKeys(entries) {
      keys.clear();
      for (const [key, value] of entries) keys.set(key, value);
    },
    async files() {
      return [...files.entries()].map(([path, bytes]) => ({ path, bytes }));
    },
    async replaceFiles(entries) {
      files.clear();
      for (const file of entries) files.set(file.path, file.bytes);
    },
    async documents() {
      return documents.map((record) => ({ ...record, bytes: new Uint8Array(record.bytes) }));
    },
    async replaceDocuments(records) {
      documents.splice(0, documents.length, ...records);
    },
    async readIdentity() {
      return identity;
    },
    async writeIdentity(value) {
      identity = value;
    },
    async removeIdentity() {
      identity = null;
    },
    async savePreRestore(name, bytes, key) {
      saved.push({ name, bytes, key });
      return name;
    },
  };
  return {
    store,
    saved,
    keys,
    files,
    documents,
    get identity() {
      return identity;
    },
    set identity(value: string | null) {
      identity = value;
    },
  };
}

describe("go backup adapter", () => {
  it("round-trips documents, miniapp files, state and identity", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
      now: () => 1_700_000_000_000,
    });
    const opened = await openBackup(bundle, PASSPHRASE);
    expect(opened.manifest.entries.map((entry) => entry.path)).toEqual([
      "documents/planner/doc-1",
      "identity/device.json",
      "miniapp-files/beta~planner/note.txt",
      "miniapp-files/suite/canvas/assets/a.png",
      "state/documents.json",
      "state/installed-miniapps.json",
      "state/local-storage.json",
    ]);

    const target = memoryStore(false);
    const result = await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    expect(result.replaced).toBe(false);
    expect(target.keys.get("suite-go:shell:tabs")).toBe("tabs");
    expect([...(target.files.get("miniapp-files/suite/canvas/assets/a.png") ?? [])]).toEqual([
      0, 1, 2, 3,
    ]);
    expect(target.documents[0]?.title).toBe("Plan");
    expect(target.identity).toContain("secretKey");
    expect(result.summary.installedMiniapps).toHaveLength(2);
  });

  it("inspects a bundle and counts each kind", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const summary = await inspectGoBackup(bundle, PASSPHRASE);
    expect(summary.documents).toBe(1);
    expect(summary.miniappFiles).toBe(2);
    expect(summary.state).toBe(3);
    expect(summary.identity).toBe(1);
    expect(summary.installedMiniapps.map((miniapp) => miniapp.id)).toEqual(["budget", "planner"]);
  });

  it("keeps the current identity when the choice is declined", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await target.store.writeIdentity('{"current":true}');
    const result = await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: false,
      confirmReplace: true,
    });
    expect(result.preRestoreBackup).not.toBeNull();
    expect(target.identity).toBe('{"current":true}');
  });

  it("creates no identity when the choice is declined and this device had none", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: false,
      confirmReplace: true,
    });
    expect(target.identity).toBeNull();
  });

  it("keeps the current identity when the bundle carries none", async () => {
    const source = memoryStore(false);
    await source.store.replaceKeys([["suite-go:shell:tabs", "bundle"]]);
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await target.store.writeIdentity('{"current":true}');
    await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    expect(target.identity).toBe('{"current":true}');
  });

  it("refuses a Desk bundle before writing anything", async () => {
    const deskBundle = await createBackup(
      [{ kind: "state", path: "state/local-storage.json", bytes: text("{}") }],
      PASSPHRASE,
      { superapp: "desk", kdf: { algorithm: "scrypt", N: 2 ** 10, r: 8, p: 1, dkLen: 32 } },
    );
    const target = memoryStore(false);
    await target.store.replaceKeys([["suite-go:shell:tabs", "keep"]]);
    await expect(
      restoreGoBackup({
        store: target.store,
        bytes: deskBundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
        confirmReplace: true,
      }),
    ).rejects.toMatchObject({ code: "wrong-superapp" });
    expect(target.keys.get("suite-go:shell:tabs")).toBe("keep");
  });

  it("refuses a non-empty store without a replace confirmation", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await target.store.replaceKeys([["suite-go:shell:tabs", "keep me"]]);
    await expect(
      restoreGoBackup({
        store: target.store,
        bytes: bundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
      }),
    ).rejects.toMatchObject({ code: "confirm-replace" });
    expect(target.keys.get("suite-go:shell:tabs")).toBe("keep me");
  });

  it("saves a pre-restore bundle before replacing the stores", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await target.store.replaceKeys([["suite-go:shell:tabs", "old"]]);
    const result = await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    expect(result.replaced).toBe(true);
    expect(result.preRestoreBackup).toMatch(/^suite-pre-restore-\d+\.suitebackup$/u);
    expect(result.preRestoreKey).toMatch(/\.suitebackup\.key$/u);
    expect(target.saved).toHaveLength(1);
    const previous = await openBackup(
      target.saved[0]?.bytes ?? new Uint8Array(),
      target.saved[0]?.key ?? "",
    );
    expect(previous.manifest.entries.map((entry) => entry.path)).toContain(
      "state/local-storage.json",
    );
  });

  it("puts the previous stores back when a later write fails", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await target.store.replaceKeys([["suite-go:shell:tabs", "old tabs"]]);
    await target.store.replaceDocuments([
      {
        id: "old-doc",
        moduleId: "planner",
        name: "old",
        title: "Old",
        bytes: text("old"),
        savedAt: 1,
      },
    ]);
    await target.store.replaceFiles([
      { path: "miniapp-files/suite/planner/old.txt", bytes: text("old file") },
    ]);
    await target.store.writeIdentity('{"old":true}');

    let failing = true;
    const replaceDocuments = target.store.replaceDocuments.bind(target.store);
    target.store.replaceDocuments = async (records) => {
      if (failing) {
        failing = false;
        throw new Error("disk full");
      }
      await replaceDocuments(records);
    };

    await expect(
      restoreGoBackup({
        store: target.store,
        bytes: bundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
        confirmReplace: true,
      }),
    ).rejects.toThrow(/previous Suite data was put back/u);

    expect(target.keys.get("suite-go:shell:tabs")).toBe("old tabs");
    expect(target.documents[0]?.title).toBe("Old");
    expect(target.files.get("miniapp-files/suite/planner/old.txt")).toBeDefined();
    expect(target.identity).toBe('{"old":true}');
  });

  it("names the Documents recovery path when the rollback also fails", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await target.store.replaceKeys([["suite-go:shell:tabs", "old tabs"]]);
    target.store.replaceDocuments = async () => {
      throw new Error("disk full");
    };

    const failure = await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RestoreError);
    const message = (failure as Error).message;
    expect(message).toContain("suite-pre-restore-");
    expect(message).toContain(".key");
    expect(message).toContain("Settings → Backup → Choose a backup");
  });

  it("clears shell keys when the bundle has no local-storage entry", async () => {
    const bundle = await createBackup(
      [
        {
          kind: "state",
          path: "state/installed-miniapps.json",
          bytes: text('{"version":1,"miniapps":[]}'),
        },
      ],
      PASSPHRASE,
      { superapp: "go", kdf: { algorithm: "scrypt", N: 2 ** 10, r: 8, p: 1, dkLen: 32 } },
    );
    const target = memoryStore(false);
    await target.store.replaceKeys([["suite-go:shell:tabs", "old"]]);
    await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    expect(target.keys.size).toBe(0);
  });

  it("never puts the passphrase in a refusal", async () => {
    const source = memoryStore();
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const error = await restoreGoBackup({
      store: memoryStore(false).store,
      bytes: bundle,
      passphrase: "another passphrase",
      includeIdentity: true,
    }).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain("another passphrase");
    expect((error as Error).message).not.toContain(PASSPHRASE);
  });

  it("keeps the dated file name", () => {
    expect(backupFileName(new Date(2026, 11, 3))).toBe("suite-backup-2026-12-03.suitebackup");
  });

  it("exposes its own refusal class", () => {
    const error = new RestoreError("confirm-replace", "sentence");
    expect(error.code).toBe("confirm-replace");
    expect(error.name).toBe("GoBackupRestoreError");
  });

  it("restores an identity that derives the same miniapp keys", async () => {
    const source = memoryStore(false);
    const original = generateDeviceKey();
    source.identity = `${JSON.stringify(original)}\n`;
    const bundle = await exportGoBackup({
      store: source.store,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = memoryStore(false);
    await restoreGoBackup({
      store: target.store,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    const restored = JSON.parse(target.identity ?? "{}") as ReturnType<typeof generateDeviceKey>;
    expect(restored).toEqual(original);
    expect(deriveMiniappKey(restored, "suite", "planner").publicKey).toBe(
      deriveMiniappKey(original, "suite", "planner").publicKey,
    );
  });
});
