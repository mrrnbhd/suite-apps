import type {
  FileEntry,
  FileFilter,
  FileHandle,
  FileLock,
  FilesService,
  ImportedFolder,
} from "@suite/miniapp-runtime";

export interface TestFilesService extends FilesService {
  readonly map: Map<string, Uint8Array>;
  readonly openQueue: Array<Uint8Array | null>;
  readonly saved: Array<{ name: string; bytes: Uint8Array; closed: boolean }>;
}

function entryOf(path: string, bytes: Uint8Array, mtimeMs: number): FileEntry {
  return {
    path,
    name: path.split("/").at(-1) ?? path,
    kind: "file",
    size: bytes.byteLength,
    mtimeMs,
  };
}

function handleOf(name: string, bytes: Uint8Array): FileHandle {
  let written = new Uint8Array(bytes);
  let closed = false;
  return {
    async read() {
      return new Uint8Array(written);
    },
    async write(next) {
      if (closed) throw new Error("the handle is closed");
      written = new Uint8Array(next);
    },
    async close() {
      closed = true;
    },
    get info() {
      return { name, size: written.byteLength, mtimeMs: 1_000 };
    },
  };
}

/** A complete in-memory `FilesService`, for a test that should not cast a partial double. */
export function testFilesService(): TestFilesService {
  const map = new Map<string, Uint8Array>();
  const openQueue: Array<Uint8Array | null> = [];
  const saved: Array<{ name: string; bytes: Uint8Array; closed: boolean }> = [];
  let tick = 1_000;

  const files: TestFilesService = {
    map,
    openQueue,
    saved,

    async list(path = "") {
      const prefix = path.length === 0 ? "" : `${path}/`;
      return [...map.entries()]
        .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/"))
        .map(([key, bytes]) => entryOf(key, bytes, tick));
    },

    async stat(path) {
      const bytes = map.get(path);
      return bytes === undefined ? null : entryOf(path, bytes, tick);
    },

    async mkdir() {},

    async read(path, options) {
      const bytes = map.get(path);
      if (bytes === undefined) throw new Error(`not-found: ${path}`);
      if (options?.maxBytes !== undefined && bytes.byteLength > options.maxBytes) {
        throw new Error("too-large");
      }
      return new Uint8Array(bytes);
    },

    async write(path, bytes) {
      map.set(path, new Uint8Array(bytes));
      tick += 1;
      return entryOf(path, bytes, tick);
    },

    async rename(from, to) {
      const bytes = map.get(from);
      if (bytes === undefined) throw new Error(`not-found: ${from}`);
      map.delete(from);
      map.set(to, bytes);
      tick += 1;
    },

    async remove(path) {
      map.delete(path);
      tick += 1;
    },

    async backup(path) {
      return path;
    },

    async lock(path): Promise<FileLock> {
      return { path, release: async () => undefined };
    },

    async pickOpen(_filters?: readonly FileFilter[]) {
      const next = openQueue.shift();
      if (next === undefined || next === null) return null;
      return handleOf("picked", next);
    },

    async pickSave(suggestedName) {
      const target = { name: suggestedName, bytes: new Uint8Array(), closed: false };
      saved.push(target);
      const handle = handleOf(suggestedName, target.bytes);
      return {
        ...handle,
        async write(bytes) {
          target.bytes = new Uint8Array(bytes);
          await handle.write(bytes);
        },
        async close() {
          target.closed = true;
          await handle.close();
        },
        get info() {
          return { name: suggestedName, size: target.bytes.byteLength, mtimeMs: 1_000 };
        },
      };
    },

    async importFile(handle, name): Promise<FileEntry> {
      const bytes = await handle.read();
      const target = name ?? handle.info.name;
      map.set(target, new Uint8Array(bytes));
      tick += 1;
      return entryOf(target, bytes, tick);
    },
  };

  return files;
}

export function importedFolders(): ImportedFolder | null {
  return null;
}
