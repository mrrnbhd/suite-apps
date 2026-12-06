export type {
  FileEntry,
  FileLock,
  FileReadOptions,
  FileWriteOptions,
} from "@suite/miniapp-runtime";
export { FileStoreError, type FileStoreErrorCode } from "./errors.js";
export { MINIAPP_FILE_MAX_BYTES } from "./limits.js";
export { LockTable } from "./lock.js";
export {
  assertRelativePath,
  checkRelativePath,
  isInside,
  isSafeRelativePath,
  normaliseRoot,
  resolveInside,
  resolveInsideEffect,
} from "./path.js";
export { joinUnderRoot, joinUnderRootEffect } from "./rules.js";
export { MiniappFileStore, type MiniappFileStoreOptions, type RemoveOptions } from "./store.js";
