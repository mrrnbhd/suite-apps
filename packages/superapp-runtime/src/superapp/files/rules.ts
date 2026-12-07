import { Effect } from "effect";
import { FileStoreError } from "./errors.js";

/**
 * The path rule every superapp enforces before it touches a filesystem.
 *
 * Deliberately free of `node:path` so a superapp that is not Node — the Android
 * WebView, a test double — can import this file and refuse the same paths a
 * desktop does. A path is relative, slash-separated, and names segments a
 * filesystem resolves without a symlink, a device or a climb:
 *
 * - no absolute prefix (`/`, `\`, a drive letter);
 * - no `.` or `..` segment, so lexical resolution cannot leave the root;
 * - no backslash, because on Windows it is a separator and here it is not;
 * - no control character, which some platforms truncate at.
 *
 * `""` names the root itself and is accepted only where an operation means it.
 *
 * The checks are Effects with `FileStoreError` on the error track. The
 * boolean and throwing forms below them are the shape both superapps call: a
 * guard that returned a `Result` a caller ignored would skip a path check, so
 * `assertRelativePath` keeps failing loudly at the interop edge.
 */
const MAX_PATH_LENGTH = 1024;
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this rejects.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u;

/** Whether `value` is a relative path a superapp may join under its root. */
export function isSafeRelativePath(value: string, allowRoot = false): boolean {
  if (value.length === 0) return allowRoot;
  if (value.length > MAX_PATH_LENGTH) return false;
  if (value.startsWith("/") || value.startsWith("\\")) return false;
  if (CONTROL_CHARACTER.test(value)) return false;
  return value
    .split("/")
    .every(
      (segment) => segment !== "" && segment !== "." && segment !== ".." && !segment.includes("\\"),
    );
}

/** The path rule as an Effect: `FileStoreError("invalid-path")` when it fails. */
export function checkRelativePath(
  value: string,
  allowRoot = false,
): Effect.Effect<void, FileStoreError> {
  return isSafeRelativePath(value, allowRoot)
    ? Effect.void
    : Effect.fail(new FileStoreError("invalid-path", "invalid path"));
}

/**
 * Refuse a path that is not relative, as a throw at the interop edge.
 *
 * Both superapps call this as a guard before a write; the failure is a
 * `FileStoreError`, which is also the tagged error the Effect form returns.
 */
export function assertRelativePath(value: string, allowRoot = false): void {
  Effect.runSync(checkRelativePath(value, allowRoot));
}

/**
 * Join a validated relative path under a superapp-owned prefix.
 *
 * The slash form is the one every superapp can use: a Node root uses the platform
 * separator itself, while Capacitor's Filesystem paths are always `/`. The join
 * never resolves `..` because `assertRelativePath` already refused one; it is
 * concatenation, not a path resolver.
 */
export function joinUnderRootEffect(
  root: string,
  value: string,
  allowRoot = false,
): Effect.Effect<string, FileStoreError> {
  return checkRelativePath(value, allowRoot).pipe(
    Effect.map(() => {
      if (value.length === 0) return root;
      const trimmed = root.endsWith("/") ? root.slice(0, -1) : root;
      return `${trimmed}/${value}`;
    }),
  );
}

/** The throwing form of `joinUnderRootEffect`, for the two superapps. */
export function joinUnderRoot(root: string, value: string, allowRoot = false): string {
  return Effect.runSync(joinUnderRootEffect(root, value, allowRoot));
}
