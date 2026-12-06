import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  isPublisherKey,
  platformFit,
  platformFitView,
  type SuperappDeclaration,
} from "@suite/miniapp";
import type { MiniappInstallFailedStage, MiniappInstallProgress } from "@suite/miniapp/contracts";
import { publisherKeyDigest, publisherKeyFingerprint } from "@suite/miniapp/trust";
import {
  checkMiniappArchive,
  compareMiniappVersions,
  InstalledMiniappError,
  type InstalledMiniappInfo,
  type InstalledMiniappIssue,
  installMiniappArchive,
  MAX_ARCHIVE_BYTES,
  type MiniappTrustOptions,
} from "./installedMiniapps.js";
import { SUPERAPP_DECLARATION } from "./miniapps.js";
import type {
  CatalogueEntry,
  CataloguePlatform,
  MiniappCapability,
  MiniappPublisherView,
} from "./shared.js";

/**
 * The miniapp catalogue.
 *
 * The local directory is the distribution path the decision record names:
 * `.suiteminiapp` files in `<dataRoot>/catalogue` by default, overridable with
 * `SUITE_DESK_CATALOGUE`. A person may always install from a file without it
 * (S12.1).
 *
 * When the operator-signed index has been verified, the same surface also consumes it. This module
 * never parses or checks the index; it receives only the verified result through
 * `VerifiedCatalogueIndex`. Every archive is still read and verified here with the installer's
 * rules: manifest signature against the trust store, superapp fit, capability list and every file hash.
 * An indexed entry must also match the digest-size-identity the index displayed, or it is refused
 * (S12.7).
 *
 * A refused archive still appears, with the refusal sentence, because hiding it
 * would leave a person wondering why a file did nothing. It is never partially
 * extracted and `installCatalogueMiniapp` refuses it again before reading bytes.
 */

const MINIAPP_SUFFIX = ".suiteminiapp";
const SHA256 = /^[a-f0-9]{64}$/u;

/**
 * The verified-index seam.
 *
 * `indexTrust.ts` owns the index format, its operator signature, fetching and its own refusals. It
 * hands this module entries that already passed those checks and a reader for each archive. Index
 * parsing and verification are deliberately not implemented here; `main` passes the verified
 * result, and the local directory remains a source when no index is available.
 */
export interface VerifiedCatalogueIndex {
  readonly miniapps: readonly VerifiedIndexMiniapp[];
}

/** One index entry after `indexTrust.ts` verified the index. The archive is not trusted yet. */
export interface VerifiedIndexMiniapp {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string | null;
  readonly capabilities: readonly MiniappCapability[];
  readonly sizeBytes: number;
  readonly sha256: string;
  /**
   * The archive URL the verified index named. Present for an index entry, absent
   * for a local directory. The smoke uses its extension to tell a pre-rename
   * `.suitepack` catalogue from a current `.suiteminiapp` one.
   */
  readonly archiveUrl?: string;
  /**
   * Fetch the archive the index names. It is verified again before install.
   *
   * A reader may report bytes as it receives them; a superapp that reads the file whole
   * simply ignores the callback.
   */
  readonly readArchive: (onProgress?: (receivedBytes: number) => void) => Promise<Uint8Array>;
}

/** A catalogue entry plus the superapp-only fields the chrome never sees. */
export interface CatalogueMiniapp extends CatalogueEntry {
  /** Absolute archive path for a local file; null for an index entry. Main-process only. */
  readonly file: string | null;
  /** Which refusal rule produced `refusal`, for the installer's vocabulary. */
  readonly reason: InstalledMiniappIssue["reason"] | null;
  /** The digest the verified index displayed; null for a local directory entry. */
  readonly expectedSha256: string | null;
  /** Read the archive bytes again; the file may have changed since the scan. */
  readonly readArchive: (onProgress?: (receivedBytes: number) => void) => Promise<Uint8Array>;
}

/** Report one install stage to the surface that started it. */
export type InstallProgressReporter = (progress: MiniappInstallProgress) => void;

/** What a catalogue install should do to an existing version directory. */
export interface CatalogueInstallOptions {
  /** Replace the existing version directory. A reinstall names this; an update does not. */
  readonly replace?: boolean;
}

/**
 * The platform fit before a manifest could be read.
 *
 * An unreadable archive has no declaration to judge, so it is unknown rather than
 * unavailable: the refusal it already carries is the reason it cannot install.
 */
const UNKNOWN_PLATFORM: CataloguePlatform = { state: "unknown", reason: null };

/** The catalogue directory: the environment override, or `<dataRoot>/catalogue`. */
export function catalogueRootFor(
  dataRoot: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const override = env.SUITE_DESK_CATALOGUE?.trim();
  return override !== undefined && override.length > 0 ? override : join(dataRoot, "catalogue");
}

/**
 * Scan a catalogue directory and, when present, the verified index.
 *
 * A missing directory is an empty catalogue, not a failure: a new machine has
 * nothing to offer yet. Only regular files with the `.suiteminiapp` suffix are
 * considered; a directory, a symlink or another extension is skipped.
 *
 * An index entry supersedes a local file with the same id and version: the
 * index is the copy that was displayed.
 */
export async function loadCatalogue(
  root: string,
  options: MiniappTrustOptions,
  index: VerifiedCatalogueIndex | null = null,
  superapp: SuperappDeclaration = SUPERAPP_DECLARATION,
): Promise<readonly CatalogueMiniapp[]> {
  const local = await scanDirectory(root, options, superapp);
  const indexed =
    index === null
      ? []
      : await Promise.all(
          index.miniapps.map((miniapp) => inspectIndexMiniapp(miniapp, options, superapp)),
        );

  const merged = new Map<string, CatalogueMiniapp>();
  for (const miniapp of local) merged.set(catalogueKey(miniapp), miniapp);
  for (const miniapp of indexed) merged.set(catalogueKey(miniapp), miniapp);

  return [...merged.values()].sort(compareCatalogueMiniapps);
}

/** The shape the chrome receives. The archive path and refusal reason stay home. */
export function catalogueEntry(
  miniapp: CatalogueMiniapp,
  installedVersion: string | null = null,
): CatalogueEntry {
  return {
    id: miniapp.id,
    name: miniapp.name,
    version: miniapp.version,
    description: miniapp.description,
    entry: miniapp.entry,
    trusted: miniapp.trusted,
    refusal: miniapp.refusal,
    publisher: miniapp.publisher,
    capabilities: miniapp.capabilities,
    platform: miniapp.platform,
    sizeBytes: miniapp.sizeBytes,
    updateAvailable: isUpdate(miniapp.version, installedVersion),
  };
}

/**
 * Install one catalogue entry.
 *
 * The bytes are read and checked again here rather than trusting the listing:
 * the file may have changed since the scan, and the refusal vocabulary is the
 * same one the file picker uses. An indexed entry must still match the digest
 * the index displayed (S12.7). An untrusted entry is refused before its bytes
 * are read.
 *
 * `replace` is a reinstall: it swaps the version directory only after the new
 * archive verified and extracted into a temporary sibling, so a failed reinstall
 * leaves the previous version running. Documents and files live outside the
 * miniapp root and are never part of either action.
 */
export async function installCatalogueMiniapp(
  entry: CatalogueMiniapp,
  miniappsRoot: string,
  options: MiniappTrustOptions,
  install: CatalogueInstallOptions = {},
  onProgress: InstallProgressReporter = () => {},
): Promise<InstalledMiniappInfo> {
  const report = (progress: MiniappInstallProgress): void => onProgress(progress);

  if (!entry.trusted) {
    throw new InstalledMiniappError(
      {
        reason: entry.reason ?? "untrusted",
        message: entry.refusal ?? "The catalogue entry was not verified.",
      },
      entry.id.length > 0 ? entry.id : null,
      entry.version.length > 0 ? entry.version : null,
    );
  }

  // S4.8: refuse at the catalogue, not at launch. The fit was computed from the
  // archive's manifest when the row was listed; an install re-checks it here.
  if (entry.platform.state === "unavailable") {
    throw new InstalledMiniappError(
      {
        reason: "platform",
        message: entry.platform.reason ?? "That miniapp is not available on this superapp.",
      },
      entry.id.length > 0 ? entry.id : null,
      entry.version.length > 0 ? entry.version : null,
    );
  }

  // The catalogue showed this size; it is the display total, not a guess. A reader
  // that cannot report chunks simply reaches the total in one step.
  const totalBytes = entry.sizeBytes > 0 ? entry.sizeBytes : undefined;
  const download = (receivedBytes: number): MiniappInstallProgress => ({
    stage: "download",
    receivedBytes,
    ...(totalBytes === undefined ? {} : { totalBytes }),
  });
  report(download(0));

  let bytes: Uint8Array;
  try {
    bytes = await entry.readArchive((received) => report(download(received)));
    report(download(bytes.byteLength));
    if (bytes.byteLength > MAX_ARCHIVE_BYTES) {
      throw new InstalledMiniappError(
        { reason: "io", message: "The catalogue archive is no longer a readable miniapp file." },
        entry.id,
        entry.version,
      );
    }
  } catch (error) {
    report({
      stage: "failed",
      failedStage: "download",
      detail: stageFailure(error, "download", "The archive could not be read from the catalogue."),
    });
    if (error instanceof InstalledMiniappError) throw error;
    throw new InstalledMiniappError(
      { reason: "io", message: "The catalogue archive could not be read." },
      entry.id,
      entry.version,
    );
  }

  report({ stage: "verify" });
  if (entry.expectedSha256 !== null && sha256(bytes) !== entry.expectedSha256) {
    const failure = new InstalledMiniappError(
      {
        reason: "invalid",
        message: "The catalogue archive no longer matches the index that was displayed.",
      },
      entry.id,
      entry.version,
    );
    report({ stage: "failed", failedStage: "verify", detail: failure.message });
    throw failure;
  }

  report({ stage: "extract" });
  let installed: InstalledMiniappInfo;
  try {
    installed = await installMiniappArchive(bytes, miniappsRoot, options, {
      replace: install.replace === true,
    });
  } catch (error) {
    report({
      stage: "failed",
      failedStage: installFailureStage(error),
      detail: stageFailure(error, "extract", "The miniapp could not be written to this device."),
    });
    throw error;
  }

  report({ stage: "consent" });
  report({ stage: "done" });
  return installed;
}

/** Which stage an installer refusal belongs to, for the card's sentence. */
function installFailureStage(error: unknown): MiniappInstallFailedStage {
  if (!(error instanceof InstalledMiniappError)) return "extract";
  switch (error.reason) {
    case "files":
    case "extra-files":
    case "io":
      return "extract";
    default:
      return "verify";
  }
}

/**
 * The sentence a card can show for one failed stage.
 *
 * An installer refusal already carries superapp copy. Any other error may be a raw
 * filesystem or network failure with a path, a syscall or an errno in it, so main logs
 * that object and the card gets a short sentence with no machine detail.
 */
function stageFailure(error: unknown, stage: MiniappInstallFailedStage, fallback: string): string {
  if (error instanceof InstalledMiniappError) return error.message;
  console.warn(`[desk] catalogue install ${stage} failed`, error);
  return fallback;
}

async function scanDirectory(
  root: string,
  options: MiniappTrustOptions,
  superapp: SuperappDeclaration,
): Promise<readonly CatalogueMiniapp[]> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => null);
  if (entries === null) return [];

  const found: CatalogueMiniapp[] = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (!entry.isFile()) continue;
    if (!entry.name.toLowerCase().endsWith(MINIAPP_SUFFIX)) continue;
    found.push(await inspectFile(join(root, entry.name), entry.name, options, superapp));
  }

  return found;
}

async function inspectFile(
  file: string,
  name: string,
  options: MiniappTrustOptions,
  superapp: SuperappDeclaration,
): Promise<CatalogueMiniapp> {
  const stem = name.slice(0, name.length - MINIAPP_SUFFIX.length);
  const readArchive = localReader(file);
  const fallback: CatalogueMiniapp = {
    id: stem,
    name: stem,
    version: "",
    description: null,
    entry: "",
    trusted: false,
    refusal: "The archive could not be read.",
    publisher: null,
    capabilities: [],
    platform: UNKNOWN_PLATFORM,
    sizeBytes: 0,
    updateAvailable: false,
    file,
    reason: "unreadable",
    expectedSha256: null,
    readArchive,
  };

  let bytes: Uint8Array;
  try {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > MAX_ARCHIVE_BYTES) {
      return {
        ...fallback,
        sizeBytes: metadata.size,
        refusal: "That file is too large to be a Suite miniapp.",
        reason: "io",
      };
    }
    bytes = await readArchive();
    return await inspectArchive(
      bytes,
      { ...fallback, sizeBytes: metadata.size },
      options,
      superapp,
    );
  } catch {
    return fallback;
  }
}

/**
 * Check one index entry's archive against what the index displayed, then the
 * installer's own rules. `indexTrust.ts` already verified the index itself.
 */
async function inspectIndexMiniapp(
  miniapp: VerifiedIndexMiniapp,
  options: MiniappTrustOptions,
  superapp: SuperappDeclaration,
): Promise<CatalogueMiniapp> {
  const fallback: CatalogueMiniapp = {
    id: miniapp.id,
    name: miniapp.name,
    version: miniapp.version,
    description: miniapp.description,
    entry: "",
    trusted: false,
    refusal: "The archive could not be read.",
    publisher: null,
    capabilities: miniapp.capabilities,
    platform: UNKNOWN_PLATFORM,
    sizeBytes: miniapp.sizeBytes,
    updateAvailable: false,
    file: null,
    reason: "unreadable",
    expectedSha256: null,
    readArchive: miniapp.readArchive,
  };

  let bytes: Uint8Array;
  try {
    bytes = await miniapp.readArchive();
  } catch {
    return fallback;
  }

  if (bytes.byteLength > MAX_ARCHIVE_BYTES) {
    return {
      ...fallback,
      refusal: "That archive is too large to be a Suite miniapp.",
      reason: "io",
    };
  }

  const expected = miniapp.sha256.trim().toLowerCase();
  if (
    !SHA256.test(expected) ||
    bytes.byteLength !== miniapp.sizeBytes ||
    sha256(bytes) !== expected
  ) {
    return {
      ...fallback,
      refusal: "The catalogue index does not match the archive it names.",
      reason: "invalid",
    };
  }

  return inspectArchive(bytes, { ...fallback, expectedSha256: expected }, options, superapp);
}

async function inspectArchive(
  bytes: Uint8Array,
  base: CatalogueMiniapp,
  options: MiniappTrustOptions,
  superapp: SuperappDeclaration,
): Promise<CatalogueMiniapp> {
  const check = await checkMiniappArchive(bytes, options);
  if (check.ok) {
    const manifest = check.value.manifest;
    // S12.7: the verified manifest must be the one the catalogue displayed.
    if (base.expectedSha256 !== null && !sameDisplayedMiniapp(base, manifest)) {
      return {
        ...base,
        trusted: false,
        refusal: "The catalogue index does not match the archive it names.",
        publisher: {
          id: check.value.publisher.id,
          fingerprint: check.value.publisher.fingerprint,
        },
        reason: "identity",
      };
    }
    return {
      ...base,
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description ?? null,
      entry: manifest.entry,
      trusted: true,
      refusal: null,
      publisher: {
        id: check.value.publisher.id,
        fingerprint: check.value.publisher.fingerprint,
      },
      capabilities: manifest.capabilities,
      platform: platformFitView(platformFit(manifest, superapp)),
      reason: null,
    };
  }

  const manifest = check.manifest;
  return {
    ...base,
    id: manifest?.id ?? base.id,
    name: manifest?.name ?? base.name,
    version: manifest?.version ?? base.version,
    description: manifest?.description ?? null,
    entry: manifest?.entry ?? base.entry,
    trusted: false,
    refusal: check.error.message,
    publisher: await cataloguePublisher(manifest, check.error.fingerprint ?? null),
    capabilities: (manifest?.capabilities ?? []) as readonly MiniappCapability[],
    platform:
      manifest === null ? UNKNOWN_PLATFORM : platformFitView(platformFit(manifest, superapp)),
    reason: check.error.reason,
  };
}

function localReader(
  file: string,
): (onProgress?: (receivedBytes: number) => void) => Promise<Uint8Array> {
  return async (onProgress) => {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > MAX_ARCHIVE_BYTES) {
      throw new InstalledMiniappError({
        reason: "io",
        message: "The catalogue archive is no longer a readable miniapp file.",
      });
    }
    const chunks: Buffer[] = [];
    let received = 0;
    for await (const chunk of createReadStream(file)) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(bytes);
      received += bytes.byteLength;
      onProgress?.(received);
    }
    return new Uint8Array(Buffer.concat(chunks));
  };
}

function sameDisplayedMiniapp(
  base: CatalogueMiniapp,
  manifest: {
    readonly id: string;
    readonly version: string;
  },
): boolean {
  return manifest.id === base.id && manifest.version === base.version;
}

function isUpdate(version: string, installedVersion: string | null): boolean {
  if (installedVersion === null || version.length === 0 || installedVersion.length === 0)
    return false;
  try {
    return compareMiniappVersions(version, installedVersion) > 0;
  } catch {
    return false;
  }
}

function catalogueKey(miniapp: CatalogueMiniapp): string {
  return `${miniapp.id}\u0000${miniapp.version}`;
}

function compareCatalogueMiniapps(left: CatalogueMiniapp, right: CatalogueMiniapp): number {
  return (
    left.name.localeCompare(right.name) ||
    left.id.localeCompare(right.id) ||
    left.version.localeCompare(right.version)
  );
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * The publisher a refused archive claims, if it names a key.
 *
 * The fingerprint comes from the refusal when the trust decision computed one;
 * otherwise it is computed here. A refused entry still shows who signed it, so
 * the person can compare the value before deciding to add the key.
 */
async function cataloguePublisher(
  manifest: {
    readonly publisher?: { readonly id?: string; readonly key: string } | undefined;
  } | null,
  fingerprint: string | null,
): Promise<MiniappPublisherView | null> {
  const publisher = manifest?.publisher;
  if (publisher === undefined || !isPublisherKey(publisher.key)) return null;
  return {
    id: publisher.id ?? (await publisherKeyDigest(publisher.key)),
    fingerprint: fingerprint ?? (await publisherKeyFingerprint(publisher.key)),
  };
}
