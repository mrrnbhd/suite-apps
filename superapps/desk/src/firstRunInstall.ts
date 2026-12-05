import type { MiniappCapability } from "@suite/miniapp";
import type { CatalogueMiniapp } from "./catalogue.js";
import type { InstalledMiniappInfo } from "./installedMiniapps.js";

/**
 * The exact catalogue row the first-run review showed.
 *
 * The wizard collapses the catalogue to one row per app id: the highest version
 * under `compareVersions`. The install therefore names that version instead of
 * letting the main process take whichever row happens to come first in the
 * catalogue's own sort order.
 */
export function reviewedCatalogueRow(
  catalogue: readonly CatalogueMiniapp[],
  id: string,
  version: string,
): CatalogueMiniapp | undefined {
  return catalogue.find((entry) => entry.id === id && entry.version === version && entry.trusted);
}

/** What changed between the reviewed row and the archive that actually installed. */
export type ReviewedArchiveChange = "capabilities" | "publisher";

/**
 * Compare the archive the installer verified with the row the person reviewed.
 *
 * A local-directory row has no index digest, so a file swapped between the scan
 * and the install can carry a different required capability list or be signed by
 * another trusted key. Either one is a consent the person did not give. Optional
 * capabilities are not part of the install decision, so they are compared
 * separately: the catalogue row carries the required list, and the installed
 * record carries the effective list (required plus optional) for display.
 */
export function reviewedArchiveChange(
  reviewed: Pick<CatalogueMiniapp, "capabilities" | "publisher">,
  installed: Pick<InstalledMiniappInfo, "requiredCapabilities" | "publisher">,
): ReviewedArchiveChange | null {
  if (!sameCapabilities(reviewed.capabilities, installed.requiredCapabilities)) {
    return "capabilities";
  }
  if (reviewed.publisher?.fingerprint !== installed.publisher.fingerprint) return "publisher";
  return null;
}

function sameCapabilities(left: readonly string[], right: readonly string[]): boolean {
  return [...left].sort().join("\u0000") === [...right].sort().join("\u0000");
}

/**
 * The record the install confirmation may answer.
 *
 * The catalogue row and the first-run review show the manifest's required list; the
 * installed record's `capabilities` is the effective list (required plus optional) and
 * exists for display. Recording the effective list would grant an optional `relay` or
 * `commands` merely by installing, so only `requiredCapabilities` crosses into consent.
 */
export function installConsentInput(miniapp: {
  readonly id: string;
  readonly version: string;
  readonly publisher: { readonly id: string };
  readonly requiredCapabilities: readonly MiniappCapability[];
}): {
  readonly miniapp: {
    readonly publisherId: string;
    readonly miniappId: string;
    readonly version: string;
  };
  readonly capabilities: readonly MiniappCapability[];
} {
  return {
    miniapp: { publisherId: miniapp.publisher.id, miniappId: miniapp.id, version: miniapp.version },
    capabilities: miniapp.requiredCapabilities,
  };
}
