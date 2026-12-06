import { readdir, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Effect } from "effect";
import { backupFileName, planRetention } from "../backups.js";
import { copyFileAtomicEffect } from "./atomic.js";
import { FileMechanicsError } from "./errors.js";

/**
 * Backup rotation, applied.
 *
 * `@suite/superapp-runtime` decides which names may go; this module copies the current file
 * to a new backup and deletes the rest. The two are split so the decision is a
 * test with no filesystem in it.
 *
 * The public functions are promise edges over Effect cores; no superapp imports
 * this module, so the edges only keep the package's own callers unchanged.
 */

export interface BackupOptions {
  /** Distinct UTC days to keep, counting back from the newest. */
  readonly keepDays?: number;
}

export interface PruneResult {
  readonly removed: readonly string[];
  readonly kept: readonly string[];
}

/** Copy `path` to a stamped backup beside it. Returns the backup's path. */
export function writeBackupEffect(
  path: string,
  at: Date,
): Effect.Effect<string, FileMechanicsError> {
  const backupPath = join(dirname(path), backupFileName(basename(path), at));
  return copyFileAtomicEffect(path, backupPath).pipe(Effect.map(() => backupPath));
}

/**
 * Delete the backups of `path` that are past the retention window.
 *
 * A name that does not parse as one of this file's backups is left alone: it is
 * far more likely to be something the user put there than a stray we own.
 *
 * The plan is computed once, from one `readdir`, so a file appearing mid-prune
 * cannot be judged against a stale listing.
 */
export function pruneBackupsEffect(
  path: string,
  options: BackupOptions = {},
): Effect.Effect<PruneResult, FileMechanicsError> {
  return Effect.gen(function* () {
    const directory = dirname(path);
    const names = yield* Effect.tryPromise({
      try: () => readdir(directory),
      catch: (cause) => new FileMechanicsError("prune-failed", directory, cause),
    });
    const plan = planRetention(
      names,
      options.keepDays === undefined
        ? { baseName: basename(path) }
        : { baseName: basename(path), keepDays: options.keepDays },
    );

    const removed: string[] = [];
    for (const name of plan.remove) {
      const candidate = join(directory, name);
      yield* Effect.tryPromise({
        try: () => rm(candidate, { force: true }),
        catch: (cause) => new FileMechanicsError("prune-failed", candidate, cause),
      });
      removed.push(name);
    }

    return { removed, kept: plan.keep };
  });
}

/** Copy `path` to a stamped backup beside it. Promise edge over the Effect core. */
export function writeBackup(path: string, at: Date = new Date()): Promise<string> {
  return Effect.runPromise(writeBackupEffect(path, at));
}

/** Delete the backups of `path` past the retention window. Promise edge. */
export function pruneBackups(path: string, options: BackupOptions = {}): Promise<PruneResult> {
  return Effect.runPromise(pruneBackupsEffect(path, options));
}
