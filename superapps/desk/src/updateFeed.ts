/**
 * The unsigned slop app-update feed.
 *
 * Suite Desk Slop publishes an unsigned NSIS installer on every push to `main`
 * (`slop.yml`). The release page is the feed: a tag names the day and the commit
 * (`suite-slop-<date>-<sha7>`), and the assets are the installer and its
 * `.sha256`. There is no Authenticode certificate and this module never pretends
 * there is one: the checksum proves the bytes are the bytes GitHub serves, not
 * who built them.
 *
 * GitHub's API is a public, read-only source. The request carries no account, no
 * token, no machine identifier and no install id. A release without both assets,
 * a tag that is not a slop tag, a version older than the running build and a
 * checksum that names another file are all refused rather than guessed at.
 *
 * This module is pure on purpose: the fetch, the download and the installer run
 * are injected by `appUpdater.ts`, so the decision is testable without a network
 * or a Windows box.
 */

export const SLOP_TAG = /^suite-slop-(\d{4}\.\d{2}\.\d{2})-([0-9a-f]{7})$/u;
export const SLOP_INSTALLER =
  /^Suite-Desk-Slop-Setup-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-slop\.exe$/u;
export const CHECKSUM_SUFFIX = ".sha256";
export const SHA256_HEX = /^[a-f0-9]{64}$/u;

/** The repository whose releases carry the slop installer. */
export const UPDATE_RELEASE_REPO = "mrrnbhd/suite-apps";

/** One release asset, as the API describes it. */
export interface UpdateAsset {
  readonly name: string;
  readonly url: string;
  readonly size: number | null;
}

/** A slop release with the tag fields this superapp reads. */
export interface SlopRelease {
  readonly tag: string;
  readonly revision: string;
  readonly publishedAt: string;
  readonly assets: readonly UpdateAsset[];
}

/** The installer pair a slop release offers. */
export interface SlopUpdateCandidate {
  readonly tag: string;
  readonly revision: string;
  readonly publishedAt: string;
  readonly version: string;
  readonly installer: UpdateAsset;
  readonly checksum: UpdateAsset;
}

/** What the running build knows about itself. */
export interface InstalledBuild {
  readonly version: string;
  /** The commit the installer was packaged from, when the build recorded one. */
  readonly revision?: string;
  /** When the installer was packaged, ISO 8601, when the build recorded one. */
  readonly builtAt?: string;
}

export type UpdateDecision =
  | { readonly available: true; readonly candidate: SlopUpdateCandidate }
  | {
      readonly available: false;
      readonly reason: "no-release" | "same-revision" | "not-newer" | "unknown-build";
    };

/**
 * Parse the release list the GitHub API answers.
 *
 * A draft is not published and is ignored. A malformed entry is skipped: one bad
 * release must not hide the newest good one. `published_at` is the only order a
 * slop page has when two builds carry the same app version.
 */
export function parseSlopReleases(raw: unknown): readonly SlopRelease[] {
  if (!Array.isArray(raw)) return [];
  const releases: SlopRelease[] = [];
  for (const item of raw) {
    const release = parseSlopRelease(item);
    if (release !== null) releases.push(release);
  }
  return releases;
}

function parseSlopRelease(raw: unknown): SlopRelease | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (record.draft === true) return null;
  if (typeof record.tag_name !== "string") return null;
  const tag = SLOP_TAG.exec(record.tag_name.trim());
  if (tag === null) return null;
  const revision = tag[2];
  if (revision === undefined) return null;
  if (typeof record.published_at !== "string") return null;
  if (!Number.isFinite(Date.parse(record.published_at))) return null;
  if (!Array.isArray(record.assets)) return null;

  const assets: UpdateAsset[] = [];
  for (const value of record.assets) {
    if (typeof value !== "object" || value === null) continue;
    const asset = value as Record<string, unknown>;
    if (typeof asset.name !== "string" || typeof asset.browser_download_url !== "string") continue;
    if (!/^https:\/\//u.test(asset.browser_download_url)) continue;
    assets.push({
      name: asset.name,
      url: asset.browser_download_url,
      size: typeof asset.size === "number" && Number.isFinite(asset.size) ? asset.size : null,
    });
  }
  return {
    tag: record.tag_name.trim(),
    revision,
    publishedAt: record.published_at,
    assets,
  };
}

/** The installer and its checksum in one release, or null when either is missing. */
export function updateCandidate(release: SlopRelease): SlopUpdateCandidate | null {
  const installer = release.assets.find((asset) => SLOP_INSTALLER.test(asset.name));
  if (installer === undefined) return null;
  const version = SLOP_INSTALLER.exec(installer.name)?.[1];
  if (version === undefined) return null;
  const checksum = release.assets.find(
    (asset) => asset.name === `${installer.name}${CHECKSUM_SUFFIX}`,
  );
  if (checksum === undefined) return null;
  return {
    tag: release.tag,
    revision: release.revision,
    publishedAt: release.publishedAt,
    version,
    installer,
    checksum,
  };
}

/** Select the newest slop release that carries a complete installer pair. */
export function newestSlopUpdate(releases: readonly SlopRelease[]): SlopUpdateCandidate | null {
  let best: SlopUpdateCandidate | null = null;
  for (const release of releases) {
    const candidate = updateCandidate(release);
    if (candidate === null) continue;
    if (best === null) {
      best = candidate;
      continue;
    }
    const order = compareUpdateCandidates(candidate, best);
    if (order > 0) best = candidate;
  }
  return best;
}

function compareUpdateCandidates(left: SlopUpdateCandidate, right: SlopUpdateCandidate): number {
  const version = compareAppVersions(left.version, right.version);
  if (version !== 0) return version;
  const time = Date.parse(left.publishedAt) - Date.parse(right.publishedAt);
  if (time !== 0) return time < 0 ? -1 : 1;
  return left.tag.localeCompare(right.tag);
}

/**
 * Decide whether a candidate should replace the running build.
 *
 * A slop page carries the same app version for every push, so the revision is
 * what changes. An equal version is only newer when the build recorded its own
 * commit and package time; without both, a superapp cannot prove an order and says
 * so rather than reinstalling forever. A different revision with an older
 * `published_at` is not an update (a re-published or clock-skewed page).
 */
export function decideUpdate(
  candidate: SlopUpdateCandidate | null,
  installed: InstalledBuild,
): UpdateDecision {
  if (candidate === null) return { available: false, reason: "no-release" };
  const order = compareAppVersions(candidate.version, installed.version);
  if (order < 0) return { available: false, reason: "not-newer" };
  if (order > 0) return { available: true, candidate };

  if (installed.revision !== undefined && installed.revision === candidate.revision) {
    return { available: false, reason: "same-revision" };
  }
  if (installed.revision === undefined || installed.builtAt === undefined) {
    return { available: false, reason: "unknown-build" };
  }
  const built = Date.parse(installed.builtAt);
  const published = Date.parse(candidate.publishedAt);
  if (!Number.isFinite(built) || !Number.isFinite(published) || published <= built) {
    return { available: false, reason: "not-newer" };
  }
  return { available: true, candidate };
}

/**
 * Compare two app versions with semver precedence.
 *
 * The manifest comparator does the same job for miniapps, but the app version is
 * not a miniapp version: this module must not pull the miniapp installer in just to
 * order two strings. Build metadata is ignored; a prerelease sorts below its
 * release, numeric identifiers compare numerically.
 */
export function compareAppVersions(left: string, right: string): number {
  const a = parseAppVersion(left);
  const b = parseAppVersion(right);
  if (a === null || b === null) {
    throw new TypeError(`Not an app version: ${a === null ? left : right}`);
  }
  for (let index = 0; index < 3; index += 1) {
    const leftPart = a.core[index];
    const rightPart = b.core[index];
    if (leftPart === undefined || rightPart === undefined) continue;
    if (leftPart < rightPart) return -1;
    if (leftPart > rightPart) return 1;
  }
  return comparePrerelease(a.prerelease, b.prerelease);
}

interface ParsedAppVersion {
  readonly core: readonly [number, number, number];
  readonly prerelease: readonly string[];
}

const APP_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u;
const NUMERIC = /^\d+$/u;

function parseAppVersion(value: string): ParsedAppVersion | null {
  const match = APP_VERSION.exec(value.trim());
  if (match === null) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every(Number.isSafeInteger)) return null;
  return {
    core: [major, minor, patch],
    prerelease: match[4] === undefined ? [] : match[4].split("."),
  };
}

function comparePrerelease(left: readonly string[], right: readonly string[]): number {
  if (left.length === 0 && right.length === 0) return 0;
  if (left.length === 0) return 1;
  if (right.length === 0) return -1;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const a = left[index];
    const b = right[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    const aNumeric = NUMERIC.test(a);
    const bNumeric = NUMERIC.test(b);
    if (aNumeric && bNumeric) {
      const leftNumber = Number(a);
      const rightNumber = Number(b);
      if (leftNumber < rightNumber) return -1;
      if (leftNumber > rightNumber) return 1;
      continue;
    }
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
    if (a !== b) return a < b ? -1 : 1;
  }
  return 0;
}

export type ChecksumParse =
  | { readonly ok: true; readonly sha256: string }
  | { readonly ok: false; readonly message: string };

/**
 * Read a `.sha256` sidecar.
 *
 * `sha256sum` writes `<hex>  <name>`; a release script may write the bare hex or
 * the BSD form. A name in the file must be the installer's own name, because a
 * checksum that names another artifact is not evidence for this one.
 */
export function parseChecksum(text: string, installerName: string): ChecksumParse {
  const line = text.trim();
  if (line.length === 0) return { ok: false, message: "The checksum file is empty." };

  const bsd = /^SHA256\s*\((.*)\)\s*=\s*([a-fA-F0-9]{64})$/u.exec(line);
  if (bsd !== null) {
    if (bsd[1] !== installerName) {
      return { ok: false, message: "The checksum names a different installer." };
    }
    return { ok: true, sha256: (bsd[2] ?? "").toLowerCase() };
  }

  const parts = line.split(/\s+/u).filter((part) => part.length > 0);
  const hash = parts[0] ?? "";
  if (!/^[a-fA-F0-9]{64}$/u.test(hash)) {
    return { ok: false, message: "The checksum file does not carry a SHA-256." };
  }
  const named = parts.length > 1 ? (parts[1] ?? "").replace(/^\*/u, "") : null;
  if (named !== null && named !== "" && named !== installerName) {
    return { ok: false, message: "The checksum names a different installer." };
  }
  return { ok: true, sha256: hash.toLowerCase() };
}
