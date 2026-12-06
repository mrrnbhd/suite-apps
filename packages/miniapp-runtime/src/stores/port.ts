/**
 * The bytes a sync store keeps, behind one small port.
 *
 * The Electron superapps write these files with `node:fs`; a miniapp writes them through its own
 * `files` root, which the superapp writes atomically. The store formats — group, cursor, pending
 * join, relay pin, contacts — stay in one place either way. A path here is relative to the
 * root the caller supplies and never leaves it.
 *
 * The port stays `Promise`-shaped on purpose: it is the seam a host implements against
 * `@suite/miniapp-runtime`'s frozen `FilesService`, and the miniapps already supply it. The
 * stores wrap each call in `Effect.tryPromise` exactly once, so the promise stops here.
 */
export interface SyncStoreFiles {
  /** The file's bytes, or null when it does not exist. A damaged file is the caller's to judge. */
  read(path: string): Promise<Uint8Array | null>;
  /** Replace the file. The implementation owns atomicity and parent directories. */
  write(path: string, bytes: Uint8Array): Promise<void>;
  /** Remove the file if it exists. */
  remove(path: string): Promise<void>;
}

/** Text as UTF-8 bytes, for the one-line files that hold no schema (the ownership marker). */
export function encodeStoreText(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Bytes as UTF-8 text. */
export function decodeStoreText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

/** The relative paths every desktop app already uses, rooted at its own data directory. */
export const SYNC_STORE_ROOT = "sync";
