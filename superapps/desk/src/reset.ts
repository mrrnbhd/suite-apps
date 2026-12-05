import { mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

/**
 * The desktop superapp's Reset Suite adapter.
 *
 * Reset is deliberately conservative, in the same shape as the backup restore:
 * the old data root is moved aside first, a fresh empty root takes its place,
 * and only then is the old tree removed. A failure before the move changes
 * nothing; a failure creating the new root puts the old tree back. A crash
 * between the two steps is undone on the next start from a phase marker beside
 * the root, so the only copy is never deleted before a new root exists.
 *
 * A superapp store can recreate the data root after a failed reset (a space or
 * Screen flush does exactly that). The marker's `staging` and `old-moved`
 * phases therefore treat any root beside the moved tree as recreated, never as
 * the fresh root: recovery removes it and puts the old tree back. Only a
 * recorded `new-placed` phase makes the old tree disposable.
 *
 * The fresh root is empty, which is exactly what first run is: `isFirstRun`
 * reads no onboarding record, no space document and no Screen.
 */

export type ResetSuiteErrorCode = "write-failed" | "swap-failed" | "recovery-needed";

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
  /** A test hook: the swap rename. Production uses `fs.rename`. */
  readonly swapRename?: (from: string, to: string) => Promise<void>;
  /** A test hook: remove a tree. Production uses `fs.rm`. */
  readonly removeTree?: (path: string) => Promise<void>;
}

export interface ResetSuiteResult {
  /** The tree the previous data was moved to, or null when the root held nothing. */
  readonly replacedFrom: string | null;
  /** Whether an existing root was replaced. */
  readonly replaced: boolean;
  /** The old tree is still beside the root; the next start retries its removal. */
  readonly cleanupPending: boolean;
}

const RESET_MARKER = ".suite-reset-pending.json";

type ResetPhase = "staging" | "old-moved" | "new-placed";

interface ResetMarker {
  readonly version: 1;
  readonly dataRoot: string;
  readonly replacedFrom: string;
  readonly phase: ResetPhase;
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
    (record.phase !== "staging" && record.phase !== "old-moved" && record.phase !== "new-placed") ||
    !validMarkerPaths(dataRoot, record.replacedFrom)
  ) {
    throw new Error("the reset marker is not valid; refusing to touch the data root");
  }
  return {
    version: 1,
    dataRoot,
    replacedFrom: record.replacedFrom,
    phase: record.phase,
    startedAt: record.startedAt,
  };
}

/**
 * Finish or undo a reset that a crash interrupted.
 *
 * `new-placed` means the fresh root was recorded and the old tree is
 * disposable. `staging` and `old-moved` mean the moved tree is the only
 * complete copy: a root that exists beside it was recreated by a superapp flush and
 * is removed before the old tree is put back. A delete failure keeps the marker
 * so the next start retries instead of silently leaving the old data behind.
 */
export async function recoverInterruptedReset(dataRoot: string): Promise<boolean> {
  const marker = await readMarker(dataRoot);
  if (marker === null) return false;
  const hasRoot = await pathExists(dataRoot);
  const hasReplaced = await pathExists(marker.replacedFrom);

  if (marker.phase === "new-placed") {
    if (hasRoot) {
      if (hasReplaced) {
        try {
          await rm(marker.replacedFrom, { recursive: true, force: true });
        } catch {
          // Keep the marker: the next start tries the removal again.
          return false;
        }
      }
      await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
      return false;
    }
    if (hasReplaced) {
      await rename(marker.replacedFrom, dataRoot);
      await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
      return true;
    }
    await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
    return false;
  }

  if (hasReplaced) {
    // A root that appeared since the move is a store writing into the gap, not
    // the fresh tree. Keep the old tree.
    if (hasRoot) await rm(dataRoot, { recursive: true, force: true }).catch(() => undefined);
    await rename(marker.replacedFrom, dataRoot);
    await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
    return true;
  }

  // The moved tree is already gone; there is nothing to restore.
  await rm(markerPath(dataRoot), { force: true }).catch(() => undefined);
  return false;
}

/**
 * Reset one data root to a fresh first-run root.
 *
 * The new root is a fresh empty directory beside the old tree, never a delete
 * first: the previous tree is reachable under `<dataRoot>.reset-<timestamp>`
 * until the fresh root is recorded as `new-placed`. If the old tree cannot be
 * put back after a failure, the error is `recovery-needed` and the caller must
 * stop the superapp rather than let a store write into the gap.
 */
export async function resetSuite(options: ResetSuiteOptions): Promise<ResetSuiteResult> {
  const root = options.dataRoot;
  const parent = dirname(root);
  await mkdir(parent, { recursive: true });

  const createRoot =
    options.createRoot ??
    ((path: string) => mkdir(path, { recursive: false, mode: 0o700 }).then(() => undefined));
  const swapRename = options.swapRename ?? rename;
  const removeTree =
    options.removeTree ?? ((path: string) => rm(path, { recursive: true, force: true }));

  if (!(await pathExists(root))) {
    await createRoot(root);
    return { replacedFrom: null, replaced: false, cleanupPending: false };
  }

  const timestamp = (options.now ?? Date.now)();
  const replacedFrom = `${root}.reset-${timestamp}`;
  if (await pathExists(replacedFrom)) {
    throw new ResetSuiteError(
      "write-failed",
      "A previous reset left data at the path this reset would use. Nothing was changed.",
    );
  }

  const marker = (phase: ResetPhase): ResetMarker => ({
    version: 1,
    dataRoot: root,
    replacedFrom,
    phase,
    startedAt: timestamp,
  });

  try {
    await writeMarker(marker("staging"));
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

  /**
   * Put the moved tree back. A root created by a failed or interrupted step is
   * removed first, so the rename has somewhere to land. A false answer means the
   * old tree is still only at its replaced path and the superapp must stop.
   */
  const restoreOld = async (): Promise<boolean> => {
    await removeTree(root).catch(() => undefined);
    return swapRename(replacedFrom, root)
      .then(() => true)
      .catch(() => false);
  };

  const recoveryError = (cause: unknown): ResetSuiteError =>
    new ResetSuiteError(
      "recovery-needed",
      `The previous data could not be put back and is at ${basename(replacedFrom)}. Suite will close; start it again to recover.`,
      { cause },
    );

  try {
    await writeMarker(marker("old-moved"));
  } catch (error) {
    if (await restoreOld()) {
      await rm(markerPath(root), { force: true }).catch(() => undefined);
      throw new ResetSuiteError(
        "swap-failed",
        "Suite could not record the reset. The previous data was put back.",
        { cause: error },
      );
    }
    throw recoveryError(error);
  }

  try {
    await createRoot(root);
  } catch (error) {
    if (await restoreOld()) {
      await rm(markerPath(root), { force: true }).catch(() => undefined);
      throw new ResetSuiteError(
        "swap-failed",
        "The fresh installation could not be created. The previous data was put back.",
        { cause: error },
      );
    }
    throw recoveryError(error);
  }

  try {
    // Only this record makes the old tree disposable. Before it lands, a root
    // beside the moved tree is untrusted and recovery puts the old tree back.
    await writeMarker(marker("new-placed"));
  } catch (error) {
    if (await restoreOld()) {
      await rm(markerPath(root), { force: true }).catch(() => undefined);
      throw new ResetSuiteError(
        "swap-failed",
        "Suite could not record that the fresh installation was in place. The previous data was put back.",
        { cause: error },
      );
    }
    throw recoveryError(error);
  }

  let cleanupPending = false;
  try {
    await removeTree(replacedFrom);
  } catch (error) {
    cleanupPending = true;
    console.warn("[desk] the reset left the previous data tree behind", error);
  }
  if (!cleanupPending) {
    await rm(markerPath(root), { force: true }).catch(() => undefined);
  }
  return { replacedFrom, replaced: true, cleanupPending };
}
