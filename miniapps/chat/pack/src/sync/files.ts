import type { FilesService } from "@suite/miniapp-runtime";
import type { SyncStoreFiles } from "@suite/miniapp-runtime/relay";

/**
 * The shared sync stores, over the miniapp's own scoped files.
 *
 * A store path is relative to the miniapp root. The superapp owns atomic writes,
 * parent directories and the capability gate; this adapter only turns a missing
 * file into `null`, which is the shape the stores read.
 */
export function createFilesSyncPort(files: FilesService): SyncStoreFiles {
  return {
    read: (path) => files.stat(path).then((entry) => (entry === null ? null : files.read(path))),
    write: (path, bytes) => files.write(path, bytes).then(() => undefined),
    remove: (path) =>
      files.stat(path).then((entry) => (entry === null ? undefined : files.remove(path))),
  };
}
