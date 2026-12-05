/**
 * A domain miniapp: what arrives when a person installs a domain.
 *
 * The shape is deliberately small, and every field earns its place:
 *
 * - `id` and `version` because a miniapp is a thing that can be installed twice and upgraded.
 * - `entry` because the superapp has to know which file to import, and guessing is not a policy.
 * - `contractVersion` and `minimumSuperappVersion` because a miniapp built for a superapp it does not
 *   have must be refused with a reason rather than crashing on a missing method.
 * - `independent` because a miniapp that can open on its own, with no hub in the path, behaves
 *   differently when it is launched: there is no shell state to inherit.
 * - `files` with a hash each, because the signature covers the manifest and the manifest
 *   covers the bytes.
 *
 * Verification is two steps and both are required. The signature proves the manifest came
 * from whoever holds the key; the per-file hashes prove the files on disk are the ones that
 * manifest describes. A miniapp that passes only one is not safe to run.
 *
 * Everything here is pure and uses `globalThis.crypto`, which is the WebCrypto API in a
 * WebView and in Node 22+. That is why the same code verifies a miniapp in a test and on a phone.
 */
import { hashes, verify as nobleVerify } from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import {
  canonicalManifestBytes as canonicalMiniappManifestBytes,
  type MiniappManifestCore as SharedMiniappManifestCore,
} from "@suite/miniapp";
import { parseWith } from "@suite/miniapp/contracts";
import { type SuiteWidget, suiteWidgetsSchema } from "@suite/miniapp/contracts/widgets";
import { isSuiteGoModuleId } from "./module.js";

/**
 * Ed25519 hashing, supplied explicitly rather than taken from WebCrypto.
 *
 * Verification used to call `crypto.subtle` and read as a clean design until it ran on a second
 * device: a WebView without Ed25519 throws `Unrecognized name`, the old code caught that and
 * answered `false`, and the app told the person their miniapp's "signature does not match" — a lie
 * that blames the miniapp for the superapp's shortcoming.
 *
 * A pure implementation has no such gap. It is also the same family the suite's sync protocol
 * already depends on, so this adds no new trust surface.
 */
hashes.sha512 = sha512;

export const MINIAPP_FORMAT = "suite.miniapp";

/**
 * The rings a miniapp may declare (S3.11).
 *
 * A ring is the miniapp's own stability, not a superapp channel. The channel names
 * `slop` and `nightly` describe the superapp build, so they are deliberately not in
 * this list; the vocabulary is closed like a capability.
 */
export const MINIAPP_RINGS = ["stable", "preview"] as const;
export type MiniappRing = (typeof MINIAPP_RINGS)[number];
export const DEFAULT_MINIAPP_RING: MiniappRing = "stable";

export function isMiniappRing(value: unknown): value is MiniappRing {
  return typeof value === "string" && (MINIAPP_RINGS as readonly string[]).includes(value);
}

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;
const SHA256_HEX = /^[0-9a-f]{64}$/u;
/** An exact origin: no wildcard, path, query or fragment (S4.4). */
export const NETWORK_ORIGIN = /^(https|wss):\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/u;
// Superapp kinds are an open vocabulary: this only rejects malformed values, never
// an unknown one. See `manifest.schema.json` in docs/spec.
const PLATFORM_KIND = /^[a-z][a-z0-9-]{0,31}$/u;

/**
 * Which document a miniapp renders in.
 *
 * `isolated` is the only mode: its own document, its own CSS scope, its own React (ADR-0003).
 * `shared` would have rendered inside the shell's document against the shell's React, and it is
 * refused rather than honoured — the import-map route it depended on is not supported by the
 * toolchain, and a mode that half-works is worse than one that says so.
 *
 * What `isolated` does **not** buy is a separate process, or a security boundary (ADR-0002): an
 * iframe is a new document and a new JS realm in the same renderer, same origin. The JS heap is
 * separate — measured — so a runaway allocation exhausts its own isolate. The shell's DOM is not
 * protected; capabilities are what protect the data.
 */
export type MiniappIsolation = "shared" | "isolated";

/**
 * What a miniapp may ask the superapp for.
 *
 * Coarse on purpose — four words a person can reason about without reading code. Deny by default:
 * a manifest with no capabilities renders and does nothing else, which is the correct starting
 * point for something that arrived over the network.
 *
 * `network` is the one capability a miniapp can be held to today without an origin boundary. The superapp
 * cannot stop a same-origin miniapp from calling `fetch`, but a miniapp that does not declare `network`
 * must ship a Content-Security-Policy that forbids egress, and the install refuses it otherwise
 * (`checkNetworkPolicy`). The browser enforces the policy; the superapp enforces that it is present.
 *
 * The other four are enforced per request by the frame bridge, which is a capability boundary
 * rather than a sandbox: a miniapp can still reach the shell's DOM (ADR-0002).
 */
export const MINIAPP_CAPABILITIES = [
  "documents",
  "storage",
  "files",
  "recents",
  "notifications",
  "network",
  "relay",
  "commands",
  "identity.miniapp",
] as const;

export type MiniappCapability = (typeof MINIAPP_CAPABILITIES)[number];

export function isMiniappCapability(value: unknown): value is MiniappCapability {
  return typeof value === "string" && (MINIAPP_CAPABILITIES as readonly string[]).includes(value);
}

/** One file inside a miniapp. `path` is relative to the miniapp root and slash-separated. */
export interface MiniappFile {
  readonly path: string;
  /** Lower-case hex. */
  readonly sha256: string;
  readonly bytes: number;
}

/** The part a signature covers. No signature field, and no superapp-specific fields. */
/** Who published a miniapp. The id survives a key rotation; the key signs the manifest. */
export interface MiniappPublisher {
  /** Standard base64 Ed25519 public key. Required whenever `publisher` is present. */
  readonly key: string;
  /** The stable publisher id. Absent means the key's digest names it. */
  readonly id?: string;
}

/**
 * A miniapp's exact-origin network allowlist (S4.4).
 *
 * Every entry is an `https://` or `wss://` origin: no wildcard, path or fragment.
 * The superapp derives `connect-src` from this list; a miniapp that declares `network`
 * without one is refused rather than allowed to reach anything.
 */
export interface MiniappNetwork {
  readonly allow: readonly string[];
}

export interface MiniappManifestCore {
  readonly format: typeof MINIAPP_FORMAT;
  readonly id: string;
  readonly name: string;
  readonly version: string;
  /** Who published the miniapp. Absent means the first-party `suite` publisher. */
  readonly publisher?: MiniappPublisher;
  /** The module file to import, relative to the miniapp root. */
  readonly entry: string;
  /** The miniapp's own stability; absent means `stable` (S3.11). */
  readonly ring?: MiniappRing;
  readonly contractVersion: number;
  /** The lowest superapp version that can run this miniapp. Absent means no floor. */
  readonly minSuperapp?: number;
  /** The pre-S3.11 spelling of `minSuperapp`; a manifest carries one spelling, never both. */
  readonly minimumSuperappVersion?: number;
  /** True when the miniapp opens on its own, without the hub. */
  readonly independent: boolean;
  /** Which document the miniapp renders in. Absent means `shared`. */
  readonly isolation: MiniappIsolation;
  /** What it may ask the superapp for. Empty means it may render and nothing else. */
  readonly capabilities: readonly MiniappCapability[];
  /**
   * Capabilities the miniapp can use when the superapp serves them, but does not require.
   *
   * A superapp that does not serve one still installs the miniapp; a superapp that does may
   * answer the call. The frame bridge treats both lists as a declaration.
   */
  readonly optionalCapabilities?: readonly MiniappCapability[];
  /** The exact origins `network` may reach. Required when `network` is declared (S4.4). */
  readonly network?: MiniappNetwork;
  /**
   * Superapp kinds this miniapp is meant for. Opaque values: an unknown kind parses and
   * simply matches no superapp. Absent means unknown, never universal.
   */
  readonly platforms?: readonly string[];
  readonly files: readonly MiniappFile[];
  /**
   * The superapp surfaces the miniapp offers, under the same contract a desktop app declares.
   *
   * Optional in the core because it is additive: a manifest written before widgets
   * carries no key, and the canonical bytes are unchanged when it is empty, so an
   * existing signature still verifies.
   */
  readonly widgets?: readonly SuiteWidget[];
}

export interface MiniappManifest extends MiniappManifestCore {
  /** Base64 Ed25519 signature over `canonicalManifestBytes(manifest)`. */
  readonly signature: string;
}

export interface MiniappIssue {
  readonly path: string;
  readonly message: string;
}

export type MiniappParse =
  | { readonly ok: true; readonly value: MiniappManifest }
  | { readonly ok: false; readonly issues: readonly MiniappIssue[] };

/**
 * A miniapp path must stay inside the miniapp.
 *
 * Rejecting `.` and `..` segments, absolute paths, backslashes and control characters is
 * what stops a manifest from naming a file outside the directory it is installed into.
 * The same three checks the suite's deep-link parser makes, for the same reason: the input
 * is attacker-controlled, and the failure is silent without them.
 */
export function isSafeMiniappPath(path: string): boolean {
  if (path.length === 0 || path.length > 512) return false;
  if (path.startsWith("/")) return false;
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are what this rejects.
  if (/[\\\u0000-\u001f\u007f]/u.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** The rejected value as its author wrote it, for a refusal sentence. */
function describeRejected(value: unknown): string {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}

export function parseMiniappManifest(value: unknown): MiniappParse {
  const issues: MiniappIssue[] = [];

  if (typeof value !== "object" || value === null) {
    return { ok: false, issues: [{ path: "", message: "a manifest is an object" }] };
  }

  const raw = value as Record<string, unknown>;
  const fail = (path: string, message: string) => issues.push({ path, message });

  if (raw.format !== MINIAPP_FORMAT) fail("format", `expected "${MINIAPP_FORMAT}"`);

  const id = typeof raw.id === "string" ? raw.id : "";
  if (!isSuiteGoModuleId(id)) fail("id", "lower kebab-case, at most 32 characters");

  const name = typeof raw.name === "string" ? raw.name : "";
  if (name.length === 0 || name.length > 64) fail("name", "one to 64 characters");

  const version = typeof raw.version === "string" ? raw.version : "";
  if (!SEMVER.test(version)) fail("version", "semver");

  if (raw.ring !== undefined && !isMiniappRing(raw.ring)) {
    fail(
      "ring",
      `a miniapp ring: "stable" or "preview"; ${describeRejected(raw.ring)} is not one (a channel is a superapp property, never a miniapp ring)`,
    );
  }

  const entry = typeof raw.entry === "string" ? raw.entry : "";
  if (!isSafeMiniappPath(entry)) fail("entry", "a relative path inside the miniapp");

  const contractVersion =
    typeof raw.contractVersion === "number" && Number.isInteger(raw.contractVersion)
      ? raw.contractVersion
      : Number.NaN;
  if (Number.isNaN(contractVersion)) fail("contractVersion", "an integer");

  // `minSuperapp` and the older `minimumSuperappVersion` are one fact in two spellings
  // (S3.11). Either is a whole superapp version from 1; both together is refused.
  for (const spelling of ["minSuperapp", "minimumSuperappVersion"] as const) {
    const floor = raw[spelling];
    if (
      floor !== undefined &&
      (typeof floor !== "number" || !Number.isInteger(floor) || floor < 1)
    ) {
      fail(
        spelling,
        `a whole superapp version of 1 or more; ${describeRejected(floor)} is not one`,
      );
    }
  }
  if (raw.minSuperapp !== undefined && raw.minimumSuperappVersion !== undefined) {
    fail(
      "minSuperapp",
      `minSuperapp (${String(raw.minSuperapp)}) and minimumSuperappVersion (${String(raw.minimumSuperappVersion)}) are the same superapp floor; carry one spelling, not both`,
    );
  }

  // Absent means false: the shared manifest schema does not carry this field,
  // so a miniapp built by `scripts/miniapp.mjs` never writes it. An explicit value
  // must still be a boolean.
  if (raw.independent !== undefined && typeof raw.independent !== "boolean") {
    fail("independent", "true or false");
  }
  const independent = raw.independent === true;

  // Defaults to `isolated`, and an explicit `shared` is refused with a reason (ADR-0003).
  const isolation: MiniappIsolation = raw.isolation === "shared" ? "shared" : "isolated";
  if (raw.isolation !== undefined && raw.isolation !== "shared" && raw.isolation !== "isolated") {
    fail("isolation", 'either "shared" or "isolated"');
  }
  if (raw.isolation === "shared") {
    fail(
      "isolation",
      'the "shared" hosting mode was withdrawn: rebuild the miniapp for its own document, or remove the field and it defaults to "isolated"',
    );
  }

  const files: MiniappFile[] = [];
  if (!Array.isArray(raw.files)) {
    fail("files", "an array");
  } else {
    const seen = new Set<string>();
    raw.files.forEach((candidate, index) => {
      const path = `files.${index}`;
      if (typeof candidate !== "object" || candidate === null) {
        fail(path, "an object");
        return;
      }
      const file = candidate as Record<string, unknown>;
      const filePath = typeof file.path === "string" ? file.path : "";
      if (!isSafeMiniappPath(filePath)) fail(`${path}.path`, "a relative path inside the miniapp");
      else if (seen.has(filePath)) fail(`${path}.path`, `duplicate path ${filePath}`);
      else seen.add(filePath);

      const sha256 = typeof file.sha256 === "string" ? file.sha256 : "";
      if (!SHA256_HEX.test(sha256)) fail(`${path}.sha256`, "64 lower-case hex characters");

      if (typeof file.bytes !== "number" || !Number.isInteger(file.bytes) || file.bytes < 0) {
        fail(`${path}.bytes`, "a non-negative integer");
      }

      files.push({
        path: filePath,
        sha256,
        bytes: typeof file.bytes === "number" ? file.bytes : 0,
      });
    });

    if (files.length === 0) fail("files", "at least one file");
    if (!files.some((file) => file.path === entry)) {
      fail("entry", "must name a file the manifest lists");
    }
  }

  const signature = typeof raw.signature === "string" ? raw.signature : "";
  if (signature.length === 0) fail("signature", "base64 Ed25519 signature");

  const capabilities: MiniappCapability[] = [];
  if (raw.capabilities !== undefined) {
    if (!Array.isArray(raw.capabilities)) {
      fail("capabilities", "an array of capability names");
    } else {
      const seen = new Set<string>();
      raw.capabilities.forEach((candidate, index) => {
        if (!isMiniappCapability(candidate)) {
          fail(`capabilities.${index}`, `one of ${MINIAPP_CAPABILITIES.join(", ")}`);
          return;
        }
        if (seen.has(candidate)) {
          fail(`capabilities.${index}`, `duplicate ${candidate}`);
          return;
        }
        seen.add(candidate);
        capabilities.push(candidate);
      });
    }
  }

  // Optional capabilities are the same vocabulary. They are part of the shared
  // signature, so they are carried through exactly as written.
  const optionalCapabilities: MiniappCapability[] = [];
  if (raw.optionalCapabilities !== undefined) {
    if (!Array.isArray(raw.optionalCapabilities)) {
      fail("optionalCapabilities", "an array of capability names");
    } else {
      const seen = new Set<string>();
      raw.optionalCapabilities.forEach((candidate, index) => {
        if (!isMiniappCapability(candidate)) {
          fail(`optionalCapabilities.${index}`, `one of ${MINIAPP_CAPABILITIES.join(", ")}`);
          return;
        }
        if (seen.has(candidate)) {
          fail(`optionalCapabilities.${index}`, `duplicate ${candidate}`);
          return;
        }
        seen.add(candidate);
        optionalCapabilities.push(candidate);
      });
    }
  }

  let publisher: MiniappPublisher | undefined;
  if (raw.publisher !== undefined) {
    if (typeof raw.publisher !== "object" || raw.publisher === null) {
      fail("publisher", "an object with an optional id and key");
    } else {
      const value = raw.publisher as Record<string, unknown>;
      const id = value.id;
      const key = value.key;
      if (id !== undefined && (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/u.test(id))) {
        fail("publisher.id", "a lower-case publisher id");
      }
      if (typeof key !== "string" || key.length === 0) {
        fail("publisher.key", "a base64 Ed25519 public key");
      }
      publisher = {
        ...(typeof id === "string" ? { id } : {}),
        key: typeof key === "string" ? key : "",
      };
    }
  }

  // S4.4: `network` is an exact-origin allowlist. A declared capability with no
  // list would be permission to reach anything, so an empty list is refused here
  // and the policy check refuses the pair as well.
  let network: MiniappNetwork | undefined;
  if (raw.network !== undefined) {
    if (typeof raw.network !== "object" || raw.network === null) {
      fail("network", "an object with a non-empty allow list");
    } else {
      const value = raw.network as Record<string, unknown>;
      const allow: string[] = [];
      if (!Array.isArray(value.allow)) {
        fail("network.allow", "a non-empty array of origins");
      } else {
        const seen = new Set<string>();
        value.allow.forEach((candidate, index) => {
          if (typeof candidate !== "string" || !NETWORK_ORIGIN.test(candidate)) {
            fail(
              `network.allow.${index}`,
              "an https:// or wss:// origin with no wildcard, path or fragment",
            );
            return;
          }
          if (seen.has(candidate)) {
            fail(`network.allow.${index}`, `duplicate ${candidate}`);
            return;
          }
          seen.add(candidate);
          allow.push(candidate);
        });
        if (allow.length === 0) fail("network.allow", "at least one origin");
      }
      network = { allow };
    }
  }

  // Superapp kinds are opaque (S3.5). A kind this build has never heard of is still a
  // valid declaration; only the shape is checked, because rejecting it here would
  // make the miniapp uninstallable on every superapp.
  const platforms: string[] = [];
  if (raw.platforms !== undefined) {
    if (!Array.isArray(raw.platforms)) {
      fail("platforms", "an array of superapp kinds");
    } else {
      const seen = new Set<string>();
      raw.platforms.forEach((candidate, index) => {
        if (typeof candidate !== "string" || !PLATFORM_KIND.test(candidate)) {
          fail(`platforms.${index}`, "a lower-case superapp kind");
          return;
        }
        if (seen.has(candidate)) {
          fail(`platforms.${index}`, `duplicate ${candidate}`);
          return;
        }
        seen.add(candidate);
        platforms.push(candidate);
      });
      if (platforms.length === 0) fail("platforms", "at least one superapp kind");
    }
  }

  // The widgets a miniapp declares are the same descriptors a desktop app puts in
  // `suite.app.json`, validated by the same contract, so a superapp renders both without a
  // second shape. Empty is the ordinary case and is left out of the canonical bytes.
  const widgets: SuiteWidget[] = [];
  if (raw.widgets !== undefined) {
    const parsed = parseWith(suiteWidgetsSchema, raw.widgets);
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        fail(`widgets.${issue.path}`, issue.message);
      }
    } else {
      widgets.push(...parsed.value);
    }
  }

  // The entry has to match the mode: an isolated miniapp owns a page, a shared miniapp is a module
  // imported into one. Getting this wrong produces a blank frame or an import of an HTML
  // file, neither of which names the mistake.
  if (isolation === "isolated" && !entry.endsWith(".html")) {
    fail("entry", "an isolated miniapp's entry is an HTML document");
  }
  if (isolation === "shared" && entry.endsWith(".html")) {
    fail("entry", 'a shared miniapp\'s entry is a module; declare isolation "isolated" for a page');
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      // The validator rebuilds the fields it understands and keeps the rest of
      // the manifest as written. A signature covers the whole document — the
      // description, optional capabilities, documents and contributions a
      // desktop build signed — so dropping them here would make the same
      // artifact verify on one superapp and fail on the other.
      ...raw,
      format: MINIAPP_FORMAT,
      id,
      name,
      version,
      ...(publisher === undefined ? {} : { publisher }),
      ...(raw.ring === undefined ? {} : { ring: raw.ring as MiniappRing }),
      entry,
      contractVersion,
      ...(raw.minSuperapp === undefined ? {} : { minSuperapp: raw.minSuperapp as number }),
      ...(raw.minimumSuperappVersion === undefined
        ? {}
        : { minimumSuperappVersion: raw.minimumSuperappVersion as number }),
      independent,
      isolation,
      capabilities,
      ...(raw.optionalCapabilities === undefined ? {} : { optionalCapabilities }),
      ...(network === undefined ? {} : { network }),
      ...(platforms.length > 0 ? { platforms } : {}),
      files,
      ...(widgets.length > 0 ? { widgets } : {}),
      signature,
    },
  };
}

/**
 * The exact bytes a signature covers.
 *
 * The canonical field order, sort and nested-object rules live in `@suite/miniapp`,
 * the package the build scripts sign with. A second implementation here was how
 * a Go-only build could verify an artifact the desktop signed and the shared
 * one could not: the two agreed on the fields they both knew and silently
 * disagreed about `description`, `optionalCapabilities`, `documents` and
 * `contributions`. One implementation is the fix.
 */
export function canonicalManifestBytes(manifest: MiniappManifestCore): Uint8Array {
  return canonicalMiniappManifestBytes(manifest as unknown as SharedMiniappManifestCore);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function sha256Hex(bytes: Uint8Array): Promise<string> {
  return crypto.subtle
    .digest("SHA-256", bytes as BufferSource)
    .then((digest) =>
      [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
    );
}

/**
 * Does this manifest carry a signature from the key we pinned?
 *
 * `publicKey` is raw 32-byte Ed25519, base64. An import or a signature that cannot be
 * parsed is `false`, never an exception: a malformed miniapp is a rejected miniapp, not a crash.
 */
export async function verifyMiniappSignature(
  manifest: MiniappManifest,
  publicKeyBase64: string,
): Promise<boolean> {
  try {
    return nobleVerify(
      base64ToBytes(manifest.signature),
      canonicalManifestBytes(manifest),
      base64ToBytes(publicKeyBase64),
    );
  } catch {
    return false;
  }
}

/**
 * The one version order a miniapp has.
 *
 * Semver precedence, so `1.10.0` is newer than `1.9.0`: sorting version directory names as
 * strings would make a phone keep the older one active. The desktop superapp and Go must choose the
 * same active version from the same layout, or one install on two superapps is two products.
 *
 * A prerelease is lower than its release (`2.0.0-rc.1` < `2.0.0`), and identifiers compare
 * numerically when both are digits and by code unit otherwise. A malformed version throws rather
 * than sorting somewhere arbitrary: every caller here parsed the version first.
 */
export function compareMiniappVersions(left: string, right: string): number {
  const a = parseMiniappVersion(left);
  const b = parseMiniappVersion(right);
  if (a === null || b === null) {
    throw new TypeError(`Not a miniapp version: ${a === null ? left : right}`);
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

interface ParsedMiniappVersion {
  readonly core: readonly [bigint, bigint, bigint];
  readonly prerelease: readonly string[];
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u;
const NUMERIC = /^\d+$/u;

function parseMiniappVersion(value: string): ParsedMiniappVersion | null {
  const match = VERSION.exec(value);
  if (match === null) return null;
  const major = match[1];
  const minor = match[2];
  const patch = match[3];
  if (major === undefined || minor === undefined || patch === undefined) return null;
  return {
    core: [BigInt(major), BigInt(minor), BigInt(patch)],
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
    // A shorter set of otherwise equal identifiers has lower precedence.
    if (a === undefined) return -1;
    if (b === undefined) return 1;

    const aNumeric = NUMERIC.test(a);
    const bNumeric = NUMERIC.test(b);
    if (aNumeric && bNumeric) {
      const leftNumber = BigInt(a);
      const rightNumber = BigInt(b);
      if (leftNumber < rightNumber) return -1;
      if (leftNumber > rightNumber) return 1;
      continue;
    }
    if (aNumeric) return -1;
    if (bNumeric) return 1;
    if (a < b) return -1;
    if (a > b) return 1;
  }
  return 0;
}

export interface MiniappFileMismatch {
  readonly path: string;
  readonly reason: "missing" | "hash" | "size";
}

/**
 * Do the bytes on disk match the files the manifest lists?
 *
 * `read` returns the file's bytes, or `null` when it is not there. The size is checked
 * before the hash because it is free, and a size mismatch means the hash cannot match.
 */
export async function verifyMiniappFiles(
  manifest: MiniappManifest,
  read: (path: string) => Promise<Uint8Array | null>,
): Promise<readonly MiniappFileMismatch[]> {
  const mismatches: MiniappFileMismatch[] = [];
  for (const file of manifest.files) {
    const bytes = await read(file.path);
    if (bytes === null) {
      mismatches.push({ path: file.path, reason: "missing" });
      continue;
    }
    if (bytes.byteLength !== file.bytes) {
      mismatches.push({ path: file.path, reason: "size" });
      continue;
    }
    if ((await sha256Hex(bytes)) !== file.sha256) {
      mismatches.push({ path: file.path, reason: "hash" });
    }
  }
  return mismatches;
}

/**
 * Can this superapp run this miniapp?
 *
 * Mirrors the desktop's `manifestFitsHub`: a miniapp built for a newer contract is refused
 * with a sentence a person can act on, rather than failing at the first missing superapp method.
 */
export type SuperappFit =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "contract" | "superapp" | "ring";
      readonly message: string;
    };

/**
 * May this miniapp make this request?
 *
 * `ready` and `theme` are always allowed: a miniapp that cannot ask what it is or how it looks
 * cannot render at all, and neither reveals anything the miniapp does not already have.
 */
export function miniappAllows(manifest: MiniappManifest, capability: MiniappCapability): boolean {
  return manifest.capabilities.includes(capability);
}

/**
 * Does this document forbid itself the network?
 *
 * `network` used to be described here as advisory, on the grounds that the superapp cannot stop a
 * same-origin miniapp from calling `fetch`. That was wrong in one specific and useful way: a miniapp's
 * **own** Content-Security-Policy is enforced by the browser for that document, whatever origin it
 * shares. So the superapp cannot block the request, but it can refuse to install a miniapp that has not
 * blocked it for itself — and because every file in a miniapp is hash-verified against the manifest,
 * what was checked at install is what runs later.
 *
 * Two directives are required, not one:
 *
 * - `connect-src 'none'` **or** `connect-src 'self'` — the first closes every fetch channel; the
 *   second is what a miniapp with WebAssembly actually needs, because wasm-bindgen loads its `.wasm`
 *   with `fetch()` and that request is same-origin. `'self'` cannot reach a remote origin, so the
 *   exfiltration channel that matters stays closed. **Measured:** `'none'` produces a blank frame
 *   for a miniapp that uses Loro, which is how this distinction was found.
 * - `default-src 'self'` (or `'none'`) — because `img-src`, `script-src` and the rest fall back to
 *   it. Without this, `<img src="https://elsewhere/?d=…">` is an exfiltration channel that
 *   `connect-src` does not close.
 *
 * Only a literal `'self'` or `'none'` is accepted for `default-src`. A policy naming any origin,
 * scheme or wildcard is refused rather than interpreted: the point is a rule a person can audit in
 * one line, not a CSP parser.
 *
 * The `content` attribute must be double-quoted, because a single-quoted one cannot contain
 * `'self'` — HTML would end the attribute at the first inner quote. Entities are not decoded, so a
 * templating system that writes `&#39;self&#39;` produces a policy this refuses, loudly, rather
 * than one it misreads.
 */
export function miniappDocumentSealsNetwork(html: string): boolean {
  const policies = [...html.matchAll(/<meta\b[^>]*>/giu)]
    .filter((match) => /http-equiv\s*=\s*["']?content-security-policy["']?/iu.test(match[0]))
    .map((match) => /content\s*=\s*("([^"]*)"|'([^']*)')/iu.exec(match[0]))
    .flatMap((match) => (match === null ? [] : [match[2] ?? match[3] ?? ""]));

  return policies.some((policy) => {
    const directives = new Map<string, string>();
    for (const part of policy.split(";")) {
      const [name, ...values] = part.trim().split(/\s+/u);
      if (name === undefined || name.length === 0) continue;
      directives.set(name.toLowerCase(), values.join(" ").toLowerCase());
    }
    const connect = directives.get("connect-src") ?? "";
    const fallback = directives.get("default-src") ?? "";
    const sealedFallback = fallback === "'self'" || fallback === "'none'";
    const sealedConnect = connect === "'none'" || connect === "'self'";
    return sealedFallback && sealedConnect;
  });
}

export type NetworkPolicyCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

/** The exact origins a miniapp may reach. Empty when it does not declare `network`. */
export function networkAllowlist(
  manifest: Pick<MiniappManifestCore, "network" | "capabilities">,
): readonly string[] {
  if (!manifest.capabilities.includes("network")) return [];
  return manifest.network?.allow ?? [];
}

/** The `connect-src` value the superapp derives from a miniapp's allowlist (S4.4). */
export function connectSrcPolicy(allow: readonly string[]): string {
  return ["connect-src", ...allow].join(" ");
}

/**
 * Does this miniapp honour the network rule it declared?
 *
 * Two answers matter. A miniapp that declares `network` must carry a non-empty
 * exact-origin allowlist; without one the declaration would mean "reach
 * anything" and the install is refused. A miniapp that does not declare it has to
 * prove it cannot reach the network, because the alternative is a capability
 * model where one of the words means nothing.
 */
export function checkNetworkPolicy(
  manifest: MiniappManifest,
  files: Readonly<Record<string, Uint8Array>>,
): NetworkPolicyCheck {
  if (miniappAllows(manifest, "network")) {
    const allow = networkAllowlist(manifest);
    if (allow.length === 0) {
      return {
        ok: false,
        message:
          `${manifest.name} declares the "network" capability but carries no network.allow list. ` +
          "S4.4 makes network an exact-origin allowlist, so an empty list is refused rather than " +
          "read as permission to reach anything.",
      };
    }
    return { ok: true };
  }

  const entry = files[manifest.entry];
  if (entry === undefined) {
    return { ok: false, message: `${manifest.entry} is not in this miniapp` };
  }
  if (!miniappDocumentSealsNetwork(new TextDecoder().decode(entry))) {
    return {
      ok: false,
      message:
        `${manifest.name} does not declare the "network" capability, so ${manifest.entry} must ` +
        `carry <meta http-equiv="Content-Security-Policy"> with default-src 'self' and ` +
        `connect-src 'none' (or 'self' when it loads its own WebAssembly). Declare the capability ` +
        "instead if the miniapp really needs the network.",
    };
  }
  return { ok: true };
}

/** The ring a manifest declares, with an absent value meaning `stable`. */
export function miniappRing(manifest: Pick<MiniappManifestCore, "ring">): MiniappRing {
  return manifest.ring ?? DEFAULT_MINIAPP_RING;
}

/** The superapp floor a manifest declares, under either spelling. */
export function miniappMinimumSuperapp(
  manifest: Pick<MiniappManifestCore, "minSuperapp" | "minimumSuperappVersion">,
): number | undefined {
  return manifest.minSuperapp ?? manifest.minimumSuperappVersion;
}

export interface SuperappContract {
  readonly contractVersion: number;
  readonly superappVersion: number;
  /**
   * The rings this superapp offers. Absent means `stable` alone (S12.10); preview is
   * added only by an explicit superapp setting, never by a miniapp.
   */
  readonly rings?: readonly MiniappRing[];
}

export function miniappFitsSuperapp(
  manifest: MiniappManifest,
  superapp: SuperappContract,
): SuperappFit {
  if (manifest.contractVersion > superapp.contractVersion) {
    return {
      ok: false,
      reason: "contract",
      message: `${manifest.name} needs a newer version of Suite Go. Update the app to open it.`,
    };
  }
  const minimumSuperapp = miniappMinimumSuperapp(manifest);
  if (minimumSuperapp !== undefined && superapp.superappVersion < minimumSuperapp) {
    return {
      ok: false,
      reason: "superapp",
      message: `${manifest.name} needs Suite Go ${minimumSuperapp} or later; this superapp is ${superapp.superappVersion}.`,
    };
  }
  const ring = miniappRing(manifest);
  const offered = superapp.rings ?? [DEFAULT_MINIAPP_RING];
  if (!offered.includes(ring)) {
    return {
      ok: false,
      reason: "ring",
      message: `${manifest.name} is a ${ring} ring miniapp; Suite Go offers ${offered.join(" and ") || "no ring"}.`,
    };
  }
  return { ok: true };
}
