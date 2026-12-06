import type { FileLock } from "@suite/miniapp-runtime";
import { Effect } from "effect";
import { FileStoreError } from "./errors.js";

/**
 * One writer per path, in this superapp process.
 *
 * The shell is single-instance, so an in-memory table is the whole lock. A lock
 * is released explicitly or when the owning view is destroyed. A stale lock
 * cannot outlive the process; a document lock is not a cross-process file lock.
 *
 * `acquireEffect` is the rule; `acquire` is the throwing form both superapps
 * call. `FileLock.release` returns a promise because that is the frozen
 * `@suite/miniapp-runtime` contract the hosts implement against, and a lock
 * release has nothing to report — the promise resolves immediately.
 */
export class LockTable {
  readonly #held = new Map<string, string>();

  /**
   * Take the path's lock, or fail with `FileStoreError("locked")`.
   *
   * Deferred with `suspend`, so building the effect takes no lock: a caller that
   * never runs it has not reserved the path, and running it twice fails the second
   * time instead of handing out two tokens for one file.
   */
  acquireEffect(path: string, owner = "miniapp"): Effect.Effect<FileLock, FileStoreError> {
    return Effect.suspend(() => {
      if (this.#held.has(path)) {
        return Effect.fail(new FileStoreError("locked", "file is locked"));
      }
      this.#held.set(path, owner);
      return Effect.succeed(this.#token(path, owner));
    });
  }

  /** The throwing form of `acquireEffect`, for the two superapps. */
  acquire(path: string, owner = "miniapp"): FileLock {
    return Effect.runSync(this.acquireEffect(path, owner));
  }

  releaseAll(owner: string): void {
    for (const [path, holder] of this.#held) {
      if (holder === owner) this.#held.delete(path);
    }
  }

  isLocked(path: string): boolean {
    return this.#held.has(path);
  }

  get size(): number {
    return this.#held.size;
  }

  #token(path: string, owner: string): FileLock {
    let released = false;
    return {
      path,
      release: () => {
        if (released) return Promise.resolve();
        released = true;
        if (this.#held.get(path) === owner) this.#held.delete(path);
        return Promise.resolve();
      },
    };
  }
}
