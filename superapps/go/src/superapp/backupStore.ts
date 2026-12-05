import { Directory, Filesystem } from "@capacitor/filesystem";
import { bytesToBase64 } from "../contract/index.js";
import type { GoBackupDocument, GoBackupFile, GoBackupStore } from "./backup.js";
import { createDocumentBackup } from "./documents.js";
import type { IdentityStorage } from "./miniappIdentity.js";

/**
 * The phone's implementation of the backup store.
 *
 * `localStorage` holds the shell's small state, IndexedDB holds documents,
 * Capacitor's private `Directory.Data` holds miniapp files and the device key, and
 * the person's Documents directory is where a pre-restore bundle is saved. None
 * of these is a domain: every value is copied as bytes or as the string the
 * store already holds.
 */

const LOCAL_PREFIX = "suite-go:";
const FILES_ROOT = "miniapp-files";
const IDENTITY_PATH = "identity/device.json";

function decode(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function isNotFound(error: unknown): boolean {
  const candidate = error as { code?: unknown; message?: unknown } | undefined;
  if (typeof candidate?.code === "string" && /NOT_FOUND|ENOENT/i.test(candidate.code)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /not exist|not found|no such|ENOENT/i.test(message);
}

async function listFiles(
  path: string,
  collected: GoBackupFile[] = [],
): Promise<readonly GoBackupFile[]> {
  let listing: Awaited<ReturnType<typeof Filesystem.readdir>>;
  try {
    listing = await Filesystem.readdir({ path, directory: Directory.Data });
  } catch (error) {
    if (isNotFound(error)) return collected;
    throw error;
  }
  for (const entry of listing.files) {
    const child = `${path}/${entry.name}`;
    if (String(entry.type) === "directory") await listFiles(child, collected);
    else {
      const file = await Filesystem.readFile({ path: child, directory: Directory.Data });
      if (typeof file.data === "string") {
        collected.push({ path: child, bytes: decode(file.data) });
      }
    }
  }
  return collected;
}

function storage(): Storage {
  return localStorage;
}

export interface GoBackupStoreOptions {
  readonly identity: IdentityStorage;
}

/** The production store. A test supplies its own `GoBackupStore` instead. */
export function createGoBackupStore(options: GoBackupStoreOptions): GoBackupStore {
  const documents = createDocumentBackup();
  return {
    async keys() {
      const found: [string, string][] = [];
      const store = storage();
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (key === null || !key.startsWith(LOCAL_PREFIX)) continue;
        const value = store.getItem(key);
        if (value !== null) found.push([key, value]);
      }
      return found;
    },

    async replaceKeys(entries) {
      const store = storage();
      const existing: string[] = [];
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (key?.startsWith(LOCAL_PREFIX)) existing.push(key);
      }
      for (const key of existing) store.removeItem(key);
      for (const [key, value] of entries) {
        if (key.startsWith(LOCAL_PREFIX)) store.setItem(key, value);
      }
    },

    async files() {
      return listFiles(FILES_ROOT);
    },

    async replaceFiles(files) {
      await Filesystem.rmdir({
        path: FILES_ROOT,
        directory: Directory.Data,
        recursive: true,
      }).catch((error: unknown) => {
        if (!isNotFound(error)) throw error;
      });
      for (const file of files) {
        const slash = file.path.lastIndexOf("/");
        if (slash > 0) {
          await Filesystem.mkdir({
            path: file.path.slice(0, slash),
            directory: Directory.Data,
            recursive: true,
          });
        }
        await Filesystem.writeFile({
          path: file.path,
          data: bytesToBase64(file.bytes),
          directory: Directory.Data,
          recursive: true,
        });
      }
    },

    async documents() {
      return (await documents.list()).map(
        (record): GoBackupDocument => ({
          id: record.id,
          moduleId: record.moduleId,
          name: record.name,
          title: record.title,
          bytes: record.bytes,
          savedAt: record.savedAt,
        }),
      );
    },

    async replaceDocuments(records) {
      await documents.replace(records);
    },

    async readIdentity() {
      return options.identity.read(IDENTITY_PATH);
    },

    async writeIdentity(text) {
      await options.identity.write(IDENTITY_PATH, text);
    },

    async removeIdentity() {
      await Filesystem.deleteFile({ path: IDENTITY_PATH, directory: Directory.Data }).catch(
        (error: unknown) => {
          if (!isNotFound(error)) throw error;
        },
      );
    },

    async savePreRestore(name, bytes, key) {
      await Filesystem.writeFile({
        path: name,
        data: bytesToBase64(bytes),
        directory: Directory.Documents,
        recursive: true,
      });
      await Filesystem.writeFile({
        path: `${name}.key`,
        data: bytesToBase64(new TextEncoder().encode(`${key}\n`)),
        directory: Directory.Documents,
        recursive: true,
      });
      return name;
    },
  };
}
