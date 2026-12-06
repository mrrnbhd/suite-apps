import { scrypt } from "@noble/hashes/scrypt.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Effect, Option, Schema } from "effect";

/**
 * The encrypted superapp backup container (`S14.1`, `S14.5`, `S14.6`).
 *
 * One file moves a Suite installation: documents, miniapp files, superapp state and,
 * when the person chooses, the device identity. The container is a small
 * readable header followed by one AES-256-GCM ciphertext. The header carries
 * only what decryption needs — the format version, the KDF parameters, a salt,
 * an IV, the cipher name and the ciphertext length — so a later KDF or cipher
 * can migrate without a second file format. The entry table is inside the
 * ciphertext, so document and miniapp-file names are not exposed.
 *
 * The manifest records `superapp: "desk" | "go"`. The two superapps store different
 * paths, so a bundle moves between machines of the same superapp; a caller that
 * passes `expectedSuperapp` refuses the other superapp's bundle before it sees an entry.
 * Cross-superapp portability is #575 and depends on the portable identity in S2.8.
 *
 * The module is pure: bytes in, bytes out. It reads no file, no clock and no
 * platform API. Randomness and the creation time are injectable for tests; the
 * defaults are `crypto.getRandomValues` and `Date.now`.
 *
 * Format, version 1:
 *
 *   offset 0    8 bytes   magic, the ASCII text "SUITEBKP"
 *   offset 8    2 bytes   container version, big-endian (1 today)
 *   offset 10   4 bytes   header length, big-endian
 *   offset 14   n bytes   header: canonical UTF-8 JSON, keys in this order —
 *                         cipher, format, iv, kdf, salt, size, version
 *   offset 14+n           ciphertext: AES-256-GCM output, including the tag
 *
 * The header bytes are the GCM additional authenticated data, so changing a KDF
 * parameter, the salt, the IV or the size fails authentication instead of
 * deriving a different key silently.
 *
 * The plaintext is a four-byte big-endian manifest length, the manifest JSON,
 * then each entry's bytes in manifest order. The manifest is canonical: entries
 * are sorted by path, then kind, and each row is `{ kind, path, size, sha256 }`.
 * Every hash is checked after decryption; one mismatch rejects the whole bundle.
 * The container, manifest length, entry count, per-entry size and total entry
 * bytes are capped before a byte reaches the caller.
 *
 * The untrusted header and manifest are decoded with `Schema` exactly once, and
 * every failure is a `BackupError` on the Effect error track. `createBackup` and
 * `openBackup` remain `Promise`-returning edges because both superapps await them;
 * converting those call sites is the hosts' own slice.
 */

export const BACKUP_MAGIC = "SUITEBKP";
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_PAYLOAD_VERSION = 1;
export const BACKUP_EXTENSION = "suitebackup";
export const BACKUP_CIPHER = "AES-256-GCM";
export const BACKUP_KDF_ALGORITHM = "scrypt";

/**
 * The default scrypt work factor.
 *
 * `N = 2^15`, `r = 8`, `p = 1` costs about 32 MiB and a fraction of a second on
 * a phone or a laptop. It is recorded in every header, so a superapp can raise it
 * later and still open an older bundle with the parameters that bundle wrote.
 * The accepted read bound is `N <= 2^16`, `r <= 8`, `p <= 2` (about 64 MiB), so
 * a hostile header cannot force an unbounded allocation on a phone.
 */
export const DEFAULT_BACKUP_KDF: BackupKdfParameters = {
  algorithm: BACKUP_KDF_ALGORITHM,
  N: 2 ** 15,
  r: 8,
  p: 1,
  dkLen: 32,
};

/** The superapp that wrote a bundle. A restore refuses the other superapp's bundle. */
export type BackupSuperapp = "desk" | "go";

export const BACKUP_SUPERAPPS: readonly BackupSuperapp[] = ["desk", "go"];

/** The size budget applied before and after decryption. */
export interface BackupLimits {
  /** The whole container, checked before decrypt. */
  readonly maxContainerBytes: number;
  /** The manifest JSON length, checked before parsing. */
  readonly maxManifestBytes: number;
  /** The sum of all entry sizes in the plaintext. */
  readonly maxTotalBytes: number;
  readonly maxEntryBytes: number;
  readonly maxEntries: number;
}

/**
 * The default budget: a bundle is expected to be an installation, not an image
 * library. A superapp may lower it; a superapp that raises it owns the memory cost.
 */
export const DEFAULT_BACKUP_LIMITS: BackupLimits = {
  maxContainerBytes: 512 * 1024 * 1024,
  maxManifestBytes: 16 * 1024 * 1024,
  maxTotalBytes: 512 * 1024 * 1024,
  maxEntryBytes: 128 * 1024 * 1024,
  maxEntries: 50_000,
};

/** Every kind of entry a bundle can carry. */
export type BackupEntryKind = "document" | "miniapp-file" | "state" | "identity";

const ENTRY_KINDS: readonly BackupEntryKind[] = ["document", "miniapp-file", "state", "identity"];

/** One row of the entry table, as the manifest stores it. */
export interface BackupEntry {
  readonly kind: BackupEntryKind;
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
}

/** The decrypted manifest. */
export interface BackupManifest {
  readonly format: "suite.backup.payload";
  readonly version: typeof BACKUP_PAYLOAD_VERSION;
  /** The superapp whose data root the bundle describes. */
  readonly superapp: BackupSuperapp;
  readonly createdAt: number;
  readonly entries: readonly BackupEntry[];
}

/** One entry a superapp hands the codec. */
export interface BackupInputEntry {
  readonly kind: BackupEntryKind;
  readonly path: string;
  readonly bytes: Uint8Array;
}

/** One decrypted entry the codec hands back. */
export interface OpenedBackupEntry extends BackupEntry {
  readonly bytes: Uint8Array;
}

export interface OpenedBackup {
  readonly manifest: BackupManifest;
  readonly entries: readonly OpenedBackupEntry[];
}

const BACKUP_KEY_BYTES = 32;

/** The KDF parameters a header records. */
export interface BackupKdfParameters {
  readonly algorithm: typeof BACKUP_KDF_ALGORITHM;
  readonly N: number;
  readonly r: number;
  readonly p: number;
  readonly dkLen: typeof BACKUP_KEY_BYTES;
}

/** What the readable outer header carries. */
export interface BackupHeader {
  readonly format: "suite.backup";
  readonly version: typeof BACKUP_FORMAT_VERSION;
  readonly cipher: typeof BACKUP_CIPHER;
  readonly kdf: BackupKdfParameters;
  readonly salt: string;
  readonly iv: string;
  /** The exact ciphertext length, including the GCM tag. It makes a cut file visible. */
  readonly size: number;
}

/** Every refusal the codec can make, as one literal union a caller branches on. */
export const BackupErrorCode = Schema.Literals([
  "not-a-backup",
  "unsupported-version",
  "incomplete",
  "wrong-passphrase",
  "damaged",
  "invalid-entry",
  "invalid-kdf",
  "wrong-superapp",
  "too-large",
  "unavailable",
]);

export type BackupErrorCode = Schema.Schema.Type<typeof BackupErrorCode>;

/**
 * A refusal a person can read.
 *
 * Each code has one sentence so a superapp cannot accidentally tell someone their
 * passphrase was wrong when the file was merely cut short. The sentence never
 * carries a path, an entry name or a passphrase.
 */
export class BackupError extends Schema.TaggedError<BackupError>()("BackupError", {
  code: BackupErrorCode,
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {
  constructor(code: BackupErrorCode, message: string, options?: ErrorOptions) {
    super({
      code,
      message,
      ...(options?.cause === undefined ? {} : { cause: options.cause }),
    });
  }
}

const SENTENCES: Readonly<Record<BackupErrorCode, string>> = {
  "not-a-backup": "This is not a Suite backup file.",
  "unsupported-version":
    "This backup uses a newer Suite backup format than this build understands. Open it with a newer Suite build.",
  incomplete: "This Suite backup is incomplete; it was cut short.",
  "wrong-passphrase":
    "The passphrase is wrong, or the backup was changed after it was written. Nothing was changed.",
  damaged:
    "This Suite backup is damaged: an entry did not match its checksum. Nothing was changed.",
  "invalid-entry":
    "This Suite backup names a file or entry that is not allowed. Nothing was changed.",
  "invalid-kdf": "This Suite backup records key-derivation parameters this build cannot use.",
  "wrong-superapp":
    "This backup was written by the other Suite superapp. A backup moves between machines of the same superapp; cross-superapp restore is not supported yet.",
  "too-large": "This Suite backup is larger than this superapp will restore. Nothing was changed.",
  unavailable: "This build cannot open an encrypted backup.",
};

/** A refusal with the code's own sentence, plus an optional detail for this failure. */
function failure(code: BackupErrorCode, detail?: string): BackupError {
  const sentence = SENTENCES[code];
  return new BackupError(code, detail === undefined ? sentence : `${sentence} ${detail}`);
}

/**
 * The stored header, as a shape a decoder can check.
 *
 * The literal fields are `String`/`Finite` rather than literals on purpose: each
 * mismatch has its own code and sentence, and a `Literal` here would collapse them
 * into one generic decode failure. The protocol rules run after this decode, in the
 * order the codes promise.
 */
const superappSchema = Schema.Literals(BACKUP_SUPERAPPS);
const entryKindSchema = Schema.Literals(ENTRY_KINDS);

const storedHeaderSchema = Schema.Struct({
  format: Schema.String,
  version: Schema.Finite,
  cipher: Schema.String,
  kdf: Schema.Struct({
    algorithm: Schema.String,
    N: Schema.Finite,
    r: Schema.Finite,
    p: Schema.Finite,
    dkLen: Schema.Finite,
  }),
  salt: Schema.String,
  iv: Schema.String,
  size: Schema.Finite,
});

/** The stored manifest, decoded once before its rows are checked. */
const storedManifestSchema = Schema.Struct({
  format: Schema.String,
  version: Schema.Finite,
  superapp: Schema.String,
  createdAt: Schema.Finite,
  entries: Schema.Array(
    Schema.Struct({
      kind: Schema.String,
      path: Schema.String,
      size: Schema.Finite,
      sha256: Schema.String,
    }),
  ),
});

/**
 * Encrypt one set of entries into a `.suitebackup` file.
 *
 * A bundler supplies `createdAt` so a test is deterministic; nothing here reads
 * the clock. The same bytes and the same salt and IV produce the same container,
 * which is what the round-trip test uses.
 */
export function createBackupEffect(
  input: readonly BackupInputEntry[],
  passphrase: string,
  options: {
    readonly superapp: BackupSuperapp;
    readonly createdAt?: number;
    readonly salt?: Uint8Array;
    readonly iv?: Uint8Array;
    readonly kdf?: BackupKdfParameters;
  },
): Effect.Effect<Uint8Array, BackupError> {
  return Effect.gen(function* (): Effect.gen.Return<Uint8Array, BackupError> {
    if (typeof passphrase !== "string" || passphrase.length === 0) {
      return yield* new BackupError("invalid-entry", "Enter a passphrase before writing a backup.");
    }
    if (!BACKUP_SUPERAPPS.includes(options.superapp)) {
      return yield* new BackupError(
        "invalid-entry",
        "A backup must name the superapp that wrote it.",
      );
    }

    const kdf = yield* normaliseKdf(options.kdf ?? DEFAULT_BACKUP_KDF);
    const salt = options.salt ?? (yield* randomBytes(16));
    const iv = options.iv ?? (yield* randomBytes(12));
    if (salt.byteLength < 16 || salt.byteLength > 64) {
      return yield* new BackupError("invalid-kdf", "The salt must be 16 to 64 bytes.");
    }
    if (iv.byteLength !== 12) {
      return yield* new BackupError("invalid-kdf", "The IV must be 12 bytes for AES-GCM.");
    }

    const createdAt = options.createdAt ?? Date.now();
    if (!Number.isSafeInteger(createdAt) || createdAt <= 0) {
      return yield* new BackupError("invalid-entry", "The backup date is not a valid time.");
    }

    const sorted = yield* normaliseEntries(input);
    const manifest: BackupManifest = {
      format: "suite.backup.payload",
      version: BACKUP_PAYLOAD_VERSION,
      superapp: options.superapp,
      createdAt,
      entries: sorted.map((entry) => ({
        kind: entry.kind,
        path: entry.path,
        size: entry.bytes.byteLength,
        sha256: sha256Hex(entry.bytes),
      })),
    };

    const manifestBytes = utf8Encode(JSON.stringify(manifest));
    const plaintext = concat([
      encodeUint32(manifestBytes.byteLength),
      manifestBytes,
      ...sorted.map((entry) => entry.bytes),
    ]);

    const header: BackupHeader = {
      format: "suite.backup",
      version: BACKUP_FORMAT_VERSION,
      cipher: BACKUP_CIPHER,
      kdf,
      salt: hexEncode(salt),
      iv: hexEncode(iv),
      size: plaintext.byteLength + 16,
    };
    const headerBytes = utf8Encode(canonicalHeaderJson(header));

    const key = yield* deriveKey(passphrase, salt, kdf);
    const ciphertext = yield* aesGcm("encrypt", key, iv, plaintext, headerBytes);

    return concat([
      utf8Encode(BACKUP_MAGIC),
      encodeUint16(BACKUP_FORMAT_VERSION),
      encodeUint32(headerBytes.byteLength),
      headerBytes,
      ciphertext,
    ]);
  });
}

/** Encrypt one set of entries. Promise edge over `createBackupEffect`. */
export function createBackup(
  input: readonly BackupInputEntry[],
  passphrase: string,
  options: {
    readonly superapp: BackupSuperapp;
    readonly createdAt?: number;
    readonly salt?: Uint8Array;
    readonly iv?: Uint8Array;
    readonly kdf?: BackupKdfParameters;
  },
): Promise<Uint8Array> {
  return Effect.runPromise(createBackupEffect(input, passphrase, options));
}

/**
 * Decrypt and verify one `.suitebackup` file.
 *
 * Decryption happens in memory. Every entry's length and SHA-256 are checked
 * before the caller sees a byte; one mismatch refuses the whole bundle, so a
 * restore can never write half a set of documents.
 */
export function openBackupEffect(
  bytes: Uint8Array,
  passphrase: string,
  options: {
    readonly expectedSuperapp?: BackupSuperapp;
    readonly limits?: Partial<BackupLimits>;
  } = {},
): Effect.Effect<OpenedBackup, BackupError> {
  return Effect.gen(function* (): Effect.gen.Return<OpenedBackup, BackupError> {
    const limits = yield* normaliseLimits(options.limits);
    if (!(bytes instanceof Uint8Array)) {
      return yield* failure("not-a-backup");
    }
    if (bytes.byteLength > limits.maxContainerBytes) {
      return yield* failure("too-large", `The limit is ${formatMiB(limits.maxContainerBytes)}.`);
    }
    if (bytes.byteLength < 8) return yield* failure("not-a-backup");
    const magic = yield* utf8Decode(bytes.subarray(0, 8));
    if (magic !== BACKUP_MAGIC) return yield* failure("not-a-backup");
    if (bytes.byteLength < 14) return yield* failure("incomplete");

    const version = decodeUint16(bytes, 8);
    if (version !== BACKUP_FORMAT_VERSION) return yield* failure("unsupported-version");

    const headerLength = decodeUint32(bytes, 10);
    if (headerLength === 0 || headerLength > 16 * 1024) return yield* failure("damaged");
    const headerEnd = 14 + headerLength;
    if (headerEnd > bytes.byteLength) return yield* failure("incomplete");
    if (bytes.byteLength - headerEnd < 16) return yield* failure("incomplete");

    const headerBytes = bytes.subarray(14, headerEnd);
    const ciphertext = bytes.subarray(headerEnd);
    const header = yield* parseHeader(headerBytes);
    if (!Number.isSafeInteger(header.size) || header.size < 16) return yield* failure("damaged");
    if (ciphertext.byteLength < header.size) return yield* failure("incomplete");
    if (ciphertext.byteLength > header.size) return yield* failure("damaged");

    const salt = yield* hexDecode(header.salt);
    const iv = yield* hexDecode(header.iv);
    if (salt.byteLength < 16 || salt.byteLength > 64) return yield* failure("invalid-kdf");
    if (iv.byteLength !== 12) return yield* failure("invalid-kdf");

    const key = yield* deriveKey(passphrase, salt, header.kdf);

    const plaintext = yield* aesGcm("decrypt", key, iv, ciphertext, headerBytes).pipe(
      // GCM authentication covers the ciphertext and the whole header. A wrong
      // passphrase and a changed byte are the same refusal; neither says which,
      // so the file cannot be used as a passphrase oracle. A missing WebCrypto is
      // not that refusal, though: there was nothing to authenticate, so it keeps
      // its own code instead of blaming the passphrase.
      Effect.catchTag("BackupError", (error) =>
        Effect.fail(error.code === "unavailable" ? error : failure("wrong-passphrase")),
      ),
    );

    if (plaintext.byteLength < 4) return yield* failure("damaged");
    const manifestLength = decodeUint32(plaintext, 0);
    if (manifestLength === 0 || 4 + manifestLength > plaintext.byteLength) {
      return yield* failure("damaged");
    }
    if (manifestLength > limits.maxManifestBytes) {
      return yield* failure(
        "too-large",
        `The manifest limit is ${formatMiB(limits.maxManifestBytes)}.`,
      );
    }

    const manifestText = yield* utf8Decode(plaintext.subarray(4, 4 + manifestLength));
    const manifest = yield* parseManifest(manifestText);

    if (options.expectedSuperapp !== undefined && manifest.superapp !== options.expectedSuperapp) {
      return yield* failure("wrong-superapp");
    }
    if (manifest.entries.length > limits.maxEntries) {
      return yield* failure("too-large", `The entry limit is ${limits.maxEntries}.`);
    }
    let expected = 0;
    for (const entry of manifest.entries) {
      if (entry.size > limits.maxEntryBytes) {
        return yield* failure(
          "too-large",
          `One entry is over the ${formatMiB(limits.maxEntryBytes)} limit.`,
        );
      }
      expected += entry.size;
      if (expected > limits.maxTotalBytes) {
        return yield* failure(
          "too-large",
          `The entry total is over the ${formatMiB(limits.maxTotalBytes)} limit.`,
        );
      }
    }

    const data = plaintext.subarray(4 + manifestLength);
    if (expected !== data.byteLength) return yield* failure("damaged");

    const entries: OpenedBackupEntry[] = [];
    let offset = 0;
    for (const entry of manifest.entries) {
      const entryBytes = data.subarray(offset, offset + entry.size);
      offset += entry.size;
      if (sha256Hex(entryBytes) !== entry.sha256 || entryBytes.byteLength !== entry.size) {
        return yield* failure("damaged");
      }
      entries.push({ ...entry, bytes: entryBytes });
    }

    return { manifest, entries };
  });
}

/** Decrypt and verify one `.suitebackup` file. Promise edge over `openBackupEffect`. */
export function openBackup(
  bytes: Uint8Array,
  passphrase: string,
  options: {
    readonly expectedSuperapp?: BackupSuperapp;
    readonly limits?: Partial<BackupLimits>;
  } = {},
): Promise<OpenedBackup> {
  return Effect.runPromise(openBackupEffect(bytes, passphrase, options));
}

/**
 * Whether a relative path belongs in a bundle.
 *
 * This is the one inclusion rule both superapps share. It returns the entry kind, or
 * `null` for a path a backup deliberately leaves out: caches, downloaded miniapp
 * archives, logs, development files, locks, temporary files and quarantine
 * copies. `miniapp-files/` and the desktop superapp's historical `files/` both name the
 * same store.
 */
export function classifyBackupPath(relativePath: string): BackupEntryKind | null {
  if (!isSafeRelativePath(relativePath)) return null;
  const segments = relativePath.split("/");
  const name = segments[segments.length - 1] ?? "";
  const lowerName = name.toLowerCase();
  const first = segments[0] ?? "";

  // Superapp-level directories are excluded only at the root. A miniapp may legitimately
  // keep a folder called `cache` or `logs` inside its own documents or files.
  if (
    first === ".dev" ||
    first === "cache" ||
    first === ".cache" ||
    first === "caches" ||
    first === "logs" ||
    first === "log" ||
    first === "tmp" ||
    first === ".tmp" ||
    first === "node_modules" ||
    first === ".git" ||
    first === "catalogue" ||
    first === "miniapps" ||
    first === "relay" ||
    first === ".backups" ||
    first === "recovered" ||
    first === "quarantine"
  ) {
    return null;
  }
  if (segments.some((segment) => segment === ".dev" || segment === "node_modules")) {
    return null;
  }

  if (
    lowerName === ".ds_store" ||
    lowerName === "thumbs.db" ||
    lowerName.endsWith(".log") ||
    lowerName.endsWith(".lock") ||
    lowerName.endsWith(".tmp") ||
    lowerName.endsWith(".partial") ||
    lowerName.endsWith(".bak") ||
    lowerName.includes(".tmp-") ||
    lowerName.includes(".corrupt-") ||
    lowerName.startsWith(".~")
  ) {
    return null;
  }

  if (first === "documents") return "document";
  if (first === "miniapp-files" || first === "files") return "miniapp-file";
  if (first === "identity") return "identity";
  if (
    first === "trust" ||
    first === "screens" ||
    first === "state" ||
    relativePath === "theme.json" ||
    relativePath === "recents.json" ||
    relativePath === "reminders.json" ||
    relativePath === "spaces.loro" ||
    relativePath === "screens.json" ||
    relativePath === "installed-miniapps.json"
  ) {
    return "state";
  }

  return null;
}

/** Whether a string holds a control character, checked by code point so no regex is needed. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** A relative, slash-separated path a bundle may store. */
export function isSafeRelativePath(value: string): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024) return false;
  if (value.includes("\\") || value.startsWith("/") || value.includes(":")) {
    return false;
  }
  if (hasControlCharacter(value)) return false;
  const segments = value.split("/");
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}

function normaliseEntries(
  input: readonly BackupInputEntry[],
): Effect.Effect<readonly BackupInputEntry[], BackupError> {
  return Effect.gen(function* (): Effect.gen.Return<readonly BackupInputEntry[], BackupError> {
    const seen = new Set<string>();
    const sorted = [...input].sort((left, right) => compareEntries(left, right));
    for (const entry of sorted) {
      if (!ENTRY_KINDS.includes(entry.kind)) return yield* failure("invalid-entry");
      if (!(entry.bytes instanceof Uint8Array)) return yield* failure("invalid-entry");
      if (!isSafeRelativePath(entry.path)) return yield* failure("invalid-entry");
      if (classifyBackupPath(entry.path) !== entry.kind) return yield* failure("invalid-entry");
      if (seen.has(entry.path)) {
        return yield* new BackupError(
          "invalid-entry",
          `This backup names ${entry.path} more than once.`,
        );
      }
      seen.add(entry.path);
    }
    return sorted.map((entry) => ({ ...entry, bytes: new Uint8Array(entry.bytes) }));
  });
}

function compareEntries(
  left: { readonly path: string; readonly kind: string },
  right: { readonly path: string; readonly kind: string },
): number {
  if (left.path < right.path) return -1;
  if (left.path > right.path) return 1;
  return left.kind < right.kind ? -1 : left.kind > right.kind ? 1 : 0;
}

function normaliseKdf(value: {
  readonly algorithm: string;
  readonly N: number;
  readonly r: number;
  readonly p: number;
  readonly dkLen: number;
}): Effect.Effect<BackupKdfParameters, BackupError> {
  const valid =
    value.algorithm === BACKUP_KDF_ALGORITHM &&
    Number.isSafeInteger(value.N) &&
    value.N >= 2 ** 10 &&
    value.N <= 2 ** 16 &&
    (value.N & (value.N - 1)) === 0 &&
    Number.isSafeInteger(value.r) &&
    value.r >= 1 &&
    value.r <= 8 &&
    Number.isSafeInteger(value.p) &&
    value.p >= 1 &&
    value.p <= 2 &&
    value.dkLen === BACKUP_KEY_BYTES;

  if (!valid) return Effect.fail(failure("invalid-kdf"));
  return Effect.succeed({
    algorithm: BACKUP_KDF_ALGORITHM,
    N: value.N,
    r: value.r,
    p: value.p,
    dkLen: BACKUP_KEY_BYTES,
  } satisfies BackupKdfParameters);
}

/**
 * The header, decoded once and then checked in the order the codes promise.
 *
 * A version this build does not read is `unsupported-version`, a cipher it does not
 * implement is `invalid-kdf`, and anything unreadable is `damaged`; collapsing
 * those into one decode failure would erase the distinction a person reads.
 */
function parseHeader(headerBytes: Uint8Array): Effect.Effect<BackupHeader, BackupError> {
  return Effect.gen(function* (): Effect.gen.Return<BackupHeader, BackupError> {
    const text = yield* utf8Decode(headerBytes);
    const value = yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: (cause) => new BackupError("damaged", SENTENCES.damaged, { cause }),
    });
    const record = yield* Schema.decodeUnknownEffect(storedHeaderSchema)(value).pipe(
      Effect.mapError(() => failure("damaged")),
    );

    if (record.format !== "suite.backup") return yield* failure("damaged");
    if (record.version !== BACKUP_FORMAT_VERSION) return yield* failure("unsupported-version");
    if (record.cipher !== BACKUP_CIPHER) return yield* failure("invalid-kdf");
    const kdf = yield* normaliseKdf({
      algorithm: record.kdf.algorithm,
      N: record.kdf.N,
      r: record.kdf.r,
      p: record.kdf.p,
      dkLen: record.kdf.dkLen,
    });
    return {
      format: "suite.backup",
      version: BACKUP_FORMAT_VERSION,
      cipher: BACKUP_CIPHER,
      kdf,
      salt: record.salt,
      iv: record.iv,
      size: record.size,
    };
  });
}

function normaliseLimits(
  value: Partial<BackupLimits> | undefined,
): Effect.Effect<BackupLimits, BackupError> {
  const limits = { ...DEFAULT_BACKUP_LIMITS, ...(value ?? {}) };
  for (const amount of [
    limits.maxContainerBytes,
    limits.maxManifestBytes,
    limits.maxTotalBytes,
    limits.maxEntryBytes,
    limits.maxEntries,
  ]) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return Effect.fail(
        new BackupError("invalid-entry", "The superapp passed an invalid backup size limit."),
      );
    }
  }
  return Effect.succeed(limits);
}

function formatMiB(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MiB`;
}

function parseManifest(text: string): Effect.Effect<BackupManifest, BackupError> {
  return Effect.gen(function* (): Effect.gen.Return<BackupManifest, BackupError> {
    const value = yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: (cause) => new BackupError("damaged", SENTENCES.damaged, { cause }),
    });
    const record = yield* Schema.decodeUnknownEffect(storedManifestSchema)(value).pipe(
      Effect.mapError(() => failure("damaged")),
    );

    if (record.format !== "suite.backup.payload" || record.version !== BACKUP_PAYLOAD_VERSION) {
      return yield* failure("damaged");
    }
    const superapp = Schema.decodeUnknownOption(superappSchema)(record.superapp);
    if (Option.isNone(superapp)) return yield* failure("wrong-superapp");
    if (!Number.isSafeInteger(record.createdAt) || record.createdAt <= 0) {
      return yield* failure("damaged");
    }

    const entries: BackupEntry[] = [];
    const seen = new Set<string>();
    for (const row of record.entries) {
      const kind = Schema.decodeUnknownOption(entryKindSchema)(row.kind);
      if (Option.isNone(kind)) return yield* failure("damaged");
      if (!isSafeRelativePath(row.path)) return yield* failure("invalid-entry");
      if (classifyBackupPath(row.path) !== row.kind) return yield* failure("invalid-entry");
      if (!Number.isSafeInteger(row.size) || row.size < 0) return yield* failure("damaged");
      if (!HEX_64.test(row.sha256)) return yield* failure("damaged");
      if (seen.has(row.path)) return yield* failure("damaged");
      seen.add(row.path);
      entries.push({
        kind: kind.value,
        path: row.path,
        size: row.size,
        sha256: row.sha256,
      });
    }
    return {
      format: "suite.backup.payload",
      version: BACKUP_PAYLOAD_VERSION,
      superapp: superapp.value,
      createdAt: record.createdAt,
      entries,
    };
  });
}

function canonicalHeaderJson(header: BackupHeader): string {
  return JSON.stringify({
    cipher: header.cipher,
    format: header.format,
    iv: header.iv,
    kdf: {
      algorithm: header.kdf.algorithm,
      N: header.kdf.N,
      r: header.kdf.r,
      p: header.kdf.p,
      dkLen: header.kdf.dkLen,
    },
    salt: header.salt,
    version: header.version,
    size: header.size,
  });
}

/** `scrypt` is the one throwing call in the KDF; it is wrapped here, once. */
function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  kdf: BackupKdfParameters,
): Effect.Effect<Uint8Array, BackupError> {
  return Effect.try({
    try: () =>
      scrypt(utf8Encode(passphrase), salt, {
        N: kdf.N,
        r: kdf.r,
        p: kdf.p,
        dkLen: kdf.dkLen,
        maxmem: 128 * 1024 * 1024,
      }),
    catch: (cause) => new BackupError("invalid-kdf", SENTENCES["invalid-kdf"], { cause }),
  });
}

interface CryptoKeyLike {
  readonly type: string;
}

interface SubtleCryptoLike {
  importKey(
    format: "raw",
    keyData: Uint8Array,
    algorithm: string | { readonly name: string },
    extractable: boolean,
    keyUsages: readonly string[],
  ): Promise<CryptoKeyLike>;
  encrypt(
    algorithm: {
      readonly name: string;
      readonly iv: Uint8Array;
      readonly additionalData?: Uint8Array;
    },
    key: CryptoKeyLike,
    data: Uint8Array,
  ): Promise<ArrayBuffer>;
  decrypt(
    algorithm: {
      readonly name: string;
      readonly iv: Uint8Array;
      readonly additionalData?: Uint8Array;
    },
    key: CryptoKeyLike,
    data: Uint8Array,
  ): Promise<ArrayBuffer>;
}

interface CryptoLike {
  getRandomValues<T extends Uint8Array>(array: T): T;
  readonly subtle: SubtleCryptoLike;
}

function webCrypto(): Option.Option<CryptoLike> {
  const candidate = (globalThis as unknown as { readonly crypto?: CryptoLike }).crypto;
  return candidate === undefined || candidate.subtle === undefined
    ? Option.none()
    : Option.some(candidate);
}

/** AES-GCM through WebCrypto; the one promise boundary in the codec. */
function aesGcm(
  direction: "encrypt" | "decrypt",
  keyBytes: Uint8Array,
  iv: Uint8Array,
  data: Uint8Array,
  additionalData: Uint8Array,
): Effect.Effect<Uint8Array, BackupError> {
  const crypto = webCrypto();
  if (Option.isNone(crypto)) return Effect.fail(failure("unavailable"));

  const subtle = crypto.value.subtle;
  const algorithm = { name: "AES-GCM", iv, additionalData, tagLength: 128 };
  return Effect.tryPromise({
    try: () =>
      subtle
        .importKey("raw", keyBytes, { name: "AES-GCM" }, false, [direction])
        .then((key) =>
          direction === "encrypt"
            ? subtle.encrypt(algorithm, key, data)
            : subtle.decrypt(algorithm, key, data),
        )
        .then((out) => new Uint8Array(out)),
    catch: (cause) =>
      direction === "decrypt"
        ? new BackupError("wrong-passphrase", SENTENCES["wrong-passphrase"], { cause })
        : new BackupError("unavailable", SENTENCES.unavailable, { cause }),
  });
}

function randomBytes(length: number): Effect.Effect<Uint8Array, BackupError> {
  const crypto = webCrypto();
  if (Option.isNone(crypto)) return Effect.fail(failure("unavailable"));
  const bytes = new Uint8Array(length);
  crypto.value.getRandomValues(bytes);
  return Effect.succeed(bytes);
}

const HEX_64 = /^[0-9a-f]{64}$/u;

function encodeUint16(value: number): Uint8Array {
  const bytes = new Uint8Array(2);
  bytes[0] = (value >>> 8) & 0xff;
  bytes[1] = value & 0xff;
  return bytes;
}

function decodeUint16(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function encodeUint32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  bytes[0] = (value >>> 24) & 0xff;
  bytes[1] = (value >>> 16) & 0xff;
  bytes[2] = (value >>> 8) & 0xff;
  bytes[3] = value & 0xff;
  return bytes;
}

function decodeUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) * 2 ** 24 +
      ((bytes[offset + 1] ?? 0) << 16) +
      ((bytes[offset + 2] ?? 0) << 8) +
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.byteLength;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function sha256Hex(bytes: Uint8Array): string {
  return hexEncode(sha256(bytes));
}

function hexEncode(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += byte.toString(16).padStart(2, "0");
  return text;
}

function hexDecode(text: string): Effect.Effect<Uint8Array, BackupError> {
  if (text.length % 2 !== 0 || !/^[0-9a-f]*$/u.test(text)) return Effect.fail(failure("damaged"));
  const bytes = new Uint8Array(text.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(text.slice(index * 2, index * 2 + 2), 16);
  }
  return Effect.succeed(bytes);
}

/** Encode a JS string as UTF-8 without a DOM or Node `TextEncoder`. */
function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    let code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        index += 1;
      } else {
        code = 0xfffd;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd;
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(out);
}

/** Decode UTF-8; a malformed sequence refuses the bundle rather than guessing. */
function utf8Decode(bytes: Uint8Array): Effect.Effect<string, BackupError> {
  return Effect.gen(function* (): Effect.gen.Return<string, BackupError> {
    let text = "";
    let index = 0;
    while (index < bytes.byteLength) {
      const first = bytes[index] ?? 0;
      index += 1;
      let code: number;
      if (first < 0x80) code = first;
      else if ((first & 0xe0) === 0xc0) {
        const second = yield* continuation(bytes, index);
        index += 1;
        code = ((first & 0x1f) << 6) | second;
      } else if ((first & 0xf0) === 0xe0) {
        const second = yield* continuation(bytes, index);
        const third = yield* continuation(bytes, index + 1);
        index += 2;
        code = ((first & 0x0f) << 12) | (second << 6) | third;
      } else if ((first & 0xf8) === 0xf0) {
        const second = yield* continuation(bytes, index);
        const third = yield* continuation(bytes, index + 1);
        const fourth = yield* continuation(bytes, index + 2);
        index += 3;
        code = ((first & 0x07) << 18) | (second << 12) | (third << 6) | fourth;
      } else {
        return yield* failure("damaged");
      }
      if (code > 0x10ffff) return yield* failure("damaged");
      if (code <= 0xffff) text += String.fromCharCode(code);
      else {
        const adjusted = code - 0x10000;
        text += String.fromCharCode(0xd800 + (adjusted >> 10), 0xdc00 + (adjusted & 0x3ff));
      }
    }
    return text;
  });
}

function continuation(bytes: Uint8Array, index: number): Effect.Effect<number, BackupError> {
  const value = bytes[index];
  if (value === undefined || (value & 0xc0) !== 0x80) return Effect.fail(failure("damaged"));
  return Effect.succeed(value & 0x3f);
}
