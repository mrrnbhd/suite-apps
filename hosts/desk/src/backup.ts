import { randomUUID } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import {
  BACKUP_EXTENSION,
  type BackupEntryKind,
  BackupError,
  type BackupInputEntry,
  classifyBackupPath,
  createBackup,
  openBackup,
} from "@suite/host-policy/backup";

/**
 * The desktop host's encrypted backup adapter.
 *
 * The shared codec owns the bytes; this module owns the data root. It walks the
 * root once, keeps only the entries the shared classifier includes, adds a
 * synthetic `state/installed-packs.json` so the catalogue can reinstall the
 * pack files a bundle deliberately does not carry, and seals the set with
 * `createBackup`.
 *
 * Restore is deliberately conservative. The bundle is decrypted and every
 * checksum is verified in memory first. The entries are then written to an
 * owner-only staging directory, a pre-restore backup of the current root is
 * written with the same passphrase and format, and only then is the staged tree
 * renamed into place. A failure before that rename leaves the old data root
 * untouched; a failure during it puts the old root back.
 *
 * A bundle that carries the device identity is refused unless the caller passes
 * `includeIdentity: true`, because the restored key replaces this device's key
 * and two live devices with one identity can conflict in sync.
 */

export interface InstalledPackMetadata {
  readonly id: string;
  readonly publisher: string;
  readonly version: string;
  readonly capabilities: readonly string[];
}

export interface BackupSummary {
  readonly createdAt: number;
  readonly bytes: number;
  readonly documents: number;
  readonly packFiles: number;
  readonly state: number;
  readonly identity: number;
  readonly installedPacks: readonly InstalledPackMetadata[];
}

export type BackupRestoreErrorCode =
  | "identity-opt-in"
  | "confirm-replace"
  | "invalid-bundle"
  | "write-failed";

export class BackupRestoreError extends Error {
  readonly code: BackupRestoreErrorCode;

  constructor(code: BackupRestoreErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "BackupRestoreError";
    this.code = code;
  }
}

export interface RestoreResult {
  readonly summary: BackupSummary;
  /** The backup written before the swap, or null when the root held no data. */
  readonly preRestoreBackup: string | null;
  /** Whether the previous root was moved aside. A fresh root is filled in place. */
  readonly replaced: boolean;
}

export interface RestoreOptions {
  readonly dataRoot: string;
  readonly bytes: Uint8Array;
  readonly passphrase: string;
  readonly includeIdentity?: boolean;
  readonly confirmReplace?: boolean;
  readonly now?: () => number;
  /** Where to create the staging directory; the OS temp directory by default. */
  readonly temporaryRoot?: string;
}

/** A file name the save dialog can offer. */
export function defaultBackupName(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `suite-backup-${year}-${month}-${day}.${BACKUP_EXTENSION}`;
}

/**
 * Where a restore stages its entries.
 *
 * It must be on the data root's own filesystem: the final rename moves the tree
 * onto the data root, and `/tmp` is a separate tmpfs on a normal Linux install.
 * A cross-device rename would throw EXDEV after the old root was moved aside.
 */
export function stagingTemplate(dataRoot: string): string {
  return join(dirname(dataRoot), ".suite-restore-");
}

/** One file collected from the data root. */
interface CollectedEntry extends BackupInputEntry {
  readonly absolutePath: string;
}

async function collectFromRoot(
  dataRoot: string,
  installedPacks: readonly InstalledPackMetadata[] | undefined,
): Promise<readonly CollectedEntry[]> {
  const collected: CollectedEntry[] = [];
  const rootStat = await stat(dataRoot).catch(() => null);
  if (rootStat === null || !rootStat.isDirectory()) {
    if (installedPacks !== undefined) {
      collected.push({
        kind: "state",
        path: "state/installed-packs.json",
        bytes: installedPacksBytes(installedPacks),
        absolutePath: join(dataRoot, "state", "installed-packs.json"),
      });
    }
    return collected;
  }

  const walk = async (directory: string): Promise<void> => {
    const children = await readdir(directory, { withFileTypes: true });
    for (const child of children) {
      const absolutePath = join(directory, child.name);
      const relativePath = relative(dataRoot, absolutePath).split(sep).join("/");
      if (child.isSymbolicLink()) continue;
      if (child.isDirectory()) {
        // A directory is entered only when a file directly inside it would be
        // included. This skips caches, downloaded archives, logs and dev roots
        // without walking them first.
        if (classifyBackupPath(`${relativePath}/placeholder`) !== null) {
          await walk(absolutePath);
        }
        continue;
      }
      if (!child.isFile()) continue;
      const kind = classifyBackupPath(relativePath);
      if (kind === null) continue;
      collected.push({
        kind,
        path: relativePath,
        bytes: new Uint8Array(await readFile(absolutePath)),
        absolutePath,
      });
    }
  };
  await walk(dataRoot);

  if (installedPacks !== undefined) {
    const metadataPath = "state/installed-packs.json";
    const index = collected.findIndex((entry) => entry.path === metadataPath);
    const entry: CollectedEntry = {
      kind: "state",
      path: metadataPath,
      bytes: installedPacksBytes(installedPacks),
      absolutePath: join(dataRoot, ...metadataPath.split("/")),
    };
    if (index === -1) collected.push(entry);
    else collected[index] = entry;
  }

  return collected;
}

function installedPacksBytes(packs: readonly InstalledPackMetadata[]): Uint8Array {
  const sorted = [...packs].sort((left, right) => {
    if (left.id !== right.id) return left.id < right.id ? -1 : 1;
    return left.version < right.version ? -1 : left.version > right.version ? 1 : 0;
  });
  return new TextEncoder().encode(
    `${JSON.stringify({
      version: 1,
      packs: sorted.map((pack) => ({
        id: pack.id,
        publisher: pack.publisher,
        version: pack.version,
        capabilities: [...pack.capabilities].sort(),
      })),
    })}\n`,
  );
}

/** Read the installed-pack metadata a bundle (or a data root) records. */
export function parseInstalledPacks(bytes: Uint8Array): readonly InstalledPackMetadata[] {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return [];
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.packs)) return [];
  const packs: InstalledPackMetadata[] = [];
  for (const candidate of record.packs) {
    if (typeof candidate !== "object" || candidate === null) continue;
    const row = candidate as Record<string, unknown>;
    if (
      typeof row.id !== "string" ||
      typeof row.publisher !== "string" ||
      typeof row.version !== "string" ||
      !Array.isArray(row.capabilities)
    ) {
      continue;
    }
    packs.push({
      id: row.id,
      publisher: row.publisher,
      version: row.version,
      capabilities: row.capabilities.filter((value): value is string => typeof value === "string"),
    });
  }
  return packs;
}

/** Build a `.suitebackup` file from one data root. */
export async function exportBackup(options: {
  readonly dataRoot: string;
  readonly passphrase: string;
  readonly installedPacks: readonly InstalledPackMetadata[];
  readonly now?: () => number;
}): Promise<Uint8Array> {
  const collected = await collectFromRoot(options.dataRoot, options.installedPacks);
  return createBackup(
    collected.map(({ kind, path, bytes }) => ({ kind, path, bytes })),
    options.passphrase,
    options.now === undefined ? {} : { createdAt: options.now() },
  );
}

/** Build a pre-restore backup from whatever the root already holds. */
export async function backupExistingRoot(options: {
  readonly dataRoot: string;
  readonly passphrase: string;
  readonly now?: () => number;
}): Promise<Uint8Array> {
  const collected = await collectFromRoot(options.dataRoot, undefined);
  return createBackup(
    collected.map(({ kind, path, bytes }) => ({ kind, path, bytes })),
    options.passphrase,
    options.now === undefined ? {} : { createdAt: options.now() },
  );
}

/** A display summary, so the person sees what a restore would replace. */
export function summarise(
  manifest: {
    readonly createdAt: number;
    readonly entries: readonly { readonly kind: BackupEntryKind }[];
  },
  installedPacks: readonly InstalledPackMetadata[],
  bytes: number,
): BackupSummary {
  const counts: Record<BackupEntryKind, number> = {
    document: 0,
    "pack-file": 0,
    state: 0,
    identity: 0,
  };
  for (const entry of manifest.entries) counts[entry.kind] += 1;
  return {
    createdAt: manifest.createdAt,
    bytes,
    documents: counts.document,
    packFiles: counts["pack-file"],
    state: counts.state,
    identity: counts.identity,
    installedPacks,
  };
}

/** Decrypt a bundle enough to describe it, without writing anything. */
export async function inspectBackup(bytes: Uint8Array, passphrase: string): Promise<BackupSummary> {
  const opened = await openBackup(bytes, passphrase);
  const metadata = opened.entries.find((entry) => entry.path === "state/installed-packs.json");
  return summarise(
    opened.manifest,
    metadata === undefined ? [] : parseInstalledPacks(metadata.bytes),
    bytes.byteLength,
  );
}

/**
 * Write verified entries into a staging directory with owner-only permissions.
 *
 * Exported for the failure test: a writer that rejects leaves its caller with no
 * swap to undo, which is the property a restore depends on.
 */
export async function stageEntries(
  staging: string,
  entries: readonly Pick<BackupInputEntry, "path" | "bytes">[],
  write: (target: string, bytes: Uint8Array) => Promise<void> = (target, bytes) =>
    writeFile(target, bytes, { mode: 0o600 }),
): Promise<void> {
  await mkdir(staging, { recursive: true, mode: 0o700 });
  await chmod(staging, 0o700);
  for (const entry of entries) {
    const target = join(staging, ...entry.path.split("/"));
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await write(target, entry.bytes);
  }
}

async function hasData(directory: string): Promise<boolean> {
  try {
    const children = await readdir(directory);
    return children.length > 0;
  } catch {
    return false;
  }
}

/** Write one bundle to a host-chosen destination atomically. */
export async function writeBackupFile(destination: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${destination}.tmp-${randomUUID()}`;
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  try {
    handle = await open(temporary, "w", 0o600);
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporary, destination);
  } catch (error) {
    if (handle !== null) await handle.close().catch(() => undefined);
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Restore one bundle into a data root.
 *
 * The old root is moved to `<dataRoot>.replaced-<timestamp>` and removed only
 * after the staged tree is in place. A pre-restore backup is written first, so a
 * person who replaces the wrong identity still has the old state in one file.
 */
export async function restoreBackup(options: RestoreOptions): Promise<RestoreResult> {
  const opened = await openBackup(options.bytes, options.passphrase);
  for (const entry of opened.entries) {
    if (classifyBackupPath(entry.path) !== entry.kind) {
      throw new BackupRestoreError(
        "invalid-bundle",
        "This backup names an entry this host cannot restore. Nothing was changed.",
      );
    }
  }

  const hasIdentity = opened.entries.some((entry) => entry.kind === "identity");
  if (hasIdentity && options.includeIdentity !== true) {
    throw new BackupRestoreError(
      "identity-opt-in",
      "This backup contains this device's identity. Restoring it replaces the key this device uses, and two live devices with one identity can conflict in sync. Choose to include the identity only if this device is the one you are moving.",
    );
  }

  const entries = opened.entries.filter(
    (entry) => options.includeIdentity === true || entry.kind !== "identity",
  );
  const metadata = entries.find((entry) => entry.path === "state/installed-packs.json");
  const summary = summarise(
    opened.manifest,
    metadata === undefined ? [] : parseInstalledPacks(metadata.bytes),
    options.bytes.byteLength,
  );

  const existing = await hasData(options.dataRoot);
  if (existing && options.confirmReplace !== true) {
    throw new BackupRestoreError(
      "confirm-replace",
      "This device already has Suite data. Confirm replacing it before restoring a backup.",
    );
  }

  const now = options.now ?? Date.now;
  const timestamp = now();
  const parent = dirname(options.dataRoot);
  await mkdir(parent, { recursive: true });

  let preRestoreBackup: string | null = null;
  if (existing) {
    const preBytes = await backupExistingRoot({
      dataRoot: options.dataRoot,
      passphrase: options.passphrase,
      now,
    });
    preRestoreBackup = join(parent, `suite-pre-restore-${timestamp}.${BACKUP_EXTENSION}`);
    await writeBackupFile(preRestoreBackup, preBytes);
  }

  const temporaryRoot = options.temporaryRoot;
  const template =
    temporaryRoot === undefined
      ? stagingTemplate(options.dataRoot)
      : join(temporaryRoot, "suite-restore-");
  let staging: string | null = null;
  let replacedFrom: string | null = null;
  try {
    staging = await mkdtemp(template);
    await chmod(staging, 0o700);
    await stageEntries(staging, entries);
    for (const entry of entries) {
      const written = await stat(join(staging, ...entry.path.split("/")));
      if (!written.isFile() || written.size !== entry.bytes.byteLength) {
        throw new BackupRestoreError(
          "write-failed",
          "The restored data could not be written completely. The previous data was left alone.",
        );
      }
    }

    if (existing) {
      replacedFrom = `${options.dataRoot}.replaced-${timestamp}`;
      await rename(options.dataRoot, replacedFrom);
    }
    try {
      await rename(staging, options.dataRoot);
      staging = null;
    } catch (error) {
      if (replacedFrom !== null) {
        await rename(replacedFrom, options.dataRoot).catch(() => undefined);
        replacedFrom = null;
      }
      throw new BackupRestoreError(
        "write-failed",
        "The restored data could not be put in place. The previous data was left alone.",
        { cause: error },
      );
    }
  } finally {
    if (staging !== null)
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
  }

  if (replacedFrom !== null) {
    await rm(replacedFrom, { recursive: true, force: true }).catch(() => undefined);
  }

  return { summary, preRestoreBackup, replaced: existing };
}

/** A read-only check the settings surface uses before offering restore. */
export async function dataRootPresent(dataRoot: string): Promise<boolean> {
  return hasData(dataRoot);
}

/** The file names a data root keeps, for tests and for a host's own diagnostics. */
export async function listBackupEntries(dataRoot: string): Promise<readonly string[]> {
  const collected = await collectFromRoot(dataRoot, undefined);
  return collected.map((entry) => `${entry.kind}:${entry.path}`).sort();
}

/** The shared error is re-exported so a host catches one class from its adapter. */
export { BackupError };
