import { join, resolve, sep } from "node:path";
import { Effect } from "effect";
import { FileStoreError } from "./errors.js";
import { checkRelativePath } from "./rules.js";

export { assertRelativePath, checkRelativePath, isSafeRelativePath } from "./rules.js";

/**
 * The Node form of the path rule, where `node:path` is available.
 *
 * `resolveInside` and `isInside` are the lexical half of the store's boundary
 * check: they refuse a path that climbs out of the root *before* `realpath`
 * asks the filesystem. They are Effects with `FileStoreError` on the error
 * track; the throwing form stays for the same reason as `assertRelativePath`,
 * because a guard whose failure a caller ignores is not a guard.
 */

/** Lexically resolve a relative path under a root. Never follows a symlink. */
export function resolveInsideEffect(
  root: string,
  relative: string,
): Effect.Effect<string, FileStoreError> {
  return checkRelativePath(relative, true).pipe(
    Effect.flatMap(() => {
      const candidate = relative.length === 0 ? root : join(root, ...relative.split("/"));
      const boundary = root.endsWith(sep) ? root : `${root}${sep}`;
      return candidate === root || candidate.startsWith(boundary)
        ? Effect.succeed(candidate)
        : Effect.fail(new FileStoreError("outside-root", "path is outside the miniapp"));
    }),
  );
}

/** The throwing form of `resolveInsideEffect`, for the store and its callers. */
export function resolveInside(root: string, relative: string): string {
  return Effect.runSync(resolveInsideEffect(root, relative));
}

export function isInside(realPath: string, realRoot: string): boolean {
  const boundary = realRoot.endsWith(sep) ? realRoot : `${realRoot}${sep}`;
  return realPath === realRoot || realPath.startsWith(boundary);
}

/** The absolute root, normalised, for the caller's own use (never sent to a miniapp). */
export function normaliseRoot(root: string): string {
  return resolve(root);
}
