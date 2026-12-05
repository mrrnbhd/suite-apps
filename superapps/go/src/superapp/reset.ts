import { Directory, Filesystem } from "@capacitor/filesystem";
import { createDocumentBackup } from "./documents.js";
import { createNotifications } from "./notifications.js";

/**
 * Suite Go's Reset Suite adapter.
 *
 * The phone keeps no data root to rename, so reset clears each store the shell
 * owns: the `suite-go:` key-value entries (tabs, theme, density, recents,
 * Screens and consent), the IndexedDB documents, the miniapp file store, installed
 * miniapp directories and the device key, and it cancels the OS-scheduled
 * reminders a miniapp asked for. Every value is superapp storage, never a document:
 * the adapter copies nothing out and reads no payload.
 *
 * The first-run flag is one of those `suite-go:` keys (`./onboarding.ts`), so a
 * reset removes it with the rest and the next launch shows the wizard again.
 * `isGoFirstRun` still names the older empty-shell test: a profile with no
 * `suite-go:` key, no document and no installed miniapp.
 */

const LOCAL_PREFIX = "suite-go:";
const MINIAPP_FILES_ROOT = "miniapp-files";
const MINIAPPS_ROOT = "miniapps";
const IDENTITY_PATH = "identity/device.json";

export interface ResetSuiteStores {
  /** Every localStorage key on the page, so the adapter can filter its own. */
  readonly keys: readonly string[];
  readonly removeKey: (key: string) => void;
  /** Cancel OS-scheduled alarms before the records that name them are cleared. */
  readonly cancelReminders: () => Promise<void>;
  readonly clearDocuments: () => Promise<void>;
  readonly removeMiniappFiles: () => Promise<void>;
  readonly removeIdentity: () => Promise<void>;
  readonly removeMiniapps: () => Promise<void>;
}

export interface ResetSuiteOutcome {
  readonly removedKeys: number;
}

/** A shell with no `suite-go:` key left is empty; the wizard gate is `readFirstRun`. */
export function isGoFirstRun(keys: readonly string[]): boolean {
  return !keys.some((key) => key.startsWith(LOCAL_PREFIX));
}

/**
 * Clear every store in order and report how many keys went.
 *
 * A later step failing still leaves the earlier stores cleared, which is why the
 * caller reports the sentence and leaves Settings usable. Nothing here deletes a
 * document the person owns outside the app sandbox; miniapp files and documents are
 * the superapp's own copies.
 */
export async function resetGoSuite(stores: ResetSuiteStores): Promise<ResetSuiteOutcome> {
  // The OS owns scheduled alarms, so cancel them before the records that name
  // them disappear. A miniapp asks for its reminders again on the next launch.
  await stores.cancelReminders();
  const suiteKeys = stores.keys.filter((key) => key.startsWith(LOCAL_PREFIX));
  for (const key of suiteKeys) stores.removeKey(key);
  await stores.clearDocuments();
  await stores.removeMiniappFiles();
  await stores.removeIdentity();
  await stores.removeMiniapps();
  return { removedKeys: suiteKeys.length };
}

function isNotFound(error: unknown): boolean {
  const candidate = error as { code?: unknown; message?: unknown } | undefined;
  if (typeof candidate?.code === "string" && /NOT_FOUND|ENOENT/i.test(candidate.code)) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /not exist|not found|no such|ENOENT/i.test(message);
}

async function removeDirectory(path: string): Promise<void> {
  await Filesystem.rmdir({ path, directory: Directory.Data, recursive: true }).catch(
    (error: unknown) => {
      if (!isNotFound(error)) throw error;
    },
  );
}

/** The production adapter over Capacitor Filesystem, IndexedDB and localStorage. */
export function createGoResetSuite(
  options: { readonly cancelReminders?: () => Promise<void> } = {},
): { run(): Promise<ResetSuiteOutcome> } {
  const documents = createDocumentBackup();
  const cancelReminders = options.cancelReminders ?? (() => createNotifications().cancelAll());
  return {
    async run() {
      const keys: string[] = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key !== null) keys.push(key);
      }
      return resetGoSuite({
        keys,
        removeKey: (key) => localStorage.removeItem(key),
        cancelReminders,
        clearDocuments: () => documents.replace([]),
        removeMiniappFiles: () => removeDirectory(MINIAPP_FILES_ROOT),
        removeIdentity: () =>
          Filesystem.deleteFile({ path: IDENTITY_PATH, directory: Directory.Data }).catch(
            (error: unknown) => {
              if (!isNotFound(error)) throw error;
            },
          ),
        removeMiniapps: () => removeDirectory(MINIAPPS_ROOT),
      });
    },
  };
}
