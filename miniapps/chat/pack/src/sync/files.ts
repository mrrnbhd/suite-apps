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
    async read(path) {
      const entry = await files.stat(path);
      if (entry === null) return null;
      return files.read(path);
    },

    async write(path, bytes) {
      await files.write(path, bytes);
    },

    async remove(path) {
      const entry = await files.stat(path);
      if (entry !== null) await files.remove(path);
    },
  };
}
