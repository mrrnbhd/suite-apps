import { randomUUID } from "node:crypto";
import type { Stats } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type {
  FileEntry,
  FileLock,
  FileReadOptions,
  FileWriteOptions,
} from "@suite/miniapp-runtime";
import { Effect } from "effect";
import { FileStoreError } from "./errors.js";
import { MINIAPP_FILE_MAX_BYTES } from "./limits.js";
import { LockTable } from "./lock.js";
import { checkRelativePath, isInside, normaliseRoot, resolveInsideEffect } from "./path.js";

export { MINIAPP_FILE_MAX_BYTES };

export interface RemoveOptions {
  readonly recursive?: boolean;
}

export interface MiniappFileStoreOptions {
  readonly maxFileBytes?: number;
  readonly now?: () => Date;
}

/**
 * Node's `errno` for one failure, mapped to the code a miniapp branches on.
 *
 * `error` is the raw rejection, so this is the one place the store reads
 * `NodeJS.ErrnoException`; everything above it speaks `FileStoreError`.
 */
function codeOf(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error
    ? (error as { readonly code?: string }).code
    : undefined;
}

function generic(error: unknown): FileStoreError {
  const code = codeOf(error);
  if (code === "ENOENT") return new FileStoreError("not-found", "file not found", error);
  if (code === "EACCES" || code === "EPERM") {
    return new FileStoreError("io", "file is not accessible", error);
  }
  if (code === "ENOSPC") return new FileStoreError("io", "there is no room left", error);
  if (code === "ENOTDIR") return new FileStoreError("not-a-directory", "not a directory", error);
  if (code === "EISDIR") return new FileStoreError("not-a-file", "not a file", error);
  if (code === "ENOTEMPTY") return new FileStoreError("io", "directory is not empty", error);
  return new FileStoreError("io", "file operation failed", error);
}

/** A promise call, wrapped once, with `generic` mapping its rejection. */
function attempt<A>(run: () => Promise<A>): Effect.Effect<A, FileStoreError> {
  return Effect.tryPromise({ try: run, catch: generic });
}

/**
 * One miniapp's scoped files.
 *
 * The store owns the root; every public path is relative and every real path is
 * checked against the root's real path. Symlinks, devices and other non-regular
 * files are refused. Atomic writes, backups and locks are superapp-owned so a miniapp
 * does not have to reimplement them.
 *
 * Each method is an Effect with `FileStoreError` on the error track
 * (`…Effect`), and the method both superapps already call is the promise edge
 * over it. The edge exists because the hosts and `@suite/miniapp-runtime`'s
 * `FileService` are `Promise`-shaped; converting them is the hosts' own slice.
 */
/**
 * Walk up from `start` to the nearest ancestor that exists, refusing a symlink.
 *
 * Module scope rather than a method: it reads no instance state, and a private method
 * cannot be exercised directly, which is how it kept swallowing errors unnoticed.
 *
 * Only a genuinely absent ancestor is walked past. A directory this process cannot
 * search is not a missing one: skipping it would move the boundary check to a higher
 * directory and then blame the write on something else.
 */
export function nearestExistingDirectory(start: string): Effect.Effect<string, FileStoreError> {
  return Effect.gen(function* (): Effect.gen.Return<string, FileStoreError> {
    let current = start;
    while (true) {
      const found = yield* attempt(() => lstat(current)).pipe(
        Effect.catchTag("FileStoreError", (failure) =>
          failure.code === "not-found" ? Effect.succeed(null) : Effect.fail(failure),
        ),
      );
      if (found !== null) {
        if (found.isSymbolicLink()) {
          return yield* new FileStoreError("symlink", "path is not a regular file");
        }
        if (!found.isDirectory()) {
          return yield* new FileStoreError("not-a-directory", "not a directory");
        }
        return current;
      }
      const next = dirname(current);
      if (next === current) {
        return yield* new FileStoreError("io", "could not resolve the miniapp root");
      }
      current = next;
    }
  });
}

export class MiniappFileStore {
  readonly #root: string;
  readonly #realRoot: string;
  readonly #maxFileBytes: number;
  readonly #now: () => Date;
  readonly #locks = new LockTable();

  private constructor(root: string, realRoot: string, options: MiniappFileStoreOptions) {
    this.#root = root;
    this.#realRoot = realRoot;
    this.#maxFileBytes = options.maxFileBytes ?? MINIAPP_FILE_MAX_BYTES;
    this.#now = options.now ?? (() => new Date());
  }

  static openEffect(
    root: string,
    options: MiniappFileStoreOptions = {},
  ): Effect.Effect<MiniappFileStore, FileStoreError> {
    const absolute = normaliseRoot(root);
    return Effect.gen(function* (): Effect.gen.Return<MiniappFileStore, FileStoreError> {
      yield* attempt(() => mkdir(absolute, { recursive: true }));
      const real = yield* attempt(() => realpath(absolute));
      return new MiniappFileStore(absolute, real, options);
    });
  }

  static open(root: string, options: MiniappFileStoreOptions = {}): Promise<MiniappFileStore> {
    return Effect.runPromise(MiniappFileStore.openEffect(root, options));
  }

  /** The root, for superapp-side logging. Never send this to a miniapp. */
  get root(): string {
    return this.#root;
  }

  listEffect(path = ""): Effect.Effect<readonly FileEntry[], FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      readonly FileEntry[],
      FileStoreError
    > {
      const { candidate, info } = yield* this.#guardExisting(path, true);
      if (!info.isDirectory()) {
        return yield* new FileStoreError("not-a-directory", "not a directory");
      }

      const entries = yield* attempt(() => readdir(candidate, { withFileTypes: true }));
      const found: FileEntry[] = [];
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        if (!entry.isFile() && !entry.isDirectory()) continue;
        const relative = path.length === 0 ? entry.name : `${path}/${entry.name}`;
        // A file that vanished between the directory read and its stat is skipped;
        // every other failure is the listing's failure, not a reason to hide an entry
        // the caller will not see.
        const details = yield* attempt(() => lstat(join(candidate, entry.name))).pipe(
          Effect.catchTag("FileStoreError", (failure) =>
            failure.code === "not-found" ? Effect.succeed(null) : Effect.fail(failure),
          ),
        );
        if (details === null) continue;
        if (details.isSymbolicLink()) continue;
        if (!details.isFile() && !details.isDirectory()) continue;
        found.push(this.#entry(relative, details));
      }
      return found.sort((left, right) => left.name.localeCompare(right.name));
    });
  }

  list(path = ""): Promise<readonly FileEntry[]> {
    return Effect.runPromise(this.listEffect(path));
  }

  statEffect(path: string): Effect.Effect<FileEntry | null, FileStoreError> {
    return this.#guardExisting(path, true).pipe(
      Effect.map(({ info }) => this.#entry(path, info)),
      Effect.catchTag("FileStoreError", (failure) =>
        failure.code === "not-found" ? Effect.succeed(null) : Effect.fail(failure),
      ),
    );
  }

  stat(path: string): Promise<FileEntry | null> {
    return Effect.runPromise(this.statEffect(path));
  }

  mkdirEffect(path: string): Effect.Effect<void, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      void,
      FileStoreError
    > {
      yield* checkRelativePath(path);
      const { candidate } = yield* this.#guardParent(path);
      yield* attempt(() => mkdir(candidate, { recursive: true }));
      yield* this.#guardExisting(path, true);
      return undefined;
    });
  }

  mkdir(path: string): Promise<void> {
    return Effect.runPromise(this.mkdirEffect(path));
  }

  readEffect(
    path: string,
    options: FileReadOptions = {},
  ): Effect.Effect<Uint8Array, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      Uint8Array,
      FileStoreError
    > {
      yield* checkRelativePath(path);
      const { candidate, info } = yield* this.#guardExisting(path, false);
      if (!info.isFile()) {
        return yield* new FileStoreError("not-a-file", "not a file");
      }
      const limit = Math.min(options.maxBytes ?? this.#maxFileBytes, this.#maxFileBytes);
      if (info.size > limit) {
        return yield* new FileStoreError("too-large", "file is too large");
      }
      return yield* attempt(() => readFile(candidate).then((data) => new Uint8Array(data)));
    });
  }

  read(path: string, options: FileReadOptions = {}): Promise<Uint8Array> {
    return Effect.runPromise(this.readEffect(path, options));
  }

  writeEffect(
    path: string,
    bytes: Uint8Array,
    options: FileWriteOptions = {},
  ): Effect.Effect<FileEntry, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      FileEntry,
      FileStoreError
    > {
      yield* checkRelativePath(path);
      if (!(bytes instanceof Uint8Array)) {
        return yield* new FileStoreError("io", "file contents must be bytes");
      }
      if (bytes.byteLength > this.#maxFileBytes) {
        return yield* new FileStoreError("too-large", "file is too large");
      }

      const { candidate } = yield* this.#guardParent(path);
      const existing = yield* attempt(() => lstat(candidate)).pipe(
        Effect.catchTag("FileStoreError", (failure) =>
          failure.code === "not-found" ? Effect.succeed(null) : Effect.fail(failure),
        ),
      );

      if (existing !== null) {
        if (existing.isSymbolicLink()) {
          return yield* new FileStoreError("symlink", "path is not a regular file");
        }
        if (!existing.isFile()) {
          return yield* new FileStoreError("not-a-file", "not a file");
        }
        const real = yield* attempt(() => realpath(candidate));
        if (!isInside(real, this.#realRoot)) {
          return yield* new FileStoreError("outside-root", "path is outside the miniapp");
        }
        if (
          options.expectedMtimeMs !== undefined &&
          Math.abs(existing.mtimeMs - options.expectedMtimeMs) > 1
        ) {
          return yield* new FileStoreError("conflict", "file changed since it was read");
        }
      } else if (options.expectedMtimeMs !== undefined) {
        return yield* new FileStoreError("conflict", "file changed since it was read");
      }

      yield* attempt(() => mkdir(dirname(candidate), { recursive: true }));
      if (options.atomic === false) {
        yield* attempt(() => writeFile(candidate, bytes));
      } else {
        const temporary = `${candidate}.tmp-${randomUUID()}`;
        yield* attempt(() =>
          writeFile(temporary, bytes).then(() => rename(temporary, candidate)),
        ).pipe(
          Effect.catchTag("FileStoreError", (failure) =>
            attempt(() => rm(temporary, { force: true })).pipe(
              Effect.flatMap(() => Effect.fail(failure)),
            ),
          ),
        );
      }
      const written = yield* attempt(() => lstat(candidate));
      return this.#entry(path, written);
    });
  }

  write(path: string, bytes: Uint8Array, options: FileWriteOptions = {}): Promise<FileEntry> {
    return Effect.runPromise(this.writeEffect(path, bytes, options));
  }

  renameEffect(from: string, to: string): Effect.Effect<void, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      void,
      FileStoreError
    > {
      yield* checkRelativePath(from);
      yield* checkRelativePath(to);
      const source = yield* this.#guardExisting(from, false);
      const destination = yield* this.#guardParent(to);
      if (!source.info.isFile() && !source.info.isDirectory()) {
        return yield* new FileStoreError("not-a-file", "not a file");
      }

      const current = yield* attempt(() => lstat(destination.candidate)).pipe(
        Effect.catchTag("FileStoreError", (failure) =>
          failure.code === "not-found" ? Effect.succeed(null) : Effect.fail(failure),
        ),
      );
      if (current?.isSymbolicLink() === true) {
        return yield* new FileStoreError("symlink", "path is not a regular file");
      }

      yield* attempt(() => rename(source.candidate, destination.candidate));
      return undefined;
    });
  }

  rename(from: string, to: string): Promise<void> {
    return Effect.runPromise(this.renameEffect(from, to));
  }

  removeEffect(path: string, options: RemoveOptions = {}): Effect.Effect<void, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      void,
      FileStoreError
    > {
      yield* checkRelativePath(path);
      const { candidate, info } = yield* this.#guardExisting(path, false);
      if (info.isDirectory()) {
        if (options.recursive === true) {
          yield* attempt(() => rm(candidate, { recursive: true, force: false }));
        } else {
          yield* attempt(() => rmdir(candidate));
        }
      } else if (info.isFile()) {
        yield* attempt(() => rm(candidate, { force: false }));
      } else {
        return yield* new FileStoreError("not-a-file", "not a file");
      }
      return undefined;
    });
  }

  remove(path: string, options: RemoveOptions = {}): Promise<void> {
    return Effect.runPromise(this.removeEffect(path, options));
  }

  /** Copy the current bytes to a dated sibling. Returns the backup's relative path. */
  backupEffect(path: string): Effect.Effect<string, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      string,
      FileStoreError
    > {
      yield* checkRelativePath(path);
      const { candidate, info } = yield* this.#guardExisting(path, false);
      if (!info.isFile()) {
        return yield* new FileStoreError("not-a-file", "not a file");
      }

      const stamp = this.#now().toISOString().replace(/[:.]/gu, "-");
      let backupPath = `${path}.${stamp}.bak`;
      let counter = 1;
      while (yield* this.#existsInside(backupPath)) {
        backupPath = `${path}.${stamp}-${counter}.bak`;
        counter += 1;
      }

      const destination = yield* this.#guardParent(backupPath);
      yield* attempt(() => copyFile(candidate, destination.candidate));
      return backupPath;
    });
  }

  backup(path: string): Promise<string> {
    return Effect.runPromise(this.backupEffect(path));
  }

  lock(path: string, owner = "miniapp"): FileLock {
    Effect.runSync(checkRelativePath(path));
    return this.#locks.acquire(path, owner);
  }

  releaseAll(owner: string): void {
    this.#locks.releaseAll(owner);
  }

  #existsInside(path: string): Effect.Effect<boolean, FileStoreError> {
    return this.#guardExisting(path, false).pipe(
      Effect.as(true),
      Effect.catchTag("FileStoreError", (failure) =>
        failure.code === "not-found" ? Effect.succeed(false) : Effect.fail(failure),
      ),
    );
  }

  /**
   * Resolve an existing path and prove its real location is inside the root.
   *
   * `realpath` follows every symlink, so an ancestor that points outside is
   * caught before any operation. `lstat` then refuses the final symlink itself.
   */
  #guardExisting(
    path: string,
    allowRoot: boolean,
  ): Effect.Effect<{ readonly candidate: string; readonly info: Stats }, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      { readonly candidate: string; readonly info: Stats },
      FileStoreError
    > {
      yield* checkRelativePath(path, allowRoot);
      const candidate = yield* resolveInsideEffect(this.#root, path);
      const real = yield* attempt(() => realpath(candidate)).pipe(
        Effect.catchTag("FileStoreError", (failure) =>
          failure.code === "not-found"
            ? Effect.fail(new FileStoreError("not-found", "file not found"))
            : Effect.fail(failure),
        ),
      );
      if (!isInside(real, this.#realRoot)) {
        return yield* new FileStoreError("outside-root", "path is outside the miniapp");
      }

      const info = yield* attempt(() => lstat(candidate));
      if (info.isSymbolicLink()) {
        return yield* new FileStoreError("symlink", "path is not a regular file");
      }
      if (!info.isFile() && !info.isDirectory()) {
        return yield* new FileStoreError("not-a-file", "not a file");
      }
      return { candidate, info };
    });
  }

  /**
   * Resolve a destination whose final name may not exist yet.
   *
   * The nearest existing ancestor is checked by `realpath`, so a symlinked
   * parent cannot move the write outside the root. Missing ancestors are created
   * by the caller's `mkdir`, after this check.
   */
  #guardParent(path: string): Effect.Effect<{ readonly candidate: string }, FileStoreError> {
    return Effect.gen({ self: this }, function* (this: MiniappFileStore): Effect.gen.Return<
      { readonly candidate: string },
      FileStoreError
    > {
      yield* checkRelativePath(path);
      const candidate = yield* resolveInsideEffect(this.#root, path);
      const current = yield* nearestExistingDirectory(dirname(candidate));
      const real = yield* attempt(() => realpath(current));
      if (!isInside(real, this.#realRoot)) {
        return yield* new FileStoreError("outside-root", "path is outside the miniapp");
      }
      return { candidate };
    });
  }

  #entry(path: string, info: Stats): FileEntry {
    return {
      path,
      name: basename(path),
      kind: info.isDirectory() ? "directory" : "file",
      size: info.isDirectory() ? 0 : info.size,
      mtimeMs: info.mtimeMs,
    };
  }
}
