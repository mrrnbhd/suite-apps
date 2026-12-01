import type { CataloguePackRow, PackRow } from "@suite/ui/chrome";
import type { ShellState } from "../../../shared.js";
import { highestCatalogueEntries, highestTrustedUpdate } from "../../catalogueReducer.js";
import { colorFor } from "../state.js";

/**
 * Map the host's snapshot into the shared chrome's view types.
 *
 * The surfaces take rows, not a store: the host resolves which catalogue version is the
 * highest, which update a pack may take and which capability words a denial uses. Keeping
 * the mapping here means the shared package learns nothing about Desk's state shape.
 */

const CONSENT_LABELS: Readonly<Record<string, string>> = {
  recents: "recent files",
  notifications: "reminders",
};

export function consentLabel(capability: string): string {
  return CONSENT_LABELS[capability] ?? capability;
}

/** One installed pack, with the update, older versions and denials the library draws. */
export function toPackRows(state: ShellState): readonly PackRow[] {
  return state.packs.map((pack) => {
    const update =
      pack.source === "development" ? undefined : highestTrustedUpdate(state.catalogue, pack);
    const olderVersions = state.installedVersions
      .filter((version) => version.id === pack.id && !version.current)
      .map((version) => version.version);
    const denials = (Array.isArray(pack.consent) ? pack.consent : [])
      .filter((consent) => consent.answer === "denied")
      .map((consent) => ({
        capability: consent.capability,
        label: consentLabel(consent.capability),
      }));

    return {
      id: pack.id,
      name: pack.name,
      version: pack.version,
      description: pack.description,
      capabilities: pack.capabilities,
      color: colorFor(pack.id),
      source: pack.source,
      publisher: pack.publisher,
      update: update === undefined ? null : { id: update.id, version: update.version },
      olderVersions,
      denials,
    };
  });
}

/** Catalogue rows for ids that are not installed, one row per app id. */
export function toCatalogueRows(state: ShellState): readonly CataloguePackRow[] {
  const installedIds = new Set(state.packs.map((pack) => pack.id));
  return highestCatalogueEntries(state.catalogue, installedIds).map((entry) => ({
    id: entry.id,
    name: entry.name,
    version: entry.version,
    description: entry.description,
    color: colorFor(entry.id),
    trusted: entry.trusted,
    refusal: entry.refusal,
    publisher: entry.publisher,
    capabilities: entry.capabilities,
    platform: { state: entry.platform.state, reason: entry.platform.reason },
    sizeBytes: entry.sizeBytes,
  }));
}
