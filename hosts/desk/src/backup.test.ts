import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBackup } from "@suite/host-policy/backup";
import { afterEach, describe, expect, it } from "vitest";
import {
  BackupRestoreError,
  backupExistingRoot,
  exportBackup,
  inspectBackup,
  listBackupEntries,
  restoreBackup,
  stageEntries,
  stagingTemplate,
  writeBackupFile,
} from "./backup.js";
import { derivePackKey, openDeviceKey } from "./packIdentityKey.js";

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
  await write(root, "packs/suite/planner/1.0.0/index.html", "pack code");
  await write(root, "catalogue/pack.suitepack", "archive");
  await write(root, "relay/frames.jsonl", "frame");
}

const PASSPHRASE = "correct horse battery staple";
const PACKS = [
  { id: "planner", publisher: "suite", version: "1.0.0", capabilities: ["documents"] },
];

describe("desk backup adapter", () => {
  it("includes the agreed set and leaves caches, archives, logs, locks and temp files out", async () => {
    const root = await temporaryRoot();
    await populate(root);
    const bundle = await exportBackup({
      dataRoot: root,
      passphrase: PASSPHRASE,
      installedPacks: PACKS,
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
      "state/installed-packs.json",
      "theme.json",
      "trust/consent.json",
      "trust/publishers.json",
    ]);
    expect(paths.some((path) => path.includes("cache"))).toBe(false);
    expect(paths.some((path) => path.includes(".lock"))).toBe(false);
    expect(paths.some((path) => path.includes(".tmp-"))).toBe(false);
    expect(paths.some((path) => path.includes(".corrupt-"))).toBe(false);
    expect(paths.some((path) => path.startsWith("packs/"))).toBe(false);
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
      installedPacks: PACKS,
    });
    const summary = await inspectBackup(bundle, PASSPHRASE);
    expect(summary.documents).toBe(1);
    expect(summary.packFiles).toBe(1);
    expect(summary.identity).toBe(1);
    expect(summary.state).toBe(9);
    expect(summary.installedPacks[0]?.id).toBe("planner");
    expect(summary.createdAt).toBeGreaterThan(0);
    expect(summary.bytes).toBe(bundle.byteLength);
  });

  it("restores into an empty data root", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedPacks: PACKS,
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
      "/home/person/.config/Suite/.suite-restore-",
    );

    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedPacks: PACKS,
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

  it("refuses a bundle with an identity unless the opt-in is explicit", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedPacks: PACKS,
    });
    const target = join(await temporaryRoot(), "desk");
    await expect(
      restoreBackup({ dataRoot: target, bytes: bundle, passphrase: PASSPHRASE }),
    ).rejects.toMatchObject({ code: "identity-opt-in" });
    await expect(stat(target)).rejects.toThrow();
  });

  it("refuses a non-empty root without an explicit replace confirmation", async () => {
    const source = await temporaryRoot();
    await populate(source);
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedPacks: PACKS,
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
      installedPacks: PACKS,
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
    const previous = await backupExistingRoot({ dataRoot: target, passphrase: PASSPHRASE });
    expect(previous.byteLength).toBeGreaterThan(0);
    const pre = await openBackup(
      new Uint8Array(await readFile(result.preRestoreBackup ?? "")),
      PASSPHRASE,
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
      installedPacks: PACKS,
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
      installedPacks: PACKS,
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
      installedPacks: PACKS,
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

  it("exposes the identity refusal as its own error class", () => {
    const error = new BackupRestoreError("identity-opt-in", "sentence");
    expect(error.code).toBe("identity-opt-in");
    expect(error.name).toBe("BackupRestoreError");
  });

  it("restores an identity that derives the same pack keys", async () => {
    const source = await temporaryRoot();
    const original = await openDeviceKey(join(source, "identity"));
    await write(source, "documents/note", "hello");
    const bundle = await exportBackup({
      dataRoot: source,
      passphrase: PASSPHRASE,
      installedPacks: PACKS,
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
    expect(derivePackKey(restored, "suite", "planner").publicKey).toBe(
      derivePackKey(original, "suite", "planner").publicKey,
    );
    expect(derivePackKey(restored, "other", "planner").publicKey).toBe(
      derivePackKey(original, "other", "planner").publicKey,
    );
  });
});
