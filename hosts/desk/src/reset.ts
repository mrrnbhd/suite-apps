import { mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

/**
 * The desktop host's Reset Suite adapter.
 *
 * Reset is deliberately conservative, in the same shape as the backup restore:
 * the old data root is moved aside first, a fresh empty root takes its place,
 * and only then is the old tree removed. A failure before the move changes
 * nothing; a failure creating the new root puts the old tree back. A crash
 * between the two steps is undone on the next start from a marker beside the
 * root, so the only copy is never deleted before a new root exists.
 *
 * The fresh root is empty, which is exactly what first run is: `isFirstRun`
 * reads no onboarding record, no space document and no Screen.
 */

export type ResetSuiteErrorCode = "write-failed" | "swap-failed";

export class ResetSuiteError extends Error {
  readonly code: ResetSuiteErrorCode;

  constructor(code: ResetSuiteErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ResetSuiteError";
    this.code = code;
  }
}

export interface ResetSuiteOptions {
  readonly dataRoot: string;
  readonly now?: () => number;
  /** A test hook: create the fresh root. Production uses `fs.mkdir`. */
  readonly createRoot?: (path: string) => Promise<void>;
  /** A test hook: the first rename. Production uses `fs.rename`. */
  readonly swapRename?: (from: string, to: string) => Promise<void>;
}

export interface ResetSuiteResult {
  /** The tree the previous data was moved to, or null when the root held nothing. */
  readonly replacedFrom: string | null;
  /** Whether an existing root was replaced. */
  readonly replaced: boolean;
}

const RESET_MARKER = ".suite-reset-pending.json";

interface ResetMarker {
  readonly version: 1;
  readonly dataRoot: string;
  readonly replacedFrom: string;
  readonly startedAt: number;
}

function markerPath(dataRoot: string): string {
  return join(dirname(dataRoot), RESET_MARKER);
}

async function pathExists(path: string): Promise<boolean> {
  return stat(path)
    .then(() => true)
    .catch(() => false);
}

async function writeSynced(target: string, bytes: Uint8Array): Promise<void> {
  const handle = await open(target, "w", 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function writeMarker(marker: ResetMarker): Promise<void> {
  const temporary = `${markerPath(marker.dataRoot)}.tmp`;
  const bytes = new TextEncoder().encode(`${JSON.stringify(marker)}\n`);
  await writeSynced(temporary, bytes);
  await rename(temporary, markerPath(marker.dataRoot));
}

function validMarkerPaths(dataRoot: string, replacedFrom: string): boolean {
  const parent = resolve(dirname(dataRoot));
  const replaced = resolve(replacedFrom);
  if (replaced === resolve(dataRoot)) return false;
  if (dirname(replaced) !== parent) return false;
  return basename(replaced).startsWith(`${basename(dataRoot)}.reset-`);
}

async function readMarker(dataRoot: string): Promise<ResetMarker | null> {
  let text: string;
  try {
    text = await readFile(markerPath(dataRoot), "utf8");
  } catch (error) {
    if ((error as { readonly code?: string }).code === "ENOENT") return null;
    throw new Error("the reset marker could not be read; refusing to touch the data root", {
      cause: error,
    });
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error("the reset marker is not valid JSON; refusing to touch the data root", {
      cause: error,
    });
  }
  if (typeof value !== "object" || value === null) {
    throw new Error("the reset marker is not an object; refusing to touch the data root");
  }
  const record = value as Record<string, unknown>;
  if (
    record.version !== 1 ||
    record.dataRoot !== dataRoot ||
    typeof record.replacedFrom !== "string" ||
    typeof record.startedAt !== "number" ||
    !validMarkerPaths(dataRoot, record.replacedFrom)
  ) {
    throw new Error("the reset marker is not valid; refusing to touch the data root");
  }
  return {
    version: 1,
    dataRoot,
    replacedFrom: record.replacedFrom,
    startedAt: record.startedAt,
  };
}

/**
 * Finish or undo a reset that a crash interrupted.
 *
 * The marker is written before the old root moves. A missing root with the
 * replaced tree present means the crash landed between the two steps, so the
 * old tree is put back. A root that exists beside the replaced tree means the
 * fresh root was made, so the reset completed and the old tree is disposable.
 */
export async function recoverInterruptedReset(dataRoot: string): Promise<boolean> {
  const marker = await readMarker(dataRoot);
  if (marker === null) return false;
  const hasRoot = await pathExists(dataRoot);
  const hasReplaced = await pathExists(marker.replacedFrom);

  if (!hasRoot && hasReplaced) {
    await rename(marker.replacedFrom, dataRoot);
    await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
    return true;
  }
  if (hasRoot && hasReplaced) {
    await rm(marker.replacedFrom, { recursive: true, force: true }).catch(() => undefined);
  }
  await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
  return false;
}

/**
 * Reset one data root to a fresh first-run root.
 *
 * The new root is a fresh empty directory beside the old tree, never a delete
 * first: the previous tree is reachable under `<dataRoot>.reset-<timestamp>`
 * until the fresh root is in place.
 */
export async function resetSuite(options: ResetSuiteOptions): Promise<ResetSuiteResult> {
  const root = options.dataRoot;
  const parent = dirname(root);
  await mkdir(parent, { recursive: true });

  const createRoot =
    options.createRoot ??
    ((path: string) => mkdir(path, { recursive: false, mode: 0o700 }).then(() => undefined));
  const swapRename = options.swapRename ?? rename;

  if (!(await pathExists(root))) {
    await createRoot(root);
    return { replacedFrom: null, replaced: false };
  }

  const timestamp = (options.now ?? Date.now)();
  const replacedFrom = `${root}.reset-${timestamp}`;
  if (await pathExists(replacedFrom)) {
    throw new ResetSuiteError(
      "write-failed",
      "A previous reset left data at the path this reset would use. Nothing was changed.",
    );
  }

  try {
    await writeMarker({
      version: 1,
      dataRoot: root,
      replacedFrom,
      startedAt: timestamp,
    });
  } catch (error) {
    throw new ResetSuiteError(
      "write-failed",
      "Suite could not record the reset, so nothing was changed.",
      { cause: error },
    );
  }

  try {
    await swapRename(root, replacedFrom);
  } catch (error) {
    await rm(markerPath(root), { force: true }).catch(() => undefined);
    throw new ResetSuiteError(
      "swap-failed",
      "The data could not be moved aside. Nothing was changed.",
      { cause: error },
    );
  }

  try {
    await createRoot(root);
  } catch (error) {
    const restored = await swapRename(replacedFrom, root)
      .then(() => true)
      .catch(() => false);
    if (restored) {
      await rm(markerPath(root), { force: true }).catch(() => undefined);
      throw new ResetSuiteError(
        "swap-failed",
        "The fresh installation could not be created. The previous data was put back.",
        { cause: error },
      );
    }
    throw new ResetSuiteError(
      "swap-failed",
      `The fresh installation could not be created and the previous data is at ${basename(replacedFrom)}. Start Suite again to recover.`,
      { cause: error },
    );
  }

  await rm(replacedFrom, { recursive: true, force: true }).catch(() => undefined);
  await rm(markerPath(root), { force: true }).catch(() => undefined);
  return { replacedFrom, replaced: true };
}
