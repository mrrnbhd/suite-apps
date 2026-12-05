import { randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import {
  BACKUP_EXTENSION,
  type BackupEntryKind,
  BackupError,
  type BackupInputEntry,
  classifyBackupPath,
  createBackup,
  DEFAULT_BACKUP_LIMITS,
  openBackup,
} from "@suite/superapp-runtime/policy/backup";

/**
 * The desktop superapp's encrypted backup adapter.
 *
 * The shared codec owns the bytes; this module owns the data root. It walks the
 * root once, keeps only the entries the shared classifier includes, adds a
 * synthetic `state/installed-miniapps.json` so the installed apps are recorded (the
 * person reinstalls them; nothing restores the code automatically), and seals
 * the set with `createBackup` for superapp `desk`.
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
 * A bundle records `superapp: "desk"`; the other superapp's bundle is refused before a
 * write. The device identity may replace this device's key, but declining keeps
 * the current key, and a bundle with no identity also leaves it alone.
 */

export interface InstalledMiniappMetadata {
  readonly id: string;
  readonly publisher: string;
  readonly version: string;
  readonly capabilities: readonly string[];
}

export interface BackupSummary {
  readonly createdAt: number;
  readonly bytes: number;
  readonly documents: number;
  readonly miniappFiles: number;
  readonly state: number;
  readonly identity: number;
  readonly installedMiniapps: readonly InstalledMiniappMetadata[];
}

export type BackupRestoreErrorCode =
  | "confirm-replace"
  | "invalid-bundle"
  | "write-failed"
  | "swap-failed";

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
  /** A test hook: the two swap renames. Production uses `fs.rename`. */
  readonly swapRename?: (from: string, to: string) => Promise<void>;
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
  return join(dirname(dataRoot), ".suite-restore-tmp-");
}

const RECOVERY_MARKER = ".suite-restore-pending.json";

interface RecoveryMarker {
  readonly version: 1;
  readonly dataRoot: string;
  readonly replacedFrom: string;
  readonly staging: string;
  /** `staging` before the old rename, `old-moved` after it, `new-placed` after the new rename. */
  readonly phase: "staging" | "old-moved" | "new-placed";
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
  let text: string;
  try {
    text = await readFile(recoveryMarkerPath(dataRoot), "utf8");
  } catch (error) {
    if ((error as { readonly code?: string }).code === "ENOENT") return null;
    throw new Error("the restore marker could not be read; refusing to touch the data root", {
      cause: error,
    });
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error("the restore marker is not valid JSON; refusing to touch the data root", {
      cause: error,
    });
  }
  if (typeof value !== "object" || value === null) {
    throw new Error("the restore marker is not an object; refusing to touch the data root");
  }
  const record = value as Record<string, unknown>;
  if (
    record.version !== 1 ||
    record.dataRoot !== dataRoot ||
    typeof record.replacedFrom !== "string" ||
    typeof record.staging !== "string" ||
    (record.phase !== "staging" && record.phase !== "old-moved" && record.phase !== "new-placed") ||
    typeof record.startedAt !== "number" ||
    !validMarkerPaths(dataRoot, record.replacedFrom, record.staging)
  ) {
    throw new Error("the restore marker is not valid; refusing to touch the data root");
  }
  return {
    version: 1,
    dataRoot,
    replacedFrom: record.replacedFrom,
    staging: record.staging,
    phase: record.phase,
    preRestoreBackup: typeof record.preRestoreBackup === "string" ? record.preRestoreBackup : null,
    preRestoreKey: typeof record.preRestoreKey === "string" ? record.preRestoreKey : null,
    startedAt: record.startedAt,
  };
}

/** A marker may only name this root's sibling replaced tree and staging directory. */
function validMarkerPaths(dataRoot: string, replacedFrom: string, staging: string): boolean {
  const parent = dirname(dataRoot);
  const root = resolve(dataRoot);
  const replaced = resolve(replacedFrom);
  const staged = resolve(staging);
  if (replaced === root || staged === root) return false;
  if (dirname(replaced) !== resolve(parent)) return false;
  if (!basename(replaced).startsWith(`${basename(dataRoot)}.replaced-`)) return false;
  if (dirname(staged) !== resolve(parent)) return false;
  if (!basename(staged).startsWith(".suite-restore-tmp-")) return false;
  return true;
}

class MissingRestoreRootError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingRestoreRootError";
  }
}

function missingRootError(marker: RecoveryMarker): MissingRestoreRootError {
  const backup = marker.preRestoreBackup ?? "the pre-restore backup";
  const key = marker.preRestoreKey ?? "its .key file";
  return new MissingRestoreRootError(
    `The interrupted restore has no data root and no replaced tree. Restore ${backup} and enter the passphrase from ${key}.`,
  );
}

function validPreRestorePaths(marker: RecoveryMarker): boolean {
  if (marker.preRestoreBackup === null || marker.preRestoreKey === null) return false;
  const parent = resolve(dirname(marker.dataRoot));
  const backup = resolve(marker.preRestoreBackup);
  const key = resolve(marker.preRestoreKey);
  if (dirname(backup) !== parent || dirname(key) !== parent) return false;
  const name = basename(backup);
  return name.startsWith("suite-pre-restore-") && key === `${backup}.key`;
}

/**
 * Last resort: put the pre-restore bundle back when both the data root and the
 * replaced tree are gone. This is the document's Settings path made reachable
 * without starting the app; a failure names both files in the native dialog.
 */
async function autoRestoreOrThrow(marker: RecoveryMarker): Promise<true> {
  if (!validPreRestorePaths(marker)) throw missingRootError(marker);
  const backup = marker.preRestoreBackup as string;
  const keyFile = marker.preRestoreKey as string;
  try {
    const passphrase = (await readFile(keyFile, "utf8")).trim();
    const bytes = new Uint8Array(await readFile(backup));
    await restoreBackup({
      dataRoot: marker.dataRoot,
      bytes,
      passphrase,
      includeIdentity: true,
      confirmReplace: true,
    });
    await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
    await rm(recoveryMarkerPath(marker.dataRoot), { force: true });
    return true;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MissingRestoreRootError(
      `The interrupted restore has no data root and no replaced tree, and the pre-restore bundle could not be put back automatically. Restore ${backup} and enter the passphrase from ${keyFile}. ${detail}`,
    );
  }
}

/**
 * Finish or undo a restore that a crash interrupted.
 *
 * The marker records the phase. `staging` means the old root was not moved yet;
 * `old-moved` means the replaced tree is the only complete copy until the staged
 * rename succeeds, so a staging directory that still exists is proof the new
 * rename did not complete and the old tree is put back. `new-placed` means the
 * staged tree is the data root and the replaced tree is disposable. A recreated
 * data root beside an `old-moved` marker is not trusted. If neither root exists,
 * the launch stops with the pre-restore path instead of opening an empty root.
 */
export async function recoverInterruptedRestore(dataRoot: string): Promise<boolean> {
  const marker = await readRecoveryMarker(dataRoot);
  const parent = dirname(dataRoot);
  if (marker !== null) {
    const hasRoot = await pathExists(dataRoot);
    const hasReplaced = await pathExists(marker.replacedFrom);
    const hasStaging = await pathExists(marker.staging);
    try {
      if (marker.phase === "new-placed") {
        if (!hasRoot) {
          if (!hasReplaced) return autoRestoreOrThrow(marker);
          await rename(marker.replacedFrom, dataRoot);
          await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
          await rm(recoveryMarkerPath(dataRoot), { force: true });
          return true;
        }
        if (hasReplaced) await rm(marker.replacedFrom, { recursive: true, force: true });
        await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return false;
      }

      if (marker.phase === "staging") {
        // The old rename happens before the old-moved write. A replaced tree
        // proves the old root moved even when the marker still says staging, so
        // a root that appeared since is a store writing into the gap, not the
        // restored tree. Keep the old tree.
        if (hasReplaced) {
          if (hasRoot) await rm(dataRoot, { recursive: true, force: true });
          await rename(marker.replacedFrom, dataRoot);
          await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
          await rm(recoveryMarkerPath(dataRoot), { force: true });
          return true;
        }
        if (!hasRoot) return autoRestoreOrThrow(marker);
        // The old root is still in place; the staging tree is unfinished.
        await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return false;
      }

      // old-moved: the staging directory still existing means the new rename did
      // not happen. A root that appeared since is a store writing into the gap,
      // not the restored tree.
      if (hasStaging) {
        if (!hasReplaced) return autoRestoreOrThrow(marker);
        if (hasRoot) await rm(dataRoot, { recursive: true, force: true });
        await rename(marker.replacedFrom, dataRoot);
        await rm(marker.staging, { recursive: true, force: true }).catch(() => undefined);
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return true;
      }
      if (hasRoot) {
        if (hasReplaced) await rm(marker.replacedFrom, { recursive: true, force: true });
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return false;
      }
      if (hasReplaced) {
        await rename(marker.replacedFrom, dataRoot);
        await rm(recoveryMarkerPath(dataRoot), { force: true });
        return true;
      }
      return autoRestoreOrThrow(marker);
    } catch (error) {
      // Keep the marker: the next start tries again rather than hiding the state.
      if (error instanceof MissingRestoreRootError) throw error;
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
  installedMiniapps: readonly InstalledMiniappMetadata[] | undefined,
): Promise<readonly CollectedEntry[]> {
  const collected: CollectedEntry[] = [];
  const rootStat = await stat(dataRoot).catch(() => null);
  if (rootStat === null || !rootStat.isDirectory()) {
    if (installedMiniapps !== undefined) {
      collected.push({
        kind: "state",
        path: "state/installed-miniapps.json",
        bytes: installedMiniappsBytes(installedMiniapps),
        absolutePath: join(dataRoot, "state", "installed-miniapps.json"),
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

  if (installedMiniapps !== undefined) {
    const metadataPath = "state/installed-miniapps.json";
    const index = collected.findIndex((entry) => entry.path === metadataPath);
    const entry: CollectedEntry = {
      kind: "state",
      path: metadataPath,
      bytes: installedMiniappsBytes(installedMiniapps),
      absolutePath: join(dataRoot, ...metadataPath.split("/")),
    };
    if (index === -1) collected.push(entry);
    else collected[index] = entry;
  }

  return collected;
}

function installedMiniappsBytes(miniapps: readonly InstalledMiniappMetadata[]): Uint8Array {
  const sorted = [...miniapps].sort((left, right) => {
    if (left.id !== right.id) return left.id < right.id ? -1 : 1;
    return left.version < right.version ? -1 : left.version > right.version ? 1 : 0;
  });
  return new TextEncoder().encode(
    `${JSON.stringify({
      version: 1,
      miniapps: sorted.map((miniapp) => ({
        id: miniapp.id,
        publisher: miniapp.publisher,
        version: miniapp.version,
        capabilities: [...miniapp.capabilities].sort(),
      })),
    })}\n`,
  );
}

/** Read the installed-miniapp metadata a bundle (or a data root) records. */
export function parseInstalledMiniapps(bytes: Uint8Array): readonly InstalledMiniappMetadata[] {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return [];
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.miniapps)) return [];
  const miniapps: InstalledMiniappMetadata[] = [];
  for (const candidate of record.miniapps) {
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
    miniapps.push({
      id: row.id,
      publisher: row.publisher,
      version: row.version,
      capabilities: row.capabilities.filter((value): value is string => typeof value === "string"),
    });
  }
  return miniapps;
}

/** Build a `.suitebackup` file from one data root. */
export async function exportBackup(options: {
  readonly dataRoot: string;
  readonly passphrase: string;
  readonly installedMiniapps: readonly InstalledMiniappMetadata[];
  readonly now?: () => number;
}): Promise<Uint8Array> {
  const collected = await collectFromRoot(options.dataRoot, options.installedMiniapps);
  const bytes = await createBackup(
    collected.map(({ kind, path, bytes }) => ({ kind, path, bytes })),
    options.passphrase,
    {
      superapp: "desk",
      ...(options.now === undefined ? {} : { createdAt: options.now() }),
    },
  );
  if (bytes.byteLength > DEFAULT_BACKUP_LIMITS.maxContainerBytes) {
    throw new BackupError(
      "too-large",
      "This installation is larger than this superapp's backup limit. Nothing was written.",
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
      superapp: "desk",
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
  installedMiniapps: readonly InstalledMiniappMetadata[],
  bytes: number,
): BackupSummary {
  const counts: Record<BackupEntryKind, number> = {
    document: 0,
    "miniapp-file": 0,
    state: 0,
    identity: 0,
  };
  for (const entry of manifest.entries) counts[entry.kind] += 1;
  return {
    createdAt: manifest.createdAt,
    bytes,
    documents: counts.document,
    miniappFiles: counts["miniapp-file"],
    state: counts.state,
    identity: counts.identity,
    installedMiniapps,
  };
}

/** Decrypt a bundle enough to describe it, without writing anything. */
export async function inspectBackup(bytes: Uint8Array, passphrase: string): Promise<BackupSummary> {
  const opened = await openBackup(bytes, passphrase, { expectedSuperapp: "desk" });
  const metadata = opened.entries.find((entry) => entry.path === "state/installed-miniapps.json");
  return summarise(
    opened.manifest,
    metadata === undefined ? [] : parseInstalledMiniapps(metadata.bytes),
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

/** Write one bundle to a superapp-chosen destination atomically. */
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
    // Make the rename itself durable; the marker's phase must not be stale after
    // a crash that the file fsync alone would not cover.
    const directory = await open(dirname(destination), "r").catch(() => null);
    if (directory !== null) {
      await directory.sync().catch(() => undefined);
      await directory.close().catch(() => undefined);
    }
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
  const opened = await openBackup(options.bytes, options.passphrase, { expectedSuperapp: "desk" });
  for (const entry of opened.entries) {
    if (classifyBackupPath(entry.path) !== entry.kind) {
      throw new BackupRestoreError(
        "invalid-bundle",
        "This backup names an entry this superapp cannot restore. Nothing was changed.",
      );
    }
  }

  const metadata = opened.entries.find((entry) => entry.path === "state/installed-miniapps.json");
  const summary = summarise(
    opened.manifest,
    metadata === undefined ? [] : parseInstalledMiniapps(metadata.bytes),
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
  // leaves the current key alone, so both superapps agree on "keep this device".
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
  const swapRename = options.swapRename ?? rename;
  let staging: string | null = null;
  let keepStaging = false;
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
      // The marker and its phase are fsynced before each rename, so a crash can
      // tell "old root not moved", "old root only", and "new root in place" apart.
      await writeRecoveryMarker({
        version: 1,
        dataRoot: options.dataRoot,
        replacedFrom,
        staging,
        phase: "staging",
        preRestoreBackup,
        preRestoreKey,
        startedAt: timestamp,
      });
      try {
        await swapRename(options.dataRoot, replacedFrom);
      } catch (error) {
        await rm(markerPath, { force: true }).catch(() => undefined);
        throw new BackupRestoreError(
          "write-failed",
          "The restored data could not be put in place. The previous data is still in place.",
          { cause: error },
        );
      }
      try {
        await writeRecoveryMarker({
          version: 1,
          dataRoot: options.dataRoot,
          replacedFrom,
          staging,
          phase: "old-moved",
          preRestoreBackup,
          preRestoreKey,
          startedAt: timestamp,
        });
      } catch (error) {
        // The old root is at `.replaced-*` and the marker cannot record that. Do
        // not keep running with a missing root; the next start restores it.
        keepStaging = true;
        throw new BackupRestoreError(
          "swap-failed",
          `The old data was moved to ${basename(replacedFrom)} but Suite could not record the restore. Suite will close; start it again to recover.`,
          { cause: error },
        );
      }
    }

    let newPlaced = false;
    const stagedPath = staging;
    try {
      await swapRename(staging, options.dataRoot);
      newPlaced = true;
      staging = null;
      if (replacedFrom !== null) {
        await writeRecoveryMarker({
          version: 1,
          dataRoot: options.dataRoot,
          replacedFrom,
          staging: stagedPath,
          phase: "new-placed",
          preRestoreBackup,
          preRestoreKey,
          startedAt: timestamp,
        });
      }
    } catch (error) {
      if (newPlaced) {
        throw new BackupRestoreError(
          "swap-failed",
          "The restored data is in place but Suite could not record that the swap finished. Suite will close; start it again to verify the data.",
          { cause: error },
        );
      }
      if (replacedFrom !== null) {
        const restored = await swapRename(replacedFrom, options.dataRoot)
          .then(() => true)
          .catch(() => false);
        if (restored) {
          replacedFrom = null;
          await rm(markerPath, { force: true }).catch(() => undefined);
          throw new BackupRestoreError(
            "write-failed",
            "The restored data could not be put in place. The previous data was put back.",
            { cause: error },
          );
        }
        // Keep the staging tree: the marker's `old-moved` + existing staging is
        // how the next start knows the old tree is the only complete copy.
        keepStaging = true;
        throw new BackupRestoreError(
          "swap-failed",
          `The restored data could not be put in place and the rollback failed. This device's previous data is at ${basename(replacedFrom)}. Suite will close; start it again to recover.`,
          { cause: error },
        );
      }
      await rm(markerPath, { force: true }).catch(() => undefined);
      throw new BackupRestoreError(
        "write-failed",
        "The restored data could not be put in place. There was no previous data to keep.",
        { cause: error },
      );
    }
  } finally {
    if (staging !== null && !keepStaging) {
      await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    }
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

/** The file names a data root keeps, for tests and for a superapp's own diagnostics. */
export async function listBackupEntries(dataRoot: string): Promise<readonly string[]> {
  const collected = await collectFromRoot(dataRoot, undefined);
  return collected.map((entry) => `${entry.kind}:${entry.path}`).sort();
}

/** The shared error is re-exported so a superapp catches one class from its adapter. */
export { BackupError };
