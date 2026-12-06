import { readFile, stat } from "node:fs/promises";
import { Effect } from "effect";
import { FileMechanicsError } from "./errors.js";

/**
 * Read a file, refusing before it allocates.
 *
 * An envelope reader is the app's largest single allocation and its most
 * attacker-reachable one: a bundle or a download can name any size. Checking
 * `stat` first means a hostile file costs one syscall rather than the memory it
 * claims to need.
 *
 * `readFileEffect` is the whole operation; `readFileWithLimit` is the promise
 * edge the Node callers already await. No superapp imports this module, so the
 * pair exists to keep the data layer Effect-shaped without inventing a second
 * call style.
 */
export function readFileEffect(
  path: string,
  maxBytes: number,
): Effect.Effect<Uint8Array, FileMechanicsError> {
  return Effect.gen(function* (): Effect.gen.Return<Uint8Array, FileMechanicsError> {
    const info = yield* Effect.tryPromise({
      try: () => stat(path),
      catch: (cause) => new FileMechanicsError("not-a-file", path, cause),
    });
    if (!info.isFile()) {
      return yield* new FileMechanicsError("not-a-file", path);
    }
    if (info.size > maxBytes) {
      return yield* new FileMechanicsError("too-large", path);
    }
    return yield* Effect.tryPromise({
      try: () => readFile(path).then((bytes) => new Uint8Array(bytes)),
      catch: (cause) => new FileMechanicsError("read-failed", path, cause),
    });
  });
}

/** The text form, for an envelope that is JSON. */
export function readTextEffect(
  path: string,
  maxBytes: number,
): Effect.Effect<string, FileMechanicsError> {
  return readFileEffect(path, maxBytes).pipe(Effect.map(decodeText));
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/**
 * Read a file, refusing before it allocates. Promise edge over `readFileEffect`.
 */
export function readFileWithLimit(path: string, maxBytes: number): Promise<Uint8Array> {
  return Effect.runPromise(readFileEffect(path, maxBytes));
}

/** The text form, for an envelope that is JSON. Promise edge. */
export function readTextWithLimit(path: string, maxBytes: number): Promise<string> {
  return Effect.runPromise(readTextEffect(path, maxBytes));
}
