import type { CatalogueMiniappRow, MiniappRow } from "@suite/ui/chrome";
import type { ShellState } from "../../../shared.js";
import { highestCatalogueEntries, highestTrustedUpdate } from "../../catalogueReducer.js";

/**
 * Map the superapp's snapshot into the shared chrome's view types.
 *
 * The surfaces take rows, not a store: the superapp resolves which catalogue version is the
 * highest, which update a miniapp may take and which capability words a denial uses. Keeping
 * the mapping here means the shared package learns nothing about Desk's state shape.
 */

const CONSENT_LABELS: Readonly<Record<string, string>> = {
  recents: "recent files",
  notifications: "reminders",
};

export function consentLabel(capability: string): string {
  return CONSENT_LABELS[capability] ?? capability;
}

/**
 * The sentence a refused catalogue entry's disabled action carries.
 *
 * This is superapp copy, not shared chrome: a refusal can name a newer Desk build, the trust
 * store or a platform this superapp does not serve. The shared library takes the function, so
 * Go's own refusal vocabulary replaces these words without forking the component.
 */
export function refusalActionLabel(entry: Pick<CatalogueMiniappRow, "refusal">): string {
  const refusal = entry.refusal ?? "";

  // The refusal sentence wins over platform state: an entry can be both untrusted and
  // incompatible, and "publisher not trusted" is the reason that blocks it first.
  if (/not available on this superapp/i.test(refusal)) {
    return "Not available on this superapp";
  }
  if (/needs (?:superapp|miniapp contract)/i.test(refusal) || /newer Suite Desk/i.test(refusal)) {
    return "Needs a newer Suite Desk";
  }
  if (
    /publisher/i.test(refusal) ||
    /trust store/i.test(refusal) ||
    /not signed by/i.test(refusal)
  ) {
    return "Publisher not trusted";
  }
  return "Cannot install";
}

/** One installed miniapp, with the update, older versions and denials the library draws. */
export function toMiniappRows(state: ShellState): readonly MiniappRow[] {
  return state.miniapps.map((miniapp) => {
    const update =
      miniapp.source === "development" ? undefined : highestTrustedUpdate(state.catalogue, miniapp);
    const olderVersions = state.installedVersions
      .filter((version) => version.id === miniapp.id && !version.current)
      .map((version) => version.version);
    const denials = (Array.isArray(miniapp.consent) ? miniapp.consent : [])
      .filter((consent) => consent.answer === "denied")
      .map((consent) => ({
        capability: consent.capability,
        label: consentLabel(consent.capability),
      }));

    return {
      id: miniapp.id,
      name: miniapp.name,
      version: miniapp.version,
      description: miniapp.description,
      capabilities: miniapp.capabilities,
      source: miniapp.source,
      publisher: miniapp.publisher,
      update: update === undefined ? null : { id: update.id, version: update.version },
      olderVersions,
      denials,
    };
  });
}

/** Catalogue rows for ids that are not installed, one row per app id. */
export function toCatalogueRows(state: ShellState): readonly CatalogueMiniappRow[] {
  const installedIds = new Set(state.miniapps.map((miniapp) => miniapp.id));
  return highestCatalogueEntries(state.catalogue, installedIds).map((entry) => ({
    id: entry.id,
    name: entry.name,
    version: entry.version,
    description: entry.description,
    trusted: entry.trusted,
    refusal: entry.refusal,
    publisher: entry.publisher,
    capabilities: entry.capabilities,
    platform: { state: entry.platform.state, reason: entry.platform.reason },
    sizeBytes: entry.sizeBytes,
  }));
}
