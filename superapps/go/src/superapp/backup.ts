import {
  BACKUP_EXTENSION,
  type BackupEntryKind,
  BackupError,
  type BackupInputEntry,
  type BackupLimits,
  classifyBackupPath,
  createBackup,
  DEFAULT_BACKUP_LIMITS,
  openBackup,
} from "@suite/superapp-runtime/policy/backup";

/**
 * Suite Go's encrypted backup adapter.
 *
 * The phone has no single filesystem root: documents live in IndexedDB, small
 * state in `localStorage`, miniapp files and the device key under Capacitor's
 * private `Directory.Data`, and installed miniapps are directories the catalogue
 * can rebuild. This module joins those stores into the same `.suitebackup`
 * container suite Go writes, through the shared codec and the shared path
 * classifier. The layer below (`GoBackupStore`) is the only platform code.
 *
 * A bundle is superapp-specific: it records `superapp: "go"` and another superapp's bundle
 * is refused before any store is touched. A restore validates every entry before
 * it writes one, saves a pre-restore bundle with its own random key, then
 * replaces the stores. The phone has no atomic rename across three stores, so a
 * failure after the first write rolls the previous stores back from the copy it
 * already holds; if that rollback fails, the pre-restore bundle in Documents is
 * the recovery path. Miniapp archives are never copied: only their
 * `{id, publisher, version, capabilities}` is recorded; the catalogue does not
 * reinstall automatically.
 */

export interface GoBackupFile {
  /** A path relative to the app's private data directory, slash-separated. */
  readonly path: string;
  readonly bytes: Uint8Array;
}

export interface GoBackupDocument {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly title: string;
  readonly bytes: Uint8Array;
  readonly savedAt: number;
}

export interface GoInstalledMiniappMetadata {
  readonly id: string;
  readonly publisher: string;
  readonly version: string;
  readonly capabilities: readonly string[];
}

/** Everything the adapter needs from the platform. A test supplies an in-memory store. */
export interface GoBackupStore {
  /** Every `suite-go:` key-value entry, as `[full key, value]`. */
  keys(): Promise<readonly (readonly [string, string])[]>;
  replaceKeys(entries: readonly (readonly [string, string])[]): Promise<void>;
  /** Every file under `miniapp-files/`, with its path relative to the data directory. */
  files(): Promise<readonly GoBackupFile[]>;
  replaceFiles(files: readonly GoBackupFile[]): Promise<void>;
  documents(): Promise<readonly GoBackupDocument[]>;
  replaceDocuments(records: readonly GoBackupDocument[]): Promise<void>;
  readIdentity(): Promise<string | null>;
  writeIdentity(text: string): Promise<void>;
  removeIdentity(): Promise<void>;
  /** Save the pre-restore bundle and its recovery key where the person can reach them. */
  savePreRestore(name: string, bytes: Uint8Array, key: string): Promise<string | null>;
}

export interface GoBackupSummary {
  readonly createdAt: number;
  readonly bytes: number;
  readonly documents: number;
  readonly miniappFiles: number;
  readonly state: number;
  readonly identity: number;
  readonly installedMiniapps: readonly GoInstalledMiniappMetadata[];
}

export type GoBackupRestoreErrorCode = "confirm-replace" | "invalid-bundle" | "write-failed";

export class GoBackupRestoreError extends Error {
  readonly code: GoBackupRestoreErrorCode;

  constructor(code: GoBackupRestoreErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "GoBackupRestoreError";
    this.code = code;
  }
}

export interface GoRestoreResult {
  readonly summary: GoBackupSummary;
  readonly preRestoreBackup: string | null;
  readonly preRestoreKey: string | null;
  readonly replaced: boolean;
}

interface DocumentIndexRow {
  readonly id: string;
  readonly moduleId: string;
  readonly name: string;
  readonly title: string;
  readonly savedAt: number;
}

const DOCUMENT_INDEX = "state/documents.json";
const INSTALLED_MINIAPPS = "state/installed-miniapps.json";
const LOCAL_STORAGE = "state/local-storage.json";
const IDENTITY = "identity/device.json";

const MIB = 1024 * 1024;

/** A phone is tighter than the codec default. */
export const GO_BACKUP_LIMITS: BackupLimits = {
  ...DEFAULT_BACKUP_LIMITS,
  maxContainerBytes: 256 * MIB,
  maxManifestBytes: 8 * MIB,
  maxTotalBytes: 256 * MIB,
  maxEntryBytes: 64 * MIB,
  maxEntries: 20_000,
};

function randomPassphrase(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function encoder(): TextEncoder {
  return new TextEncoder();
}

function decoder(): TextDecoder {
  return new TextDecoder();
}

function installedMiniappsBytes(miniapps: readonly GoInstalledMiniappMetadata[]): Uint8Array {
  const sorted = [...miniapps].sort((left, right) =>
    left.id === right.id ? (left.version < right.version ? -1 : 1) : left.id < right.id ? -1 : 1,
  );
  return encoder().encode(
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

function parseInstalledMiniapps(bytes: Uint8Array): readonly GoInstalledMiniappMetadata[] {
  try {
    const value = JSON.parse(decoder().decode(bytes)) as { miniapps?: unknown };
    if (!Array.isArray(value.miniapps)) return [];
    const miniapps: GoInstalledMiniappMetadata[] = [];
    for (const candidate of value.miniapps) {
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
        capabilities: row.capabilities.filter(
          (value): value is string => typeof value === "string",
        ),
      });
    }
    return miniapps;
  } catch {
    return [];
  }
}

function documentIndex(records: readonly GoBackupDocument[]): Uint8Array {
  const rows: DocumentIndexRow[] = records
    .map((record) => ({
      id: record.id,
      moduleId: record.moduleId,
      name: record.name,
      title: record.title,
      savedAt: record.savedAt,
    }))
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return encoder().encode(JSON.stringify(rows));
}

function parseDocumentIndex(bytes: Uint8Array): readonly DocumentIndexRow[] {
  try {
    const value = JSON.parse(decoder().decode(bytes)) as unknown;
    if (!Array.isArray(value)) return [];
    const rows: DocumentIndexRow[] = [];
    for (const candidate of value) {
      if (typeof candidate !== "object" || candidate === null) continue;
      const row = candidate as Record<string, unknown>;
      if (
        typeof row.id !== "string" ||
        typeof row.moduleId !== "string" ||
        typeof row.name !== "string" ||
        typeof row.title !== "string" ||
        typeof row.savedAt !== "number"
      ) {
        continue;
      }
      rows.push({
        id: row.id,
        moduleId: row.moduleId,
        name: row.name,
        title: row.title,
        savedAt: row.savedAt,
      });
    }
    return rows;
  } catch {
    return [];
  }
}

function documentPath(record: GoBackupDocument): string {
  return `documents/${record.moduleId}/${record.id}`;
}

async function collectEntries(
  store: GoBackupStore,
  installedMiniapps: readonly GoInstalledMiniappMetadata[] | undefined,
): Promise<readonly BackupInputEntry[]> {
  const entries: BackupInputEntry[] = [];

  const keys = [...(await store.keys())].sort((left, right) =>
    left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0,
  );
  entries.push({
    kind: "state",
    path: LOCAL_STORAGE,
    bytes: encoder().encode(JSON.stringify(Object.fromEntries(keys))),
  });

  const files = await store.files();
  for (const file of files) {
    if (classifyBackupPath(file.path) !== "miniapp-file") continue;
    entries.push({ kind: "miniapp-file", path: file.path, bytes: file.bytes });
  }

  const records = await store.documents();
  entries.push({ kind: "state", path: DOCUMENT_INDEX, bytes: documentIndex(records) });
  for (const record of records) {
    const path = documentPath(record);
    if (classifyBackupPath(path) !== "document") continue;
    entries.push({ kind: "document", path, bytes: record.bytes });
  }

  const identity = await store.readIdentity();
  if (identity !== null) {
    entries.push({ kind: "identity", path: IDENTITY, bytes: encoder().encode(identity) });
  }

  if (installedMiniapps !== undefined) {
    entries.push({
      kind: "state",
      path: INSTALLED_MINIAPPS,
      bytes: installedMiniappsBytes(installedMiniapps),
    });
  }

  return entries;
}

/** Write one encrypted bundle from this device's stores. */
export async function exportGoBackup(options: {
  readonly store: GoBackupStore;
  readonly passphrase: string;
  readonly installedMiniapps: readonly GoInstalledMiniappMetadata[];
  readonly now?: () => number;
}): Promise<Uint8Array> {
  const entries = await collectEntries(options.store, options.installedMiniapps);
  const bytes = await createBackup(entries, options.passphrase, {
    superapp: "go",
    ...(options.now === undefined ? {} : { createdAt: options.now() }),
  });
  if (bytes.byteLength > GO_BACKUP_LIMITS.maxContainerBytes) {
    throw new BackupError(
      "too-large",
      "This installation is larger than this phone's backup limit. Nothing was written.",
    );
  }
  return bytes;
}

function summarise(
  manifest: { readonly createdAt: number; readonly entries: readonly { kind: BackupEntryKind }[] },
  installedMiniapps: readonly GoInstalledMiniappMetadata[],
  bytes: number,
): GoBackupSummary {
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

/** Decrypt enough to describe a bundle, writing nothing. */
export async function inspectGoBackup(
  bytes: Uint8Array,
  passphrase: string,
): Promise<GoBackupSummary> {
  const opened = await openBackup(bytes, passphrase, {
    expectedSuperapp: "go",
    limits: GO_BACKUP_LIMITS,
  });
  const metadata = opened.entries.find((entry) => entry.path === INSTALLED_MINIAPPS);
  return summarise(
    opened.manifest,
    metadata === undefined ? [] : parseInstalledMiniapps(metadata.bytes),
    bytes.byteLength,
  );
}

async function storeHasData(store: GoBackupStore): Promise<boolean> {
  if ((await store.keys()).length > 0) return true;
  if ((await store.files()).length > 0) return true;
  if ((await store.documents()).length > 0) return true;
  return (await store.readIdentity()) !== null;
}

function entryText(entries: readonly { path: string; bytes: Uint8Array }[], path: string): string {
  const entry = entries.find((candidate) => candidate.path === path);
  return entry === undefined ? "" : decoder().decode(entry.bytes);
}

async function applyEntries(
  store: GoBackupStore,
  entries: readonly {
    readonly kind: BackupEntryKind;
    readonly path: string;
    readonly bytes: Uint8Array;
  }[],
  options: { readonly removeMissingIdentity: boolean },
): Promise<void> {
  const identity = entries.find((entry) => entry.kind === "identity");
  if (identity !== undefined) await store.writeIdentity(decoder().decode(identity.bytes));
  else if (options.removeMissingIdentity) await store.removeIdentity();

  const localText = entryText(entries, LOCAL_STORAGE);
  const localEntries: [string, string][] = [];
  if (localText.length > 0) {
    const parsed = JSON.parse(localText) as unknown;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      for (const entry of Object.entries(parsed)) {
        if (typeof entry[1] === "string" && entry[0].startsWith("suite-go:")) {
          localEntries.push([entry[0], entry[1]]);
        }
      }
    }
  }
  // An absent map clears the shell state rather than merging it.
  await store.replaceKeys(localEntries);

  const index = entries.find((entry) => entry.path === DOCUMENT_INDEX);
  const rows = index === undefined ? [] : parseDocumentIndex(index.bytes);
  const records: GoBackupDocument[] = [];
  for (const row of rows) {
    const entry = entries.find(
      (candidate) => candidate.path === `documents/${row.moduleId}/${row.id}`,
    );
    if (entry === undefined) continue;
    records.push({ ...row, bytes: entry.bytes });
  }
  await store.replaceDocuments(records);

  const files = entries
    .filter((entry) => entry.kind === "miniapp-file")
    .map((entry) => ({ path: entry.path, bytes: entry.bytes }));
  await store.replaceFiles(files);
}

/**
 * Restore one bundle into this device's stores.
 *
 * Everything is validated before the first write. If the bundle carries an
 * identity, the caller must opt in; the restored key replaces this device's key
 * and two live devices with one identity can conflict in sync.
 */
export async function restoreGoBackup(options: {
  readonly store: GoBackupStore;
  readonly bytes: Uint8Array;
  readonly passphrase: string;
  readonly includeIdentity?: boolean;
  readonly confirmReplace?: boolean;
  readonly now?: () => number;
}): Promise<GoRestoreResult> {
  const opened = await openBackup(options.bytes, options.passphrase, {
    expectedSuperapp: "go",
    limits: GO_BACKUP_LIMITS,
  });
  for (const entry of opened.entries) {
    if (classifyBackupPath(entry.path) !== entry.kind) {
      throw new GoBackupRestoreError(
        "invalid-bundle",
        "This backup names an entry this superapp cannot restore. Nothing was changed.",
      );
    }
  }

  const metadata = opened.entries.find((entry) => entry.path === INSTALLED_MINIAPPS);
  const summary = summarise(
    opened.manifest,
    metadata === undefined ? [] : parseInstalledMiniapps(metadata.bytes),
    options.bytes.byteLength,
  );

  const existing = await storeHasData(options.store);
  if (existing && options.confirmReplace !== true) {
    throw new GoBackupRestoreError(
      "confirm-replace",
      "This device already has Suite data. Confirm replacing it before restoring a backup.",
    );
  }

  const now = options.now ?? Date.now;
  let preRestoreBackup: string | null = null;
  let preRestoreKey: string | null = null;
  let previousEntries: readonly BackupInputEntry[] | null = null;
  if (existing) {
    previousEntries = await collectEntries(options.store, undefined);
    // The pre-restore copy gets its own random key. The passphrase typed for the
    // incoming bundle must not open this device's previous data.
    const recoveryPassphrase = randomPassphrase();
    const previousBytes = await createBackup(previousEntries, recoveryPassphrase, {
      superapp: "go",
      createdAt: now(),
    });
    const name = `suite-pre-restore-${now()}.${BACKUP_EXTENSION}`;
    preRestoreBackup = await options.store.savePreRestore(name, previousBytes, recoveryPassphrase);
    preRestoreKey = preRestoreBackup === null ? null : `${preRestoreBackup}.key`;
  }

  const bundleIdentity = opened.entries.filter((entry) => entry.kind === "identity");
  const useBundleIdentity = options.includeIdentity === true && bundleIdentity.length > 0;
  const entries: readonly BackupInputEntry[] = [
    ...opened.entries
      .filter((entry) => entry.kind !== "identity")
      .map(({ kind, path, bytes }) => ({ kind, path, bytes })),
    ...(useBundleIdentity
      ? bundleIdentity.map(({ kind, path, bytes }) => ({ kind, path, bytes }))
      : []),
  ];

  try {
    // Declining the identity, or a bundle with no identity, leaves this device's
    // key untouched: `applyEntries` only writes a key it was given.
    await applyEntries(options.store, entries, { removeMissingIdentity: false });
  } catch (error) {
    if (previousEntries === null) {
      throw new GoBackupRestoreError(
        "write-failed",
        "The restore did not finish. This device had no previous data, so there was nothing to put back.",
        { cause: error },
      );
    }
    try {
      await applyEntries(options.store, previousEntries, { removeMissingIdentity: true });
    } catch (rollbackError) {
      const recovery = preRestoreBackup ?? "the pre-restore backup in Documents";
      const key = preRestoreKey === null ? "its key file" : `the key beside it (${preRestoreKey})`;
      throw new GoBackupRestoreError(
        "write-failed",
        `The restore did not finish and the previous data could not be put back automatically. Restore ${recovery} with ${key} from Settings → Backup → Choose a backup….`,
        { cause: rollbackError },
      );
    }
    throw new GoBackupRestoreError(
      "write-failed",
      "The restore did not finish; the previous Suite data was put back. Nothing else is required.",
      { cause: error },
    );
  }

  return { summary, preRestoreBackup, preRestoreKey, replaced: existing };
}

export { BackupError };

/** A dated name the share sheet can offer. */
export function backupFileName(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `suite-backup-${year}-${month}-${day}.${BACKUP_EXTENSION}`;
}
