import * as ed from "@noble/ed25519";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { Effect } from "effect";
import {
  decodeBase64,
  encodeBase64,
  type FriendInvite,
  type SyncContact,
  resolveFriendInvite,
  verifyFriendInvite,
} from "@suite/sync";
import type { SyncIdentity, SyncStoreFiles } from "@suite/miniapp-runtime/relay";

import { ChatSyncError, describeCause } from "./errors.js";

/**
 * The installation key behind a Chat device.
 *
 * One Ed25519 key per install, in the conversation's own sync root. It signs every
 * frame and role record; the relay pins the public half on first join. It is the
 * installation identity, not the MLS credential, so it survives leaving a group.
 */
const IDENTITY_FILE = "sync/identity.json";

// @noble/ed25519 v3 signs synchronously only after SHA-512 is wired once.
ed.hashes.sha512 = sha512;

export interface StoredIdentityFile {
  readonly version: 1;
  readonly publicKey: string;
  readonly privateKey: string;
}

function encodeText(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** The device id a public key implies, or null when the key is not 32 base64 bytes. */
export function deviceIdFrom(publicKeyBase64: string): string | null {
  const bytes = decodeBase64(publicKeyBase64);
  if (bytes === null || bytes.length !== 32) return null;
  return [...sha256(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readStoredIdentity(
  files: SyncStoreFiles,
): Effect.Effect<StoredIdentityFile | null, ChatSyncError> {
  return Effect.gen(function* () {
    const bytes = yield* Effect.tryPromise({
      try: () => files.read(IDENTITY_FILE),
      catch: (cause) => new ChatSyncError({ message: describeCause(cause) }),
    });
    if (bytes === null) return null;
    const parsed = yield* Effect.try({
      try: (): unknown => JSON.parse(new TextDecoder().decode(bytes)),
      catch: (cause) => new ChatSyncError({ message: describeCause(cause) }),
    });
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Partial<StoredIdentityFile>;
    if (typeof record.publicKey !== "string" || typeof record.privateKey !== "string") return null;
    return { version: 1, publicKey: record.publicKey, privateKey: record.privateKey };
  });
}

function fromStored(
  stored: StoredIdentityFile,
): Effect.Effect<SyncIdentity, ChatSyncError> {
  const privateKey = decodeBase64(stored.privateKey);
  if (privateKey === null || privateKey.length !== 32) {
    return Effect.fail(new ChatSyncError({ message: "That identity key could not be read." }));
  }
  const deviceId = deviceIdFrom(stored.publicKey);
  if (deviceId === null) {
    return Effect.fail(new ChatSyncError({ message: "That identity public key is not 32 bytes." }));
  }
  return Effect.succeed({
    deviceId,
    publicKey: stored.publicKey,
    sign: (payload) => encodeBase64(ed.sign(asBytes(payload), privateKey)),
  });
}

export function writeStoredIdentity(
  files: SyncStoreFiles,
  stored: StoredIdentityFile,
  replace = false,
): Effect.Effect<SyncIdentity, ChatSyncError> {
  return Effect.gen(function* () {
    const existing = yield* readStoredIdentity(files);
    if (!replace && existing !== null && existing.publicKey !== stored.publicKey) {
      return yield* new ChatSyncError({ message: "This device already has its own identity." });
    }
    yield* Effect.tryPromise({
      try: () => files.write(IDENTITY_FILE, encodeText(`${JSON.stringify(stored, null, 2)}\n`)),
      catch: (cause) => new ChatSyncError({ message: describeCause(cause) }),
    });
    return yield* fromStored(stored);
  });
}

export function loadOrCreateIdentity(
  files: SyncStoreFiles,
): Effect.Effect<SyncIdentity, ChatSyncError> {
  return Effect.gen(function* () {
    const stored = yield* readStoredIdentity(files);
    if (stored !== null) return yield* fromStored(stored);
    const { publicKey, secretKey } = ed.keygen();
    const created: StoredIdentityFile = {
      version: 1,
      publicKey: encodeBase64(publicKey),
      privateKey: encodeBase64(secretKey),
    };
    yield* Effect.tryPromise({
      try: () => files.write(IDENTITY_FILE, encodeText(`${JSON.stringify(created, null, 2)}\n`)),
      catch: (cause) => new ChatSyncError({ message: describeCause(cause) }),
    });
    return yield* fromStored(created);
  });
}

/** The verifier `verifyFriendInvite` takes. Length checks keep noble from throwing. */
export function verifyEd25519(
  payload: string,
  signature: string,
  publicKeyBase64: string,
): boolean {
  const publicKey = decodeBase64(publicKeyBase64);
  const signatureBytes = decodeBase64(signature);
  if (publicKey === null || signatureBytes === null) return false;
  if (publicKey.length !== 32 || signatureBytes.length !== 64) return false;
  return ed.verify(signatureBytes, asBytes(payload), publicKey);
}

export type InviteResolution =
  | { readonly ok: true; readonly code: string; readonly contact: SyncContact }
  | { readonly ok: false; readonly reason: string };

/**
 * Verify a signed invitation and resolve it against this app's contacts.
 *
 * Pairing stays explicit: a link that carries a key is still added by the person
 * (or by the harness acting for them), and an unknown code is refused rather than
 * trusted on first use.
 */
export function resolveInvite(
  invite: FriendInvite,
  contacts: readonly SyncContact[],
  ownCode: string,
  now: Date = new Date(),
): InviteResolution {
  const verified = verifyFriendInvite(invite, verifyEd25519, now);
  if (!verified.ok) return { ok: false, reason: `That invitation is not valid: ${verified.reason}.` };
  const resolution = resolveFriendInvite(invite, contacts, ownCode);
  if (resolution.status === "known") {
    return { ok: true, code: resolution.code, contact: resolution.contact };
  }
  if (resolution.status === "unknown") {
    return { ok: false, reason: `Add ${resolution.code} to your contacts first.` };
  }
  if (resolution.status === "untrusted") {
    return { ok: false, reason: "That contact is marked untrusted." };
  }
  if (resolution.status === "key-mismatch") {
    return { ok: false, reason: "That invitation does not match the contact already stored." };
  }
  if (resolution.status === "for-someone-else") {
    return { ok: false, reason: "That invitation is for another device." };
  }
  return { ok: false, reason: "That invitation's key could not be read." };
}

function asBytes(payload: Uint8Array | string): Uint8Array {
  return typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
}
