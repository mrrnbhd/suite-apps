import { randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import {
  BACKUP_EXTENSION,
  type BackupEntryKind,
  BackupError,
  type BackupInputEntry,
  classifyBackupPath,
  createBackup,
  DEFAULT_BACKUP_LIMITS,
  openBackup,
} from "@suite/host-policy/backup";

/**
 * The desktop host's encrypted backup adapter.
 *
 * The shared codec owns the bytes; this module owns the data root. It walks the
 * root once, keeps only the entries the shared classifier includes, adds a
 * synthetic `state/installed-packs.json` so the installed apps are recorded (the
 * person reinstalls them; nothing restores the code automatically), and seals
 * the set with `createBackup` for host `desk`.
 *
 * Restore is deliberately conservative. The bundle is decrypted and every
 * checksum is verified in memory first. The entries are written to an owner-only
 * staging directory beside the data root, on the same filesystem, and fsynced. A
 * pre-restore backup of the current root is written with its own random key, a
 * recovery marker is written, and only then is the old root moved aside and the
 * staged tree renamed into place. A failure before that rename leaves the old
 * data root untouched; a failure during it puts the old root back, and a crash
 * between the two renames is undone on the next start from the marker.
 *
 * A bundle records `host: "desk"`; the other host's bundle is refused before a
 * write. The device identity may replace this device's key, but declining keeps
 * the current key, and a bundle with no identity also leaves it alone.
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

export type BackupRestoreErrorCode = "confirm-replace" | "invalid-bundle" | "write-failed";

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
  /** The recovery key saved beside that backup, or null. */
  readonly preRestoreKey: string | null;
  /** Whether the previous root was moved aside. A fresh root is filled in place. */
  readonly replaced: boolean;
}

export interface RestoreOptions {
  readonly dataRoot: string;
  readonly bytes: Uint8Array;
  readonly passphrase: string;
  /** Restore the bundle's device key. False preserves this device's key. */
  readonly includeIdentity?: boolean;
  readonly confirmReplace?: boolean;
  readonly now?: () => number;
  /** A test hook: stage under another directory. Production stages beside the root. */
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

const RECOVERY_MARKER = ".suite-restore-pending.json";

interface RecoveryMarker {
  readonly version: 1;
  readonly dataRoot: string;
  readonly replacedFrom: string;
  readonly staging: string;
  readonly preRestoreBackup: string | null;
  readonly preRestoreKey: string | null;
  readonly startedAt: number;
}

function recoveryMarkerPath(dataRoot: string): string {
  return join(dirname(dataRoot), RECOVERY_MARKER);
}

async function pathExists(path: string): Promise<boolean> {
  return stat(path)
    .then(() => true)
    .catch(() => false);
}

async function writeRecoveryMarker(marker: RecoveryMarker): Promise<void> {
  const bytes = new TextEncoder().encode(`${JSON.stringify(marker)}\n`);
  await writeBackupFile(recoveryMarkerPath(marker.dataRoot), bytes);
}

async function readRecoveryMarker(dataRoot: string): Promise<RecoveryMarker | null> {
  try {
    const value = JSON.parse(
      new TextDecoder().decode(await readFile(recoveryMarkerPath(dataRoot))),
    ) as unknown;
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    if (
      record.version !== 1 ||
      typeof record.dataRoot !== "string" ||
      typeof record.replacedFrom !== "string" ||
      typeof record.staging !== "string" ||
      typeof record.startedAt !== "number"
    ) {
      return null;
    }
    return {
      version: 1,
      dataRoot: record.dataRoot,
      replacedFrom: record.replacedFrom,
      staging: record.staging,
      preRestoreBackup:
        typeof record.preRestoreBackup === "string" ? record.preRestoreBackup : null,
      preRestoreKey: typeof record.preRestoreKey === "string" ? record.preRestoreKey : null,
      startedAt: record.startedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Finish or undo a restore that a crash interrupted between the two renames.
 *
 * If the data root is missing and the replaced tree exists, the tree is put
 * back. If the data root exists, the swap had completed (or had not started),
 * so the leftover tree and marker are removed. Orphan staging directories older
 * than a day are swept in the same pass.
 */
export async function recoverInterruptedRestore(dataRoot: string): Promise<boolean> {
  const marker = await readRecoveryMarker(dataRoot);
  const parent = dirname(dataRoot);
  if (marker !== null) {
    try {
      if (await pathExists(dataRoot)) {
        if (await pathExists(marker.replacedFrom)) {
          await rm(marker.replacedFrom, { recursive: true, force: true });
        }
        if (marker.staging !== dataRoot) {
          await rm(marker.staging, { recursive: true, force: true });
        }
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return false;
      }
      if (await pathExists(marker.replacedFrom)) {
        await rename(marker.replacedFrom, dataRoot);
        await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return true;
      }
      await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
      await rm(recoveryMarkerPath(dataRoot), { force: true });
    } catch (error) {
      // Keep the marker: the next start tries again rather than hiding the state.
      throw new Error("an interrupted restore could not be recovered", { cause: error });
    }
  }

  // Best-effort sweep of old plaintext staging. The single-instance lock means
  // no other restore is live in this process.
  try {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const name of await readdir(parent)) {
      if (!name.startsWith(".suite-restore-")) continue;
      const candidate = join(parent, name);
      const info = await stat(candidate);
      if (info.isDirectory() && info.mtimeMs < cutoff) {
        await rm(candidate, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  } catch {
    // A missing parent is first run.
  }
  return false;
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
  const bytes = await createBackup(
    collected.map(({ kind, path, bytes }) => ({ kind, path, bytes })),
    options.passphrase,
    {
      host: "desk",
      ...(options.now === undefined ? {} : { createdAt: options.now() }),
    },
  );
  if (bytes.byteLength > DEFAULT_BACKUP_LIMITS.maxContainerBytes) {
    throw new BackupError(
      "too-large",
      "This installation is larger than this host's backup limit. Nothing was written.",
    );
  }
  return bytes;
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
    {
      host: "desk",
      ...(options.now === undefined ? {} : { createdAt: options.now() }),
    },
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
  const opened = await openBackup(bytes, passphrase, { expectedHost: "desk" });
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
  write: (target: string, bytes: Uint8Array) => Promise<void> = writeFileSynced,
): Promise<void> {
  await mkdir(staging, { recursive: true, mode: 0o700 });
  await chmod(staging, 0o700);
  for (const entry of entries) {
    const target = join(staging, ...entry.path.split("/"));
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await write(target, entry.bytes);
  }
  // Flush the directory entries too, so the renamed tree is durable.
  const handle = await open(staging, "r").catch(() => null);
  if (handle !== null) {
    await handle.sync().catch(() => undefined);
    await handle.close().catch(() => undefined);
  }
}

/** Write one file, flush it, and close it. */
async function writeFileSynced(target: string, bytes: Uint8Array): Promise<void> {
  const handle = await open(target, "w", 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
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
  const opened = await openBackup(options.bytes, options.passphrase, { expectedHost: "desk" });
  for (const entry of opened.entries) {
    if (classifyBackupPath(entry.path) !== entry.kind) {
      throw new BackupRestoreError(
        "invalid-bundle",
        "This backup names an entry this host cannot restore. Nothing was changed.",
      );
    }
  }

  const metadata = opened.entries.find((entry) => entry.path === "state/installed-packs.json");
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
  let preRestoreKey: string | null = null;
  if (existing) {
    // The pre-restore copy gets its own random key. The passphrase typed for the
    // incoming bundle must not open this device's previous data.
    const recoveryPassphrase = randomBytes(32).toString("base64url");
    const preBytes = await backupExistingRoot({
      dataRoot: options.dataRoot,
      passphrase: recoveryPassphrase,
      now,
    });
    preRestoreBackup = join(parent, `suite-pre-restore-${timestamp}.${BACKUP_EXTENSION}`);
    preRestoreKey = `${preRestoreBackup}.key`;
    await writeBackupFile(preRestoreBackup, preBytes);
    await writeFileSynced(preRestoreKey, new TextEncoder().encode(`${recoveryPassphrase}\n`));
  }

  // A declined identity keeps this device's key. A bundle with no identity also
  // leaves the current key alone, so both hosts agree on "keep this device".
  const bundleIdentity = opened.entries.filter((entry) => entry.kind === "identity");
  const useBundleIdentity = options.includeIdentity === true && bundleIdentity.length > 0;
  const entries: BackupInputEntry[] = opened.entries
    .filter((entry) => entry.kind !== "identity")
    .map(({ kind, path, bytes }) => ({ kind, path, bytes }));
  if (useBundleIdentity) {
    entries.push(...bundleIdentity.map(({ kind, path, bytes }) => ({ kind, path, bytes })));
  } else {
    const current = await collectFromRoot(options.dataRoot, undefined);
    for (const entry of current) {
      if (entry.kind === "identity") {
        entries.push({ kind: entry.kind, path: entry.path, bytes: entry.bytes });
      }
    }
  }

  const temporaryRoot = options.temporaryRoot;
  const template =
    temporaryRoot === undefined
      ? stagingTemplate(options.dataRoot)
      : join(temporaryRoot, "suite-restore-");
  const markerPath = recoveryMarkerPath(options.dataRoot);
  let staging: string | null = null;
  let replacedFrom: string | null = existing ? `${options.dataRoot}.replaced-${timestamp}` : null;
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

    if (replacedFrom !== null) {
      // The marker is the startup's proof that a rename may have half-happened.
      await writeRecoveryMarker({
        version: 1,
        dataRoot: options.dataRoot,
        replacedFrom,
        staging,
        preRestoreBackup,
        preRestoreKey,
        startedAt: timestamp,
      });
      await rename(options.dataRoot, replacedFrom);
    }
    try {
      await rename(staging, options.dataRoot);
      staging = null;
    } catch (error) {
      if (replacedFrom !== null) {
        const restored = await rename(replacedFrom, options.dataRoot)
          .then(() => true)
          .catch(() => false);
        if (restored) {
          replacedFrom = null;
          await rm(markerPath, { force: true }).catch(() => undefined);
        }
      } else {
        await rm(markerPath, { force: true }).catch(() => undefined);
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
  await rm(markerPath, { force: true }).catch(() => undefined);

  return { summary, preRestoreBackup, preRestoreKey, replaced: existing };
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
