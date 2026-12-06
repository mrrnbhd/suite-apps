import { Effect, Option, Schema } from "effect";

/**
 * Is this string safe to use as a path *inside* an archive?
 *
 * A bundle or a backup is a ZIP a stranger may have produced. Extracting one
 * without checking names is zip slip: an entry called `../../.ssh/authorized_keys`
 * is written wherever the archive says. The check is a pure predicate so it can
 * run before anything is extracted, and it is shared because every reader of a
 * suite archive needs exactly this answer.
 *
 * The rules err towards refusing:
 *
 * - absolute paths, drive letters and backslashes are out, because they mean
 *   something different on each platform;
 * - `.`, `..` and empty segments are out, and a percent-encoded one is decoded
 *   before the check so `%2e%2e` cannot slip through;
 * - trailing dots and spaces are out, because Windows silently strips them and
 *   two entries could then collide;
 * - Windows device names are out, because extracting `CON` is not a file.
 *
 * `decodeURIComponent` is the one throwing call, and it is wrapped once, in
 * `decodeSegment`. The check stays a predicate because its callers ask a yes/no
 * question; a failure to decode is simply one more "no".
 */

const MAX_PATH_LENGTH = 1024;
// biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are the thing this rejects; a NUL in a path is never legitimate.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u;
const DRIVE_LETTER = /^[A-Za-z]:/u;
/** Windows refuses these with or without an extension, case-insensitively. */
const RESERVED_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu;

export type ArchivePathProblem =
  | "empty"
  | "too-long"
  | "absolute"
  | "drive-letter"
  | "backslash"
  | "traversal"
  | "control-character"
  | "trailing-dot-or-space"
  | "reserved-name"
  | "malformed-escape";

/** The problem vocabulary as a schema, so a refusal can leave the package typed. */
export const archivePathProblemSchema = Schema.Literals([
  "empty",
  "too-long",
  "absolute",
  "drive-letter",
  "backslash",
  "traversal",
  "control-character",
  "trailing-dot-or-space",
  "reserved-name",
  "malformed-escape",
]);

/** The one throwing step: a percent escape that is not an escape. */
function decodeSegment(segment: string): Option.Option<string> {
  return Effect.runSync(Effect.try(() => decodeURIComponent(segment)).pipe(Effect.option));
}

/**
 * The reason before any segment is decoded, or null when the segments decide it.
 *
 * Split out so the cheap, whole-string rules run once rather than inside the loop.
 */
function wholePathProblem(entry: string): ArchivePathProblem | null {
  if (entry.length === 0 || entry.trim().length === 0) return "empty";
  if (entry.length > MAX_PATH_LENGTH) return "too-long";
  if (entry.startsWith("/")) return "absolute";
  if (DRIVE_LETTER.test(entry)) return "drive-letter";
  if (entry.includes("\\")) return "backslash";
  if (CONTROL_CHARACTER.test(entry)) return "control-character";
  return null;
}

/**
 * The first reason `entry` is unsafe, or null when it is safe.
 *
 * Returning the reason rather than a boolean lets a reader say which entry it
 * refused and why, instead of "the bundle is invalid".
 */
export function archivePathProblem(entry: string): ArchivePathProblem | null {
  const whole = wholePathProblem(entry);
  if (whole !== null) return whole;

  for (const rawSegment of entry.split("/")) {
    if (rawSegment === "") return "traversal";
    const decoded = Option.getOrNull(decodeSegment(rawSegment));
    if (decoded === null) return "malformed-escape";
    if (decoded === "." || decoded === "..") return "traversal";
    // A decoded escape can smuggle a separator or a control character back in.
    if (decoded.includes("/") || decoded.includes("\\")) return "traversal";
    if (CONTROL_CHARACTER.test(decoded)) return "control-character";
    if (decoded.endsWith(".") || decoded.endsWith(" ")) return "trailing-dot-or-space";
    if (RESERVED_NAMES.test(decoded)) return "reserved-name";
  }

  return null;
}

/**
 * The same check on the Effect error track, for a caller already inside one.
 *
 * The answer is still a value (`ArchivePathProblem | null`); this exists so a
 * reader can `yield*` the check instead of wrapping the predicate by hand.
 */
export function archivePathProblemEffect(entry: string): Effect.Effect<ArchivePathProblem | null> {
  return Effect.sync((): ArchivePathProblem | null => archivePathProblem(entry));
}

/** True when the entry may be extracted as named. */
export function isSafeArchivePath(entry: string): boolean {
  return archivePathProblem(entry) === null;
}
