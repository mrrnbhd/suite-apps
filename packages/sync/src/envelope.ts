import { gcm } from "@noble/ciphers/aes.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Effect, Schema } from "effect";

import { decodeBase64, encodeBase64 } from "./base64.js";
import { canonicalJson } from "./canonical.js";

/**
 * The minimal encrypted-at-rest envelope Chat needs.
 *
 * The full encrypted workspace (#593) owns passphrase and recovery-key wraps, a
 * canonical header with KDF parameters, unlock state and migration. None of that
 * exists yet, so this module lands the part a document needs to be ciphertext on
 * disk: the `SUITEDOC` v2 prefix, an authenticated header naming the document,
 * and one AES-256-GCM ciphertext under a caller-supplied workspace key.
 *
 * The header fields are the immutable core the spec's v2 reader authenticates as
 * AAD. The KDF, salt and wraps are deliberately absent: this envelope is opened
 * with the workspace key directly, and the rest of #593 wraps that key. A later
 * header can add those fields without changing these bytes, because they sit
 * outside the payload descriptor.
 */
export const ENVELOPE_MAGIC = "SUITEDOC";
export const ENVELOPE_VERSION = 2;
export const ENVELOPE_HEADER_LIMIT = 8 * 1024;
export const ENVELOPE_PAYLOAD_LIMIT = 64 * 1024 * 1024;
export const ENVELOPE_PREFIX_BYTES = 14;
export const ENVELOPE_TAG_BYTES = 16;
const IV_BYTES = 12;
const KEY_ID_BYTES = 16;
const KEY_BYTES = 32;

const HEADER_KEYS = [
  "cipher",
  "ciphertextLength",
  "documentId",
  "iv",
  "keyId",
  "miniappId",
  "payloadChecksum",
  "payloadLength",
  "publisher",
  "schemaVersion",
  "workspaceId",
] as const;

export type EnvelopeErrorCode =
  | "not-canonical"
  | "corrupt"
  | "mismatch"
  | "newer-envelope"
  | "newer-schema"
  | "wrong-workspace";

export class EnvelopeError extends Schema.TaggedError<EnvelopeError>()("EnvelopeError", {
  code: Schema.String,
  message: Schema.String,
}) {}

const HeaderSchema = Schema.Struct({
  cipher: Schema.Literal("AES-256-GCM"),
  ciphertextLength: Schema.Int,
  documentId: Schema.NonEmptyString,
  iv: Schema.NonEmptyString,
  keyId: Schema.NonEmptyString,
  miniappId: Schema.NonEmptyString,
  payloadChecksum: Schema.String,
  payloadLength: Schema.Int,
  publisher: Schema.NonEmptyString,
  schemaVersion: Schema.Int,
  workspaceId: Schema.NonEmptyString,
});

export type EnvelopeHeader = Schema.Schema.Type<typeof HeaderSchema>;

export interface SealEnvelopeInput {
  readonly payload: Uint8Array;
  readonly workspaceKey: Uint8Array;
  readonly workspaceId: string;
  readonly documentId: string;
  readonly miniappId: string;
  readonly publisher: string;
  readonly schemaVersion: number;
  /** Test seam; production uses WebCrypto randomness. */
  readonly iv?: Uint8Array;
}

export interface OpenEnvelopeInput {
  readonly envelope: Uint8Array;
  readonly workspaceKey: Uint8Array;
  readonly workspaceId: string;
  readonly documentId: string;
  readonly miniappId: string;
  readonly publisher: string;
  readonly schemaVersion: number;
}

function failure(code: EnvelopeErrorCode, message: string): EnvelopeError {
  return new EnvelopeError({ code, message });
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

function u16(value: number): Uint8Array {
  return Uint8Array.of((value >>> 8) & 0xff, value & 0xff);
}

function u32(value: number): Uint8Array {
  return Uint8Array.of(
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  );
}

function readU16(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/** The routing hint the spec writes as keyId: the first 16 bytes of SHA-256(key). */
export function envelopeKeyId(workspaceKey: Uint8Array): string {
  return encodeBase64(sha256(workspaceKey).subarray(0, KEY_ID_BYTES));
}

export function payloadChecksum(payload: Uint8Array): string {
  return `sha256:${hex(sha256(payload))}`;
}

/** Write one v2 envelope. The ciphertext is the payload plus its 16-byte GCM tag. */
export function sealEnvelope(input: SealEnvelopeInput): Effect.Effect<Uint8Array, EnvelopeError> {
  return Effect.gen(function* () {
    if (input.workspaceKey.length !== KEY_BYTES) {
      return yield* failure("corrupt", "The workspace key is not 32 bytes.");
    }
    if (input.payload.length > ENVELOPE_PAYLOAD_LIMIT) {
      return yield* failure("corrupt", "The document payload is larger than the envelope limit.");
    }
    const iv = input.iv ?? randomBytes(IV_BYTES);
    if (iv.length !== IV_BYTES) {
      return yield* failure("corrupt", "An envelope IV is 12 bytes.");
    }
    const header: EnvelopeHeader = {
      cipher: "AES-256-GCM",
      ciphertextLength: input.payload.length + ENVELOPE_TAG_BYTES,
      documentId: input.documentId,
      iv: encodeBase64(iv),
      keyId: envelopeKeyId(input.workspaceKey),
      miniappId: input.miniappId,
      payloadChecksum: payloadChecksum(input.payload),
      payloadLength: input.payload.length,
      publisher: input.publisher,
      schemaVersion: input.schemaVersion,
      workspaceId: input.workspaceId,
    };
    const headerBytes = new TextEncoder().encode(canonicalJson(header));
    if (headerBytes.length > ENVELOPE_HEADER_LIMIT) {
      return yield* failure("corrupt", "The envelope header is larger than the limit.");
    }
    const ciphertext = gcm(input.workspaceKey, iv, headerBytes).encrypt(input.payload);
    return concat([
      new TextEncoder().encode(ENVELOPE_MAGIC),
      u16(ENVELOPE_VERSION),
      u32(headerBytes.length),
      headerBytes,
      ciphertext,
    ]);
  });
}

function decodeHeader(bytes: Uint8Array): Effect.Effect<EnvelopeHeader, EnvelopeError> {
  return Effect.gen(function* () {
    const text = new TextDecoder().decode(bytes);
    const value = yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: () => failure("not-canonical", "The envelope header is not JSON."),
    });
    const header = yield* Schema.decodeUnknownEffect(HeaderSchema)(value).pipe(
      Effect.mapError(() =>
        failure("not-canonical", "The envelope header is not the shape this build reads."),
      ),
    );
    const keys = Object.keys(header).sort();
    if (
      keys.length !== HEADER_KEYS.length ||
      keys.some((key, index) => key !== HEADER_KEYS[index])
    ) {
      return yield* failure("not-canonical", "The envelope header carries an unknown field.");
    }
    if (canonicalJson(header) !== text) {
      return yield* failure("not-canonical", "The envelope header is not in canonical form.");
    }
    return header;
  });
}

/** Read and authenticate one v2 envelope, refusing before it returns any plaintext. */
export function openEnvelope(input: OpenEnvelopeInput): Effect.Effect<Uint8Array, EnvelopeError> {
  return Effect.gen(function* () {
    const bytes = input.envelope;
    if (bytes.length < ENVELOPE_PREFIX_BYTES + 1) {
      return yield* failure("corrupt", "That file is too short to be a document.");
    }
    const magic = new TextDecoder().decode(bytes.subarray(0, 8));
    if (magic !== ENVELOPE_MAGIC) {
      return yield* failure("corrupt", "That file is not a Suite document.");
    }
    const version = readU16(bytes, 8);
    if (version > ENVELOPE_VERSION) {
      return yield* failure(
        "newer-envelope",
        "This document uses a newer protection format than this version of Suite understands.",
      );
    }
    if (version !== ENVELOPE_VERSION) {
      return yield* failure("corrupt", "That document is not an encrypted envelope.");
    }
    const headerLength = readU32(bytes, 10);
    if (headerLength < 1 || headerLength > ENVELOPE_HEADER_LIMIT) {
      return yield* failure("corrupt", "The envelope header length is not valid.");
    }
    const payloadStart = ENVELOPE_PREFIX_BYTES + headerLength;
    if (payloadStart > bytes.length) {
      return yield* failure("corrupt", "The envelope header is cut off.");
    }
    const header = yield* decodeHeader(bytes.subarray(ENVELOPE_PREFIX_BYTES, payloadStart));
    const ciphertext = bytes.subarray(payloadStart);

    if (
      header.ciphertextLength !== ciphertext.length ||
      header.ciphertextLength !== header.payloadLength + ENVELOPE_TAG_BYTES
    ) {
      return yield* failure("corrupt", "The encrypted payload length does not match its header.");
    }
    const iv = decodeBase64(header.iv);
    if (iv === null || iv.length !== IV_BYTES) {
      return yield* failure("corrupt", "The envelope IV is not 12 bytes.");
    }
    if (header.documentId !== input.documentId || header.miniappId !== input.miniappId) {
      return yield* failure("mismatch", "This file is not the document Suite was asked to open.");
    }
    if (header.publisher !== input.publisher) {
      return yield* failure("mismatch", "This file was written by another publisher.");
    }
    if (header.workspaceId !== input.workspaceId) {
      return yield* failure(
        "wrong-workspace",
        "This document belongs to a different Suite setup and cannot be opened here.",
      );
    }
    if (header.schemaVersion > input.schemaVersion) {
      return yield* failure(
        "newer-schema",
        "This document uses a newer document format than this version of Suite understands.",
      );
    }
    if (input.workspaceKey.length !== KEY_BYTES) {
      return yield* failure("corrupt", "The workspace key is not 32 bytes.");
    }
    if (header.keyId !== envelopeKeyId(input.workspaceKey)) {
      return yield* failure(
        "wrong-workspace",
        "This document belongs to a different Suite setup and cannot be opened here.",
      );
    }

    const headerBytes = bytes.subarray(ENVELOPE_PREFIX_BYTES, payloadStart);
    const plaintext = yield* Effect.try({
      try: () => gcm(input.workspaceKey, iv, headerBytes).decrypt(ciphertext),
      catch: () =>
        failure(
          "corrupt",
          "This document is damaged or was changed after it was written. Nothing was returned.",
        ),
    });
    if (plaintext.length !== header.payloadLength) {
      return yield* failure("corrupt", "The document payload length does not match its header.");
    }
    if (payloadChecksum(plaintext) !== header.payloadChecksum) {
      return yield* failure("corrupt", "The document payload checksum does not match its header.");
    }
    return plaintext;
  });
}

/** Whether bytes begin with the v2 magic, so a reader can choose the encrypted path. */
export function isEncryptedEnvelope(bytes: Uint8Array): boolean {
  return (
    bytes.length >= ENVELOPE_PREFIX_BYTES &&
    new TextDecoder().decode(bytes.subarray(0, 8)) === ENVELOPE_MAGIC
  );
}
