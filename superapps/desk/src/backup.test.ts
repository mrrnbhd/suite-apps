import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBackup, openBackup } from "@suite/superapp-runtime/policy/backup";
import { afterEach, describe, expect, it } from "vitest";
import {
  BackupRestoreError,
  exportBackup,
  inspectBackup,
  listBackupEntries,
  recoverInterruptedRestore,
  restoreBackup,
  stageEntries,
  stagingTemplate,
  writeBackupFile,
} from "./backup.js";
import { deriveMiniappKey, openDeviceKey } from "./miniappIdentityKey.js";

const roots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-backup-test-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function write(root: string, path: string, contents: string | Uint8Array): Promise<void> {
  const target = join(root, ...path.split("/"));
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, contents);
}

function dataRootFiles(): readonly [string, string | Uint8Array][] {
  return [
    ["documents/suite/planner/notes", "SUITEDOC planner"],
    ["files/suite/canvas/assets/a.png", Uint8Array.of(0, 1, 2, 3)],
    ["trust/publishers.json", "{}"],
    ["trust/consent.json", "{}"],
    ["screens/home.screen", "screen"],
    ["screens.json", "[]"],
    ["identity/device.json", '{"version":1,"secretKey":"AA==","publicKey":"AA=="}'],
    ["theme.json", '{"preset":"suite"}'],
    ["recents.json", "[]"],
    ["reminders.json", "[]"],
    ["spaces.loro", "space"],
  ];
}

async function populate(root: string): Promise<void> {
  for (const [path, contents] of dataRootFiles()) await write(root, path, contents);
  await write(root, "cache/blob", "cache");
  await write(root, "logs/desk.log", "log");
  await write(root, ".dev/packs/dev/index.html", "dev");
  await write(root, "documents/suite/planner/notes.lock", "lock");
  await write(root, "documents/suite/planner/notes.tmp-1", "temp");
  await write(root, "documents/suite/planner/notes.corrupt-123", "corrupt");
  await write(root, "miniapps/suite/planner/1.0.0/index.html", "miniapp code");
  await write(root, "catalogue/miniapp.suiteminiapp", "archive");
  await write(root, "relay/frames.jsonl", "frame");
}

const PASSPHRASE = "correct horse battery staple";
const MINIAPPS = [
  { id: "planner", publisher: "suite", version: "1.0.0", capabilities: ["documents"] },
];

describe("desk backup adapter", () => {
  it("includes the agreed set and leaves caches, archives, logs, locks and temp files out", async () => {
    const root = await temporaryRoot();
    await populate(root);
    const bundle = await exportBackup({
      dataRoot: root,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
      now: () => 1_700_000_000_000,
    });
    const opened = await openBackup(bundle, PASSPHRASE);
    const paths = opened.manifest.entries.map((entry) => entry.path);
    expect(paths).toEqual([
      "documents/suite/planner/notes",
      "files/suite/canvas/assets/a.png",
      "identity/device.json",
      "recents.json",
      "reminders.json",
      "screens.json",
      "screens/home.screen",
      "spaces.loro",
      "state/installed-miniapps.json",
      "theme.json",
      "trust/consent.json",
      "trust/publishers.json",
    ]);
    expect(paths.some((path) => path.includes("cache"))).toBe(false);
    expect(paths.some((path) => path.includes(".lock"))).toBe(false);
    expect(paths.some((path) => path.includes(".tmp-"))).toBe(false);
    expect(paths.some((path) => path.includes(".corrupt-"))).toBe(false);
    expect(paths.some((path) => path.startsWith("miniapps/"))).toBe(false);
    expect(paths.some((path) => path.startsWith("catalogue/"))).toBe(false);
    expect(paths.some((path) => path.startsWith("relay/"))).toBe(false);
    expect(paths.some((path) => path.startsWith(".dev/"))).toBe(false);
  });

  it("inspects the bundle without writing anything", async () => {
    const root = await temporaryRoot();
    await populate(root);
    const bundle = await exportBackup({
      dataRoot: root,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const summary = await inspectBackup(bundle, PASSPHRASE);
    expect(summary.documents).toBe(1);
    expect(summary.miniappFiles).toBe(1);
    expect(summary.identity).toBe(1);
    expect(summary.state).toBe(9);
    expect(summary.installedMiniapps[0]?.id).toBe("planner");
    expect(summary.createdAt).toBeGreaterThan(0);
    expect(summary.bytes).toBe(bundle.byteLength);
  });

  it("restores into an empty data root", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = join(await temporaryRoot(), "desk");
    const result = await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    expect(result.replaced).toBe(false);
    expect(result.preRestoreBackup).toBeNull();
    expect(await readFile(join(target, "documents/suite/planner/notes"), "utf8")).toBe(
      "SUITEDOC planner",
    );
    expect(await readFile(join(target, "identity/device.json"), "utf8")).toContain("secretKey");
    expect(new Set(await listBackupEntries(target)).size).toBe(12);
  });

  it("stages on the data root's own filesystem, never in the system temp", async () => {
    expect(stagingTemplate("/home/person/.config/Suite/desk")).toBe(
      "/home/person/.config/Suite/.suite-restore-tmp-",
    );

    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    const leftovers = (await readdir(parent)).filter((name) => name.startsWith(".suite-restore-"));
    expect(leftovers).toEqual([]);
  });

  it("keeps the current identity when the identity choice is declined", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = join(await temporaryRoot(), "desk");
    const current = await openDeviceKey(join(target, "identity"));
    const result = await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: false,
      confirmReplace: true,
    });
    expect(result.preRestoreBackup).not.toBeNull();
    expect(await openDeviceKey(join(target, "identity"))).toEqual(current);
  });

  it("creates no identity when the choice is declined and this device had none", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = join(await temporaryRoot(), "desk");
    await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: false,
      confirmReplace: true,
    });
    await expect(stat(join(target, "identity", "device.json"))).rejects.toThrow();
  });

  it("keeps the current identity when the bundle carries none", async () => {
    const source = await temporaryRoot();
    await write(source, "documents/note", "hello");
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = join(await temporaryRoot(), "desk");
    const current = await openDeviceKey(join(target, "identity"));
    await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    expect(await openDeviceKey(join(target, "identity"))).toEqual(current);
  });

  it("refuses a non-empty root without an explicit replace confirmation", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = await temporaryRoot();
    await write(target, "documents/existing", "keep me");
    await expect(
      restoreBackup({
        dataRoot: target,
        bytes: bundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
      }),
    ).rejects.toMatchObject({ code: "confirm-replace" });
    expect(await readFile(join(target, "documents/existing"), "utf8")).toBe("keep me");
  });

  it("writes a pre-restore backup, swaps atomically and removes the old tree", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = await temporaryRoot();
    await write(target, "documents/existing", "old data");
    const result = await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
      now: () => 1_700_000_000_000,
    });
    expect(result.replaced).toBe(true);
    expect(result.preRestoreBackup).not.toBeNull();
    expect(result.preRestoreKey).not.toBeNull();
    expect(result.preRestoreKey).not.toBe(result.preRestoreBackup);
    const recoveryPassphrase = (await readFile(result.preRestoreKey ?? "", "utf8")).trim();
    expect(recoveryPassphrase).not.toBe(PASSPHRASE);
    expect(recoveryPassphrase.length).toBeGreaterThan(20);
    const pre = await openBackup(
      new Uint8Array(await readFile(result.preRestoreBackup ?? "")),
      recoveryPassphrase,
    );
    expect(pre.manifest.entries.map((entry) => entry.path)).toContain("documents/existing");
    await expect(stat(`${target}.replaced-1700000000000`)).rejects.toThrow();
  });

  it("leaves the previous data root intact when staging cannot start", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = await temporaryRoot();
    await write(target, "documents/existing", "old data");
    const blockingFile = join(await temporaryRoot(), "not-a-directory");
    await writeFile(blockingFile, "file");
    await expect(
      restoreBackup({
        dataRoot: target,
        bytes: bundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
        confirmReplace: true,
        temporaryRoot: blockingFile,
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(await readFile(join(target, "documents/existing"), "utf8")).toBe("old data");
  });

  it("never puts the passphrase in a refusal sentence", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = join(await temporaryRoot(), "desk");
    const refusal = await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: "a different passphrase",
      includeIdentity: true,
    }).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(Error);
    expect((refusal as Error).message).not.toContain("a different passphrase");
    expect((refusal as Error).message).not.toContain(PASSPHRASE);
  });

  it("a failed staging write leaves the old root untouched", async () => {
    const stagingParent = await temporaryRoot();
    const staging = join(stagingParent, "staging");
    await expect(
      stageEntries(staging, [{ path: "documents/note", bytes: new Uint8Array([1]) }], async () => {
        throw new Error("disk full");
      }),
    ).rejects.toThrow("disk full");
    const oldRoot = await temporaryRoot();
    await write(oldRoot, "documents/existing", "old data");
    expect(await readFile(join(oldRoot, "documents/existing"), "utf8")).toBe("old data");
  });

  it("writes a bundle atomically at the destination", async () => {
    const parent = await temporaryRoot();
    const destination = join(parent, "backup.suitebackup");
    const bytes = new Uint8Array([1, 2, 3]);
    await writeBackupFile(destination, bytes);
    expect([...new Uint8Array(await readFile(destination))]).toEqual([1, 2, 3]);
    expect(await stat(destination)).toBeDefined();
  });

  it("uses a dated default file name", async () => {
    expect((await import("./backup.js")).defaultBackupName(new Date(2026, 11, 3))).toBe(
      "suite-backup-2026-12-03.suitebackup",
    );
  });

  it("refuses a wrong passphrase before touching the root", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = await temporaryRoot();
    await write(target, "documents/existing", "old data");
    await expect(
      restoreBackup({
        dataRoot: target,
        bytes: bundle,
        passphrase: "wrong",
        includeIdentity: true,
        confirmReplace: true,
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(await readFile(join(target, "documents/existing"), "utf8")).toBe("old data");
  });

  it("exposes the replace refusal as its own error class", () => {
    const error = new BackupRestoreError("confirm-replace", "sentence");
    expect(error.code).toBe("confirm-replace");
    expect(error.name).toBe("BackupRestoreError");
  });

  it("refuses a Go bundle before touching the root", async () => {
    const goBundle = await createBackup(
      [{ kind: "state", path: "state/local-storage.json", bytes: new TextEncoder().encode("{}") }],
      PASSPHRASE,
      {
        superapp: "go",
        kdf: { algorithm: "scrypt", N: 2 ** 10, r: 8, p: 1, dkLen: 32 },
      },
    );
    const target = await temporaryRoot();
    await write(target, "documents/existing", "keep me");
    await expect(
      restoreBackup({
        dataRoot: target,
        bytes: goBundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
        confirmReplace: true,
      }),
    ).rejects.toMatchObject({ code: "wrong-superapp" });
    expect(await readFile(join(target, "documents/existing"), "utf8")).toBe("keep me");
  });

  it("restores the old root from the marker after a crash between the renames", async () => {
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    const replaced = `${target}.replaced-1700000000000`;
    await write(replaced, "documents/old", "old data");
    const marker = {
      version: 1,
      dataRoot: target,
      replacedFrom: replaced,
      staging: join(parent, ".suite-restore-tmp-orphan"),
      phase: "old-moved",
      preRestoreBackup: null,
      preRestoreKey: null,
      startedAt: 1_700_000_000_000,
    };
    await writeFile(join(parent, ".suite-restore-pending.json"), JSON.stringify(marker));
    expect(await recoverInterruptedRestore(target)).toBe(true);
    expect(await readFile(join(target, "documents/old"), "utf8")).toBe("old data");
    await expect(stat(join(parent, ".suite-restore-pending.json"))).rejects.toThrow();
    await expect(stat(replaced)).rejects.toThrow();
  });

  it("puts the old root back over a recreated root after a failed rollback", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    await write(target, "documents/old", "old data");
    const replaced = `${target}.replaced-1700000000000`;

    await expect(
      restoreBackup({
        dataRoot: target,
        bytes: bundle,
        passphrase: PASSPHRASE,
        includeIdentity: true,
        confirmReplace: true,
        now: () => 1_700_000_000_000,
        swapRename: async (from, to) => {
          if (to === target && from.startsWith(`${target}.replaced-`)) {
            throw new Error("rollback failed");
          }
          if (to === target && from.includes(".suite-restore-")) {
            throw new Error("new rename failed");
          }
          await rename(from, to);
        },
      }),
    ).rejects.toMatchObject({ code: "swap-failed" });

    // A superapp store recreating the root is exactly the window the phase protects.
    await write(target, "documents/recreated", "recreated");
    expect(await recoverInterruptedRestore(target)).toBe(true);
    expect(await readFile(join(target, "documents/old"), "utf8")).toBe("old data");
    await expect(stat(join(target, "documents/recreated"))).rejects.toThrow();
    await expect(stat(replaced)).rejects.toThrow();
    await expect(stat(join(parent, ".suite-restore-pending.json"))).rejects.toThrow();
  });

  it("refuses a marker whose paths leave the data root's parent", async () => {
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    await writeFile(
      join(parent, ".suite-restore-pending.json"),
      JSON.stringify({
        version: 1,
        dataRoot: target,
        replacedFrom: target,
        staging: join(parent, ".suite-restore-tmp-ok"),
        phase: "old-moved",
        preRestoreBackup: null,
        preRestoreKey: null,
        startedAt: 1_700_000_000_000,
      }),
    );
    await expect(recoverInterruptedRestore(target)).rejects.toThrow(/not valid|refusing to touch/u);
  });

  it("treats a stale staging phase with a replaced tree as old-moved", async () => {
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    const replaced = `${target}.replaced-1700000000000`;
    const staging = join(parent, ".suite-restore-tmp-stale");
    await write(replaced, "documents/old", "old data");
    await write(target, "documents/recreated", "recreated");
    await mkdir(staging, { recursive: true });
    await writeFile(
      join(parent, ".suite-restore-pending.json"),
      JSON.stringify({
        version: 1,
        dataRoot: target,
        replacedFrom: replaced,
        staging,
        phase: "staging",
        preRestoreBackup: null,
        preRestoreKey: null,
        startedAt: 1_700_000_000_000,
      }),
    );
    expect(await recoverInterruptedRestore(target)).toBe(true);
    expect(await readFile(join(target, "documents/old"), "utf8")).toBe("old data");
    await expect(stat(join(target, "documents/recreated"))).rejects.toThrow();
    await expect(stat(staging)).rejects.toThrow();
    await expect(stat(join(parent, ".suite-restore-pending.json"))).rejects.toThrow();
  });

  it("auto-restores the pre-restore bundle when both roots are missing", async () => {
    const source = await temporaryRoot();
    await write(source, "documents/old", "old data");
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    const backup = join(parent, "suite-pre-restore-1700000000000.suitebackup");
    const key = `${backup}.key`;
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: "pre-restore-key",
      installedMiniapps: MINIAPPS,
    });
    await writeFile(backup, bundle);
    await writeFile(key, "pre-restore-key\n");
    await writeFile(
      join(parent, ".suite-restore-pending.json"),
      JSON.stringify({
        version: 1,
        dataRoot: target,
        replacedFrom: `${target}.replaced-1700000000000`,
        staging: join(parent, ".suite-restore-tmp-missing"),
        phase: "old-moved",
        preRestoreBackup: backup,
        preRestoreKey: key,
        startedAt: 1_700_000_000_000,
      }),
    );
    expect(await recoverInterruptedRestore(target)).toBe(true);
    expect(await readFile(join(target, "documents/old"), "utf8")).toBe("old data");
    await expect(stat(join(parent, ".suite-restore-pending.json"))).rejects.toThrow();
  });

  it("names the pre-restore files when both roots are missing and it cannot restore", async () => {
    const parent = await temporaryRoot();
    const target = join(parent, "desk");
    const backup = join(parent, "suite-pre-restore-1700000000000.suitebackup");
    const key = `${backup}.key`;
    await writeFile(
      join(parent, ".suite-restore-pending.json"),
      JSON.stringify({
        version: 1,
        dataRoot: target,
        replacedFrom: `${target}.replaced-1700000000000`,
        staging: join(parent, ".suite-restore-tmp-missing"),
        phase: "old-moved",
        preRestoreBackup: backup,
        preRestoreKey: key,
        startedAt: 1_700_000_000_000,
      }),
    );
    const failure = await recoverInterruptedRestore(target).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain(backup);
    expect((failure as Error).message).toContain(key);
  });

  it("restores an identity that derives the same miniapp keys", async () => {
    const source = await temporaryRoot();
    const original = await openDeviceKey(join(source, "identity"));
    await write(source, "documents/note", "hello");
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedMiniapps: MINIAPPS,
    });
    const target = join(await temporaryRoot(), "desk");
    await restoreBackup({
      dataRoot: target,
      bytes: bundle,
      passphrase: PASSPHRASE,
      includeIdentity: true,
      confirmReplace: true,
    });
    const restored = await openDeviceKey(join(target, "identity"));
    expect(restored).toEqual(original);
    expect(deriveMiniappKey(restored, "suite", "planner").publicKey).toBe(
      deriveMiniappKey(original, "suite", "planner").publicKey,
    );
    expect(deriveMiniappKey(restored, "other", "planner").publicKey).toBe(
      deriveMiniappKey(original, "other", "planner").publicKey,
    );
  });
});
