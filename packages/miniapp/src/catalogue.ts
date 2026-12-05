import { Schema } from "effect";
import { canonicalJsonValue, compareCodeUnits, findDuplicateJsonKey } from "./canonical.js";
import { MINIAPP_CAPABILITIES, type MiniappCapability } from "./capabilities.js";
import { parseWith } from "./contracts/parse.js";
import {
  DEFAULT_MINIAPP_RING,
  isSafeMiniappId,
  isSafeMiniappVersion,
  isSha256Hex,
  MINIAPP_RINGS,
  type MiniappRing,
} from "./manifest.js";
import { isSafeMiniappPlatform } from "./platforms.js";
import { publicKeyFromSecret, sha256Hex, signBytes, verifyBytes } from "./signature.js";
import { isPublisherKey, isSafePublisherId } from "./trust.js";

/**
 * The catalogue index (S12.2).
 *
 * A catalogue is an optional list of signed miniapps. The index is a separate
 * trust root from a miniapp: it is signed by **operator** keys, the people who
 * decide what the catalogue offers, and never by a miniapp publisher key. A superapp
 * that holds no operator key can still install a side-loaded miniapp (S12.1); it
 * just has no catalogue.
 *
 * The index is a versioned JSON document. Its canonical bytes follow the same
 * S3.3 rules as a manifest — fixed field order, absent optional fields omitted,
 * nested keys in code-unit order, arrays sorted where order is not authored —
 * rather than a second encoding. `signatures` is excluded, exactly as a
 * manifest's `signature` is.
 *
 * Rollback is refused by construction: `sequence` must not decrease (an equal
 * sequence is the index this superapp already trusts, accepted only when its digest
 * matches; the same sequence with different bytes is an equivocation and is
 * refused), `previous` names the digest of the canonical bytes of the index the
 * publisher replaced, and an index whose `expires` has passed is refused. The
 * superapp does not require `previous` to equal its own head, because it may have
 * missed publications; the signature and the increasing sequence carry the
 * trust, and `previous` is the audit link.
 * `threshold` is inside the signed bytes, so an attacker cannot lower the number
 * of operator signatures a superapp needs.
 */

export const MINIAPP_INDEX_FORMAT = "suite.catalogue";
/**
 * The index version this superapp writes. A superapp still reads version 1, whose entries
 * carry the archive fields at the top level and no ring, as miniapp contract 1.
 */
export const MINIAPP_INDEX_VERSION = 2;
export const MINIAPP_INDEX_VERSIONS = [1, 2] as const;
export type MiniappIndexVersion = (typeof MINIAPP_INDEX_VERSIONS)[number];

/**
 * The key a v2 index uses for the superapp floor.
 *
 * An index published before the superapp/miniapp rename carries the floor as
 * `minHost`. It is read as the same fact, but the canonical bytes keep the
 * spelling the document used: keys are sorted, so renaming one produces
 * different bytes and would break the operator signature. A parse records which
 * spelling it saw, and canonicalisation writes that one back.
 */
export const MINIAPP_INDEX_FLOOR_SPELLINGS = ["minSuperapp", "minHost"] as const;
export type MiniappIndexFloorSpelling = (typeof MINIAPP_INDEX_FLOOR_SPELLINGS)[number];

/** A superapp refuses an index file larger than this before parsing it. */
export const MAX_INDEX_BYTES = 2 * 1024 * 1024;
export const MAX_INDEX_ENTRIES = 2048;
export const MAX_INDEX_SIGNATURES = 16;

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/u;

function isIsoTimestamp(value: string): boolean {
  return ISO_TIMESTAMP.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * An archive URL the superapp may fetch: HTTPS, absolute, with no credentials and no
 * fragment. A query is allowed because object stores sometimes carry one; a
 * fragment is not, because it never reaches a server.
 */
export function isSafeArchiveUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname.length > 0 &&
    url.username === "" &&
    url.password === "" &&
    url.hash === ""
  );
}

/** Where a `.suiteminiapp` is and what it hashes to (S12.9). */
export interface MiniappIndexArchive {
  /** An absolute HTTPS URL for the `.suiteminiapp` archive. */
  readonly url: string;
  /** The archive's byte length. */
  readonly size: number;
  /** Lower-case hex SHA-256 of the archive bytes. */
  readonly sha256: string;
}

/**
 * What the catalogue says about one miniapp version.
 *
 * The shape is the v2 entry's, whichever index version it came from: a version 1
 * entry is normalised on read so a caller sees one entry type. A v1 entry has no
 * `ring`, `contractVersion` or manifest `signature` in its bytes, so reading it
 * yields `stable`, contract `1` and no signature, exactly what S12.9 says an
 * index written before the clause means.
 */
export interface MiniappIndexEntry {
  /** The miniapp id, the same one its manifest carries. */
  readonly id: string;
  /** One line for the catalogue, copied from the manifest. */
  readonly name: string;
  /** The publisher id whose key signed the miniapp. */
  readonly publisher: string;
  readonly version: string;
  /** The miniapp's effective ring; an index v1 entry is `stable`. */
  readonly ring: MiniappRing;
  /** The effective miniapp contract; an index v1 entry is contract `1`. */
  readonly contractVersion: number;
  /** The effective superapp floor, absent when the manifest declares none. */
  readonly minSuperapp?: number;
  readonly description?: string;
  readonly capabilities: readonly MiniappCapability[];
  /**
   * The superapp kinds the manifest declared, so a catalogue row can judge platform
   * fit before downloading the archive. Absent on an index written before the
   * field existed; the superapp then reports the row as unknown, never universal.
   */
  readonly platforms?: readonly string[];
  /** Where the archive is and what it hashes to. */
  readonly archive: MiniappIndexArchive;
  /**
   * The manifest's Ed25519 signature, standard base64, so a superapp can compare the
   * entry with the archive it unpacked (S12.7). Absent on a v1 entry.
   */
  readonly signature?: string;
}

/** One operator's Ed25519 signature over the canonical index bytes. */
export interface MiniappIndexSignature {
  /** Standard base64 of the operator's 32-byte public key. */
  readonly key: string;
  /** Standard base64 of the 64-byte signature. */
  readonly signature: string;
}

/** The signed part of an index. `signatures` is added after signing. */
export interface MiniappIndexCore {
  readonly format: typeof MINIAPP_INDEX_FORMAT;
  /** The index format version, not the catalogue's contents. */
  readonly version: MiniappIndexVersion;
  /** Increases by at least one with every published index. */
  readonly sequence: number;
  /** When this index was generated, as an ISO 8601 timestamp. */
  readonly generatedAt: string;
  /** The digest of the index this one replaces; absent only on sequence 1. */
  readonly previous?: string;
  /** After this instant the superapp refuses the index. */
  readonly expires: string;
  /** How many distinct operator signatures must verify. */
  readonly threshold: number;
  readonly entries: readonly MiniappIndexEntry[];
}

export interface MiniappIndex extends MiniappIndexCore {
  readonly signatures: readonly MiniappIndexSignature[];
}

export interface MiniappIndexIssue {
  readonly path: string;
  readonly message: string;
}

export type MiniappIndexParse =
  | {
      readonly ok: true;
      readonly value: MiniappIndex;
      /**
       * The floor key the document used. Canonicalisation writes this spelling
       * back, so a signature over an index published before the rename still
       * verifies; a current document parses as `minSuperapp`.
       */
      readonly floorSpelling: MiniappIndexFloorSpelling;
    }
  | { readonly ok: false; readonly issues: readonly MiniappIndexIssue[] };

/** Standard base64 of a 64-byte Ed25519 signature, the manifest signature a v2 entry copies. */
const MINIAPP_SIGNATURE = /^[A-Za-z0-9+/]{86}==$/u;

const entryBaseShape = {
  id: Schema.String.check(
    Schema.makeFilter((value) => (isSafeMiniappId(value) ? undefined : "a lower-case miniapp id")),
  ),
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  publisher: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafePublisherId(value) ? undefined : "a lower-case publisher id",
    ),
  ),
  version: Schema.String.check(
    Schema.makeFilter((value) => (isSafeMiniappVersion(value) ? undefined : "a semver version")),
  ),
  description: Schema.optional(Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200))),
  capabilities: Schema.Array(Schema.Literals(MINIAPP_CAPABILITIES)).check(
    Schema.makeFilter((items) => (unique(items) ? undefined : "duplicate capability")),
  ),
  platforms: Schema.optional(
    Schema.Array(
      Schema.String.check(
        Schema.makeFilter((value) =>
          isSafeMiniappPlatform(value) ? undefined : "a lower-case superapp kind",
        ),
      ),
    )
      .check(Schema.isMinLength(1))
      .check(Schema.makeFilter((items) => (unique(items) ? undefined : "duplicate platform"))),
  ),
};

/** A version 1 entry: the archive fields at the top level and no ring (S12.9). */
const entryV1Schema = Schema.Struct({
  ...entryBaseShape,
  size: Schema.Natural,
  sha256: Schema.String.check(
    Schema.makeFilter((value) => (isSha256Hex(value) ? undefined : "a lower-case hex SHA-256")),
  ),
  url: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeArchiveUrl(value) ? undefined : "an absolute HTTPS archive URL",
    ),
  ),
});

const archiveSchema = Schema.Struct({
  url: Schema.String.check(
    Schema.makeFilter((value) =>
      isSafeArchiveUrl(value) ? undefined : "an absolute HTTPS archive URL",
    ),
  ),
  size: Schema.Natural,
  sha256: Schema.String.check(
    Schema.makeFilter((value) => (isSha256Hex(value) ? undefined : "a lower-case hex SHA-256")),
  ),
});

/** A version 2 entry: the grouped archive, effective ring and contract, and the manifest signature. */
const entryV2Schema = Schema.Struct({
  ...entryBaseShape,
  ring: Schema.Literals(MINIAPP_RINGS),
  contractVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  minSuperapp: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
  /**
   * The floor under its pre-rename spelling. An index published before the
   * superapp/miniapp rename carries `minHost`; it is read as the same fact and
   * canonicalised under the key the document used, because a rename changes the
   * sorted bytes and would break the operator signature.
   */
  minHost: Schema.optional(Schema.Int.check(Schema.isGreaterThan(0))),
  archive: archiveSchema,
  signature: Schema.String.check(
    Schema.isPattern(MINIAPP_SIGNATURE, { message: "a 64-byte base64 Ed25519 signature" }),
  ),
});

const signatureSchema = Schema.Struct({
  key: Schema.String.check(
    Schema.makeFilter((value) =>
      isPublisherKey(value) ? undefined : "a 32-byte base64 Ed25519 public key",
    ),
  ),
  signature: Schema.String.check(Schema.isMinLength(1)),
});

function unique<T>(items: readonly T[]): boolean {
  return new Set(items).size === items.length;
}

const indexRules = Schema.makeFilter(
  (value: {
    readonly entries: ReadonlyArray<{
      readonly id: string;
      readonly version: string;
      readonly minSuperapp?: number | undefined;
      readonly minHost?: number | undefined;
    }>;
    readonly signatures: ReadonlyArray<{ readonly key: string }>;
    readonly threshold: number;
    readonly expires: string;
    readonly generatedAt: string;
    readonly sequence: number;
    readonly previous?: string | undefined;
  }) => {
    const issues: Array<{ readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }> = [];
    const versions = new Set<string>();
    let sawSuperapp = false;
    let sawHost = false;
    value.entries.forEach((entry, index) => {
      const key = `${entry.id}@${entry.version}`;
      if (versions.has(key)) {
        issues.push({ path: ["entries", index, "version"], issue: `duplicate entry ${key}` });
      }
      versions.add(key);

      // The floor has two spellings because the field was renamed; one entry may
      // carry one of them, never both, or a reader would have to choose which
      // value the signature covers.
      if (entry.minSuperapp !== undefined && entry.minHost !== undefined) {
        issues.push({
          path: ["entries", index, "minSuperapp"],
          issue:
            `minSuperapp (${entry.minSuperapp}) and minHost (${entry.minHost}) are the same ` +
            "superapp floor; carry one spelling, not both",
        });
      }
      if (entry.minSuperapp !== undefined) sawSuperapp = true;
      if (entry.minHost !== undefined) sawHost = true;
    });
    // One index records one spelling: the canonical bytes write the same key for
    // every entry, so a document that mixes them could not round-trip.
    if (sawSuperapp && sawHost) {
      issues.push({
        path: ["entries"],
        issue: "one index may not mix the minSuperapp and minHost spellings across entries",
      });
    }

    const keys = new Set<string>();
    value.signatures.forEach((signature, index) => {
      if (keys.has(signature.key)) {
        issues.push({ path: ["signatures", index, "key"], issue: "duplicate operator key" });
      }
      keys.add(signature.key);
    });

    if (value.threshold > value.signatures.length) {
      issues.push({
        path: ["threshold"],
        issue: `threshold ${value.threshold} is higher than the ${value.signatures.length} signature(s) carried`,
      });
    }

    if (Date.parse(value.expires) <= Date.parse(value.generatedAt)) {
      issues.push({ path: ["expires"], issue: "must be later than generatedAt" });
    }

    if (value.sequence === 1 && value.previous !== undefined) {
      issues.push({ path: ["previous"], issue: "the first index has no predecessor" });
    }
    if (value.sequence > 1 && value.previous === undefined) {
      issues.push({
        path: ["previous"],
        issue: "a later index must name the digest it replaces",
      });
    }
    return issues;
  },
);

const indexV1Schema = Schema.Struct({
  format: Schema.Literal(MINIAPP_INDEX_FORMAT),
  version: Schema.Literal(1),
  sequence: Schema.Int.check(
    Schema.isGreaterThan(0),
    Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
  ),
  generatedAt: Schema.String.check(
    Schema.makeFilter((value) => (isIsoTimestamp(value) ? undefined : "an ISO 8601 timestamp")),
  ),
  previous: Schema.optional(
    Schema.String.check(
      Schema.makeFilter((value) => (isSha256Hex(value) ? undefined : "a lower-case hex SHA-256")),
    ),
  ),
  expires: Schema.String.check(
    Schema.makeFilter((value) => (isIsoTimestamp(value) ? undefined : "an ISO 8601 timestamp")),
  ),
  threshold: Schema.Int.check(Schema.isGreaterThan(0)),
  entries: Schema.Array(entryV1Schema).check(Schema.isMaxLength(MAX_INDEX_ENTRIES)),
  signatures: Schema.Array(signatureSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MAX_INDEX_SIGNATURES),
  ),
}).check(indexRules);

const indexV2Schema = Schema.Struct({
  format: Schema.Literal(MINIAPP_INDEX_FORMAT),
  version: Schema.Literal(2),
  sequence: Schema.Int.check(
    Schema.isGreaterThan(0),
    Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
  ),
  generatedAt: Schema.String.check(
    Schema.makeFilter((value) => (isIsoTimestamp(value) ? undefined : "an ISO 8601 timestamp")),
  ),
  previous: Schema.optional(
    Schema.String.check(
      Schema.makeFilter((value) => (isSha256Hex(value) ? undefined : "a lower-case hex SHA-256")),
    ),
  ),
  expires: Schema.String.check(
    Schema.makeFilter((value) => (isIsoTimestamp(value) ? undefined : "an ISO 8601 timestamp")),
  ),
  threshold: Schema.Int.check(Schema.isGreaterThan(0)),
  entries: Schema.Array(entryV2Schema).check(Schema.isMaxLength(MAX_INDEX_ENTRIES)),
  signatures: Schema.Array(signatureSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MAX_INDEX_SIGNATURES),
  ),
}).check(indexRules);

type RawMiniappIndex = typeof indexV1Schema.Type | typeof indexV2Schema.Type;

/**
 * Put a parsed index into the one entry shape callers see.
 *
 * A version 1 index is read as contract 1 and `stable`, with its top-level
 * archive fields grouped. Its bytes are untouched: `canonicalMiniappIndexBytes`
 * still writes the v1 shape for it, so the signature an older index carries
 * keeps verifying.
 */
function normaliseIndex(value: RawMiniappIndex): MiniappIndex {
  const head = {
    format: value.format,
    version: value.version,
    sequence: value.sequence,
    generatedAt: value.generatedAt,
    ...(value.previous === undefined ? {} : { previous: value.previous }),
    expires: value.expires,
    threshold: value.threshold,
    signatures: value.signatures,
  };

  if (value.version === 2) {
    return {
      ...head,
      entries: value.entries.map((entry) => {
        // `minHost` is the same floor under its pre-rename spelling. The parser
        // already refused an entry that carries both, so one of these is present.
        const floor = entry.minSuperapp ?? entry.minHost;
        return {
          id: entry.id,
          name: entry.name,
          publisher: entry.publisher,
          version: entry.version,
          ring: entry.ring,
          contractVersion: entry.contractVersion,
          ...(floor === undefined ? {} : { minSuperapp: floor }),
          ...(entry.description === undefined ? {} : { description: entry.description }),
          capabilities: entry.capabilities,
          ...(entry.platforms === undefined ? {} : { platforms: entry.platforms }),
          archive: entry.archive,
          signature: entry.signature,
        };
      }),
    };
  }

  return {
    ...head,
    entries: value.entries.map((entry) => ({
      id: entry.id,
      name: entry.name,
      publisher: entry.publisher,
      version: entry.version,
      ring: DEFAULT_MINIAPP_RING,
      contractVersion: 1,
      ...(entry.description === undefined ? {} : { description: entry.description }),
      capabilities: entry.capabilities,
      ...(entry.platforms === undefined ? {} : { platforms: entry.platforms }),
      archive: { url: entry.url, size: entry.size, sha256: entry.sha256 },
    })),
  };
}

/**
 * The floor key a raw v2 document used.
 *
 * `minSuperapp` is the current spelling and the default; a document that carries
 * `minHost` is one published before the rename. The parser refuses a document
 * that mixes the two, so a single answer covers the whole index.
 */
function floorSpellingOf(value: RawMiniappIndex): MiniappIndexFloorSpelling {
  if (value.version !== 2) return "minSuperapp";
  return value.entries.some((entry) => entry.minHost !== undefined) ? "minHost" : "minSuperapp";
}

export function parseMiniappIndex(value: unknown): MiniappIndexParse {
  // Choose the member by the version discriminator before decoding, so a bad
  // field reports the path it sits at rather than the union's shape as a whole.
  const version =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>).version
      : undefined;
  if (version !== 1 && version !== 2) {
    return {
      ok: false,
      issues: [{ path: "version", message: "expected a catalogue index version of 1 or 2" }],
    };
  }
  const parsed = parseWith(version === 1 ? indexV1Schema : indexV2Schema, value);
  if (!parsed.ok) return { ok: false, issues: parsed.issues };
  return {
    ok: true,
    value: normaliseIndex(parsed.value),
    floorSpelling: floorSpellingOf(parsed.value),
  };
}

/**
 * Parse `index.json` text, refusing an oversized file and a duplicate key
 * before `JSON.parse` can keep the last one.
 */
export function parseMiniappIndexJson(text: string): MiniappIndexParse {
  if (new TextEncoder().encode(text).byteLength > MAX_INDEX_BYTES) {
    return {
      ok: false,
      issues: [{ path: "", message: `the index is larger than ${MAX_INDEX_BYTES} bytes` }],
    };
  }

  const duplicate = findDuplicateJsonKey(text);
  if (duplicate !== null) {
    return {
      ok: false,
      issues: [
        {
          path: duplicate.path,
          message: `duplicate key ${JSON.stringify(duplicate.key)}`,
        },
      ],
    };
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      issues: [
        {
          path: "",
          message: error instanceof Error ? error.message : "not valid JSON",
        },
      ],
    };
  }
  return parseMiniappIndex(value);
}

/** The entry order the catalogue is signed and written in: id, then version, then publisher. */
export function compareMiniappIndexEntries(
  left: MiniappIndexEntry,
  right: MiniappIndexEntry,
): number {
  return (
    compareCodeUnits(left.id, right.id) ||
    compareCodeUnits(left.version, right.version) ||
    compareCodeUnits(left.publisher, right.publisher)
  );
}

const INDEX_FIELD_ORDER: readonly (keyof MiniappIndexCore)[] = [
  "format",
  "version",
  "sequence",
  "generatedAt",
  "previous",
  "expires",
  "threshold",
  "entries",
];

/**
 * The exact bytes an operator signature covers.
 *
 * The field order is the schema's, minus `signatures`, and an absent `previous`
 * contributes no key. Entries are sorted by id and version; each entry's keys are
 * put in code-unit order and its capabilities are deduplicated and sorted. No
 * `null` holes, no whitespace.
 *
 * `floorSpelling` names the key the superapp floor is written under. A current
 * document uses `minSuperapp`; an index published before the rename carries
 * `minHost`, and renaming the key would change the sorted bytes and break its
 * operator signature, so the spelling a parse recorded is written back.
 */
export function canonicalMiniappIndexBytes(
  index: MiniappIndexCore,
  floorSpelling: MiniappIndexFloorSpelling = "minSuperapp",
): Uint8Array {
  const canonical: Record<string, unknown> = {};
  for (const field of INDEX_FIELD_ORDER) {
    const value = index[field];
    if (value === undefined) continue;

    if (field === "entries") {
      canonical.entries = [...index.entries]
        .sort(compareMiniappIndexEntries)
        .map((entry) => canonicalEntry(entry, index.version, floorSpelling));
    } else {
      canonical[field] = value;
    }
  }
  return new TextEncoder().encode(JSON.stringify(canonical));
}

/**
 * The entry as the index version writes it.
 *
 * A version 1 index keeps the flat archive fields its signature covers; a
 * version 2 index writes the grouped archive plus the effective ring, contract
 * and manifest signature.
 */
function canonicalEntry(
  entry: MiniappIndexEntry,
  version: MiniappIndexVersion,
  floorSpelling: MiniappIndexFloorSpelling,
): Record<string, unknown> {
  const capabilities = [...new Set(entry.capabilities)].sort(compareCodeUnits);

  if (version === 1) {
    const canonical: Record<string, unknown> = {
      id: entry.id,
      name: entry.name,
      publisher: entry.publisher,
      version: entry.version,
      capabilities,
      size: entry.archive.size,
      sha256: entry.archive.sha256,
      url: entry.archive.url,
    };
    if (entry.description !== undefined) canonical.description = entry.description;
    if (entry.platforms !== undefined) {
      canonical.platforms = [...new Set(entry.platforms)].sort(compareCodeUnits);
    }
    return canonicalJsonValue(canonical) as Record<string, unknown>;
  }

  const { minSuperapp, ...rest } = entry;
  // Build the floor under the spelling this document used before sorting, so it
  // lands in code-unit order with every other key.
  const canonical = canonicalJsonValue(
    minSuperapp === undefined ? rest : { ...rest, [floorSpelling]: minSuperapp },
  ) as Record<string, unknown>;
  canonical.capabilities = capabilities;
  if (entry.platforms !== undefined) {
    canonical.platforms = [...new Set(entry.platforms)].sort(compareCodeUnits);
  }
  return canonical;
}

/** The digest a later index names in `previous`. */
export async function miniappIndexDigest(
  index: MiniappIndexCore,
  floorSpelling: MiniappIndexFloorSpelling = "minSuperapp",
): Promise<string> {
  return sha256Hex(canonicalMiniappIndexBytes(index, floorSpelling));
}

/**
 * Sign an index core with one or more operator keys.
 *
 * The public half is derived from each secret, so a signature's `key` always
 * matches the key that made it. Two secrets that derive the same public key are
 * refused: they would not raise the count a threshold measures.
 */
export function signMiniappIndex(
  core: MiniappIndexCore,
  secretKeys: readonly string[],
): MiniappIndex {
  if (secretKeys.length === 0) {
    throw new Error("A catalogue index needs at least one operator signing key.");
  }
  const bytes = canonicalMiniappIndexBytes(core);
  const signatures = secretKeys.map((secretKey) => ({
    key: publicKeyFromSecret(secretKey),
    signature: signBytes(bytes, secretKey),
  }));
  const keys = new Set(signatures.map((signature) => signature.key));
  if (keys.size !== signatures.length) {
    throw new Error("Two operator signing keys derive the same public key.");
  }
  return {
    ...core,
    signatures: signatures.sort((left, right) => compareCodeUnits(left.key, right.key)),
  };
}

/** The index this superapp currently trusts, for a rollback check. */
export interface MiniappIndexHead {
  readonly sequence: number;
  /** `miniappIndexDigest` of that index's canonical bytes. */
  readonly digest: string;
}

export interface MiniappIndexVerifyOptions {
  /**
   * The operator public keys this superapp pins. There is deliberately no default:
   * the miniapp's publisher key is a different trust root and never verifies an
   * index.
   */
  readonly operatorKeys: readonly string[];
  /** The verification time. Defaults to now. */
  readonly now?: Date;
  /** The trusted index this one replaces; omit on a first fetch. */
  readonly head?: MiniappIndexHead | null;
  /**
   * The floor key the document used, from `parseMiniappIndex`. Omit for an index
   * this superapp built itself, which writes `minSuperapp`; pass the parsed
   * spelling for a document published before the rename, whose bytes carry
   * `minHost`.
   */
  readonly floorSpelling?: MiniappIndexFloorSpelling;
}

export type MiniappIndexFailureReason =
  | "invalid"
  | "format"
  | "version"
  | "expired"
  | "rollback"
  | "chain"
  | "threshold"
  | "signature";

export type MiniappIndexVerification =
  | { readonly ok: true; readonly index: MiniappIndex; readonly digest: string }
  | {
      readonly ok: false;
      readonly reason: MiniappIndexFailureReason;
      readonly message: string;
    };

/**
 * Verify a parsed index against the superapp's operator keys and the index it
 * replaces.
 *
 * The checks are, in order: the format and version are the ones this superapp
 * implements, at least one operator signature is present and enough distinct
 * pinned keys verify, the index has not expired, and it moves the catalogue
 * forward from `head`. The returned digest is what the next index must name in
 * `previous`.
 */
export async function verifyMiniappIndex(
  index: MiniappIndex,
  options: MiniappIndexVerifyOptions,
): Promise<MiniappIndexVerification> {
  if (index.format !== MINIAPP_INDEX_FORMAT) {
    return {
      ok: false,
      reason: "format",
      message: `This is not a Suite catalogue index: format is ${JSON.stringify(index.format)}.`,
    };
  }
  if (!(MINIAPP_INDEX_VERSIONS as readonly number[]).includes(index.version)) {
    return {
      ok: false,
      reason: "version",
      message: `This index is format version ${index.version}; this superapp implements ${MINIAPP_INDEX_VERSIONS.join(" and ")}.`,
    };
  }

  const operatorKeys = new Set(options.operatorKeys.filter(isPublisherKey));
  if (operatorKeys.size === 0) {
    return {
      ok: false,
      reason: "threshold",
      message: "This superapp pins no operator key, so it cannot verify a catalogue index.",
    };
  }

  const bytes = canonicalMiniappIndexBytes(index, options.floorSpelling ?? "minSuperapp");
  const seen = new Set<string>();
  let verified = 0;
  for (const signature of index.signatures) {
    if (seen.has(signature.key)) {
      return {
        ok: false,
        reason: "signature",
        message: "The index carries two signatures from the same operator key.",
      };
    }
    seen.add(signature.key);
    if (!operatorKeys.has(signature.key)) continue;
    if (!verifyBytes(bytes, signature.signature, signature.key)) {
      return {
        ok: false,
        reason: "signature",
        message: "An operator signature over the index does not verify; the bytes were changed.",
      };
    }
    verified += 1;
  }

  if (index.threshold > index.signatures.length) {
    return {
      ok: false,
      reason: "threshold",
      message: `The index requires ${index.threshold} signatures but carries ${index.signatures.length}.`,
    };
  }
  if (verified < index.threshold) {
    return {
      ok: false,
      reason: "threshold",
      message: `The index carries ${verified} valid signature(s) from a pinned operator key; ${index.threshold} required.`,
    };
  }

  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime())) {
    return { ok: false, reason: "expired", message: "The verification time is not a valid date." };
  }
  if (!(Date.parse(index.expires) > now.getTime())) {
    return {
      ok: false,
      reason: "expired",
      message: `This index expired at ${index.expires}; a stale catalogue is refused.`,
    };
  }

  const head = options.head ?? null;
  const digest = await miniappIndexDigest(index, options.floorSpelling ?? "minSuperapp");
  if (head !== null) {
    if (!Number.isInteger(head.sequence) || head.sequence < 0 || !isSha256Hex(head.digest)) {
      return {
        ok: false,
        reason: "chain",
        message: "The trusted index head is malformed.",
      };
    }
    if (index.sequence < head.sequence) {
      return {
        ok: false,
        reason: "rollback",
        message: `This index is sequence ${index.sequence}; the trusted index is ${head.sequence}. A catalogue cannot move backwards.`,
      };
    }
    // The same sequence with the same bytes is the index this superapp already
    // trusts: a refetch on the next launch, not a replay. Refusing it would make
    // the catalogue work once and then fail until the publisher cut a new
    // sequence, which is exactly what a person sees when they reopen the app.
    if (index.sequence === head.sequence) {
      if (digest !== head.digest) {
        return {
          ok: false,
          reason: "chain",
          message:
            `This index reuses sequence ${index.sequence} with different content; ` +
            `the trusted index at that sequence is ${head.digest.slice(0, 12)}…. ` +
            "A catalogue cannot rewrite a sequence.",
        };
      }
      return { ok: true, index, digest };
    }
    // A higher sequence is accepted on its signature alone, even when the superapp
    // missed publications. `previous` links an index to the one its publisher
    // replaced, but the superapp may never have held that one: a catalogue is
    // published more often than a person opens the app, and requiring equality
    // with the superapp's head strands every client that skipped a publication
    // until its head is deleted by hand. Rollback stays refused by `sequence`;
    // rewriting a sequence stays refused above; `previous` remains in the
    // signed bytes as the audit link.
  }

  return { ok: true, index, digest };
}

/** Parse and verify index text in one call. */
export async function verifyMiniappIndexJson(
  text: string,
  options: MiniappIndexVerifyOptions,
): Promise<MiniappIndexVerification> {
  const parsed = parseMiniappIndexJson(text);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: parsed.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "),
    };
  }
  return verifyMiniappIndex(parsed.value, { ...options, floorSpelling: parsed.floorSpelling });
}
