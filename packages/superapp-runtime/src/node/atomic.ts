import { randomUUID } from "node:crypto";
import type { FileHandle } from "node:fs/promises";
import { copyFile, open, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Effect } from "effect";
import { FileMechanicsError } from "./errors.js";

/**
 * Write a whole file or change nothing.
 *
 * The sequence is temp file → `fsync` → `rename` → `fsync` the directory. A
 * half-written envelope is the one failure this product cannot tolerate, since
 * the file *is* the workspace: a crash mid-write must leave the previous version
 * intact, not a truncated JSON document that no reader will accept.
 *
 * The temp file is created in the destination directory on purpose. A rename
 * across directories is a copy plus a delete on many filesystems, which puts the
 * atomicity back where it started.
 *
 * Every public function here is a promise edge over an Effect core. No superapp
 * imports this module, so the edges exist only to keep the package's callers
 * unchanged while the mechanics stay Effect-shaped.
 */

export interface AtomicWriteOptions {
  /**
   * Whether to `fsync` the containing directory after the rename. Default
   * `true`; pass `false` where the platform refuses to open a directory handle.
   */
  readonly syncDirectory?: boolean;
}

/**
 * Best effort. Losing this loses the guarantee that the rename survives a
 * power cut, not the guarantee that the file is whole, so an unopenable
 * directory is a success here rather than a failure worth reporting.
 */
/**
 * Run `use` with an open handle and close it whichever way the work ends.
 *
 * The close belongs to both paths: a handle kept open after a failed write leaks a
 * descriptor for the life of the process, and the original chain closed only on
 * success. `Promise.reject` keeps this a value rather than a throw.
 */
function withFileHandle<A>(
  path: string,
  flags: string,
  mode: number | undefined,
  use: (handle: FileHandle) => Promise<A>,
): Promise<A> {
  const opened = mode === undefined ? open(path, flags) : open(path, flags, mode);
  return opened.then((handle) =>
    use(handle).then(
      (value) => handle.close().then(() => value),
      (cause) => handle.close().then(() => Promise.reject(cause)),
    ),
  );
}

function syncDirectoryEffect(path: string): Effect.Effect<void> {
  // A directory that cannot be opened for reading is not an error here.
  return Effect.tryPromise({
    try: () => withFileHandle(path, "r", undefined, (handle) => handle.sync()),
    catch: () => undefined,
  }).pipe(Effect.ignore);
}

function withTempFileEffect(
  path: string,
  write: (temp: string) => Effect.Effect<void, FileMechanicsError>,
): Effect.Effect<void, FileMechanicsError> {
  const directory = dirname(path);
  const temp = join(directory, `.${basename(path)}.${randomUUID()}.tmp`);
  return write(temp).pipe(
    Effect.flatMap(() =>
      Effect.tryPromise({
        try: () => rename(temp, path),
        catch: (cause) => new FileMechanicsError("write-failed", path, cause),
      }),
    ),
    Effect.catchTag("FileMechanicsError", (failure) =>
      removeQuietly(temp).pipe(Effect.flatMap(() => Effect.fail(failure))),
    ),
  );
}

/** Remove a temp file that may never have been created; never fails. */
function removeQuietly(path: string): Effect.Effect<void> {
  return Effect.tryPromise({
    try: () => rm(path, { force: true }),
    // A directory that cannot be opened for reading is not an error here.
    catch: () => undefined,
  }).pipe(Effect.ignore);
}

/** Replace `path` with `bytes`, atomically. */
export function writeFileAtomicEffect(
  path: string,
  bytes: Uint8Array,
  options: AtomicWriteOptions = {},
): Effect.Effect<void, FileMechanicsError> {
  const write = withTempFileEffect(path, (temp) =>
    Effect.tryPromise({
      try: () =>
        withFileHandle(temp, "wx", 0o600, (handle) =>
          handle.writeFile(bytes).then(() => handle.sync()),
        ),
      catch: (cause) => new FileMechanicsError("write-failed", path, cause),
    }),
  );
  if (options.syncDirectory === false) return write;
  return write.pipe(Effect.flatMap(() => syncDirectoryEffect(dirname(path))));
}

/** Copy `from` over `to`, atomically. Used for a backup, which may be large. */
export function copyFileAtomicEffect(
  from: string,
  to: string,
  options: AtomicWriteOptions = {},
): Effect.Effect<void, FileMechanicsError> {
  const write = withTempFileEffect(to, (temp) =>
    Effect.tryPromise({
      try: () => copyFile(from, temp),
      catch: (cause) => new FileMechanicsError("write-failed", to, cause),
    }),
  );
  if (options.syncDirectory === false) return write;
  return write.pipe(Effect.flatMap(() => syncDirectoryEffect(dirname(to))));
}

/** Move a finished temp file into place, for a writer that already has one. */
export function replaceFileEffect(
  temp: string,
  path: string,
): Effect.Effect<void, FileMechanicsError> {
  return Effect.tryPromise({
    try: () => rename(temp, path),
    catch: (cause) => new FileMechanicsError("rename-failed", path, cause),
  }).pipe(Effect.flatMap(() => syncDirectoryEffect(dirname(path))));
}

/** Replace `path` with `bytes`, atomically. Promise edge over the Effect core. */
export function writeFileAtomic(
  path: string,
  bytes: Uint8Array,
  options: AtomicWriteOptions = {},
): Promise<void> {
  return Effect.runPromise(writeFileAtomicEffect(path, bytes, options));
}

/** Copy `from` over `to`, atomically. Promise edge over the Effect core. */
export function copyFileAtomic(
  from: string,
  to: string,
  options: AtomicWriteOptions = {},
): Promise<void> {
  return Effect.runPromise(copyFileAtomicEffect(from, to, options));
}

/** Move a finished temp file into place. Promise edge over the Effect core. */
export function replaceFile(temp: string, path: string): Promise<void> {
  return Effect.runPromise(replaceFileEffect(temp, path));
}
