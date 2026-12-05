import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { MiniappCapability } from "@suite/miniapp/capabilities";
import {
  type ConsentCopy,
  ConsentRecord,
  type ConsentStorage,
} from "@suite/superapp-runtime/policy/consent";

/**
 * The desktop's consent adapter (S4.2, S4.3).
 *
 * The rules live in `@suite/superapp-runtime/policy/consent`; this module is what is
 * genuinely the desktop's: the file beside the publisher trust store, the atomic
 * write, the quarantined copy, the `[desk]` warning prefix and the copy a person
 * reads. Both install paths and every capability call the shared record through
 * here, so the superapp has one consent surface.
 *
 * This module imports no Electron. The dialog lives in `main.ts`.
 */

export * from "@suite/superapp-runtime/policy/consent";

export const CONSENT_FILE = "consent.json";

/** What the miniapp is asking for, in the sentence the person sees and the record keeps. */
export const CAPABILITY_REASONS: Readonly<Partial<Record<MiniappCapability, string>>> = {
  documents: "create and edit its own documents in the suite document layer",
  files: "read and write files inside its own miniapp folder",
  network: "reach the origins its manifest allows",
  relay: "connect to this superapp's sync relay",
  "identity.miniapp": "use the identity derived for this miniapp",
  recents: "read the superapp's recent-files list",
  notifications: "show reminders after the app is closed",
  commands: "offer commands, search results and scope rows to the Command Surface",
};

/** A short name for a dialog title. */
export const CAPABILITY_TITLES: Readonly<Partial<Record<MiniappCapability, string>>> = {
  documents: "Allow documents?",
  files: "Allow miniapp files?",
  network: "Allow network access?",
  relay: "Allow sync relay access?",
  "identity.miniapp": "Allow this miniapp's identity?",
  recents: "Allow recent files?",
  notifications: "Allow reminders?",
  commands: "Allow Command Surface commands?",
};

/** The sentence a refused capability answers with. */
export const CAPABILITY_DENIALS: Readonly<Partial<Record<MiniappCapability, string>>> = {
  recents: "Recent documents are off; this app may not read the superapp's recent list.",
  notifications: "Reminders are off: this app is not allowed to show notifications.",
  commands: "Commands are off for this app; the Command Surface will not call it.",
  relay: "Sync relay is off for this app; it may not use the superapp's relay connection.",
};

const DESK_CONSENT_COPY: ConsentCopy = {
  reasons: CAPABILITY_REASONS,
  denials: CAPABILITY_DENIALS,
  denialFallback: (capability) =>
    `${capability} is off for this app; ask again in Settings → Apps.`,
};

/**
 * The record as one JSON file.
 *
 * A missing file is a first run, not an error; a write goes through a temporary
 * name so a crash mid-write leaves the previous answer; a malformed record is
 * moved aside rather than deleted.
 */
export function fileConsentStorage(file: string): ConsentStorage {
  return {
    read: async () =>
      readFile(file, "utf8").catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }),
    write: async (contents) => {
      await mkdir(dirname(file), { recursive: true });
      const temporary = `${file}.tmp-${process.pid}`;
      await writeFile(temporary, contents, "utf8");
      await rename(temporary, file);
    },
    quarantine: async () => {
      await rename(file, `${file}.corrupt-${Date.now()}`);
    },
  };
}

export interface DeskConsentOptions {
  readonly now?: () => number;
  readonly tokenLifetime?: number;
}

/** The one consent record this superapp opens, beside the publisher trust store. */
export function openConsentRecord(
  file: string,
  options: DeskConsentOptions = {},
): Promise<ConsentRecord> {
  return ConsentRecord.open({
    storage: fileConsentStorage(file),
    clock: { now: options.now ?? (() => Date.now()) },
    log: { warn: (message, detail) => console.warn(`[desk] ${message}`, detail) },
    copy: DESK_CONSENT_COPY,
    ...(options.tokenLifetime === undefined ? {} : { tokenLifetime: options.tokenLifetime }),
  });
}
