import {
  type ConsentCopy,
  ConsentRecord,
  type ConsentStorage,
} from "@suite/superapp-runtime/policy/consent";
import type { KeyValueStore, MiniappCapability } from "../contract/index.js";

/**
 * Go's consent adapter (S4.2, S4.3).
 *
 * The rules live in `@suite/superapp-runtime/policy/consent`, the same module the desktop
 * runs; this file is what is genuinely Go's: the shell's key-value store, the
 * `[go]` warning prefix and the copy the shell shows. A WebView has no Node
 * filesystem, so the store is injected rather than opened here.
 */

export * from "@suite/superapp-runtime/policy/consent";

export const CONSENT_KEY = "consent";

/** What the miniapp is asking for, in the sentence the person sees and the record keeps. */
export const CAPABILITY_REASONS: Readonly<Partial<Record<MiniappCapability, string>>> = {
  documents: "create and edit its own documents in the suite document layer",
  files: "read and write files inside its own miniapp folder",
  network: "reach the origins its manifest allows",
  "identity.miniapp": "use the identity derived for this miniapp",
  recents: "read the superapp's recent-files list",
  notifications: "show reminders after the app is closed",
};

/** A short name for a dialog title. */
export const CAPABILITY_TITLES: Readonly<Partial<Record<MiniappCapability, string>>> = {
  documents: "Allow documents?",
  files: "Allow miniapp files?",
  network: "Allow network access?",
  "identity.miniapp": "Allow this miniapp's identity?",
  recents: "Allow recent files?",
  notifications: "Allow reminders?",
};

/** The sentence a refused capability answers with. */
export const CAPABILITY_DENIALS: Readonly<Partial<Record<MiniappCapability, string>>> = {
  recents: "Recent documents are off; this app may not read the superapp's recent list.",
  notifications: "Reminders are off: this app is not allowed to show notifications.",
  "identity.miniapp": "This app's identity is off; it cannot use the key derived for it.",
};

const GO_CONSENT_COPY: ConsentCopy = {
  reasons: CAPABILITY_REASONS,
  denials: CAPABILITY_DENIALS,
  denialFallback: (capability) =>
    `${capability} is off for this app; ask again in Settings → Apps.`,
};

/**
 * The record in the shell's key-value store.
 *
 * A missing key is a first run. An empty value is the same as a missing one: a
 * key-value store has no separate empty record, and the policy is handed `null`
 * so it starts clean rather than quarantining nothing.
 */
export function keyValueConsentStorage(store: KeyValueStore, key = CONSENT_KEY): ConsentStorage {
  return {
    read: async () => {
      const text = await store.get(key);
      return text === null || text.length === 0 ? null : text;
    },
    write: (contents) => store.set(key, contents),
    quarantine: async () => {
      await store.set(`${key}.corrupt-${Date.now()}`, (await store.get(key)) ?? "");
      await store.delete(key);
    },
  };
}

export interface GoConsentOptions {
  readonly key?: string;
  readonly now?: () => number;
  readonly tokenLifetime?: number;
}

/** The one consent record this superapp opens, in the shell's store. */
export function openConsentRecord(
  store: KeyValueStore,
  options: GoConsentOptions = {},
): Promise<ConsentRecord> {
  return ConsentRecord.open({
    storage: keyValueConsentStorage(store, options.key ?? CONSENT_KEY),
    clock: { now: options.now ?? (() => Date.now()) },
    log: { warn: (message, detail) => console.warn(`[go] ${message}`, detail) },
    copy: GO_CONSENT_COPY,
    ...(options.tokenLifetime === undefined ? {} : { tokenLifetime: options.tokenLifetime }),
  });
}
