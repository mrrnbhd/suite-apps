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

import { PlannerSyncError, describeCause } from "./errors";

/**
 * The installation key behind a Planner device.
 *
 * One Ed25519 key per install, in the pack's own files root. It signs every frame
 * and role record, and the relay pins the public half on first join. It is the
 * installation identity, not the MLS credential, so it survives leaving a group.
 * The file shape is unchanged from the previous Planner sync, so an installation
 * keeps its device id and its contacts.
 */
const IDENTITY_FILE = "sync/identity.json";

// @noble/ed25519 v3 signs synchronously only after SHA-512 is wired once.
ed.hashes.sha512 = sha512;

export interface StoredIdentityFile {
  readonly version: 1;
  readonly publicKey: string;
  readonly privateKey: string;
}

export interface PackSyncIdentity extends SyncIdentity {
  /** The scoped files path the key lives at. Never a document or a host path. */
  readonly path: string;
}

function asBytes(payload: Uint8Array | string): Uint8Array {
  return typeof payload === "string" ? new TextEncoder().encode(payload) : payload;
}

/** The device id a public key implies, or null when the key is not 32 base64 bytes. */
export function deviceIdFrom(publicKeyBase64: string): string | null {
  const bytes = decodeBase64(publicKeyBase64);
  if (bytes === null || bytes.length !== 32) return null;
  return [...sha256(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readStoredIdentity(
  files: SyncStoreFiles,
): Effect.Effect<StoredIdentityFile | null, PlannerSyncError> {
  return Effect.gen(function* () {
    const bytes = yield* Effect.tryPromise({
      try: () => files.read(IDENTITY_FILE),
      catch: (cause) => new PlannerSyncError({ message: describeCause(cause) }),
    });
    if (bytes === null) return null;
    const parsed = yield* Effect.try({
      try: (): unknown => JSON.parse(new TextDecoder().decode(bytes)),
      catch: () => new PlannerSyncError({ message: "That identity file is not valid JSON." }),
    }).pipe(Effect.orElseSucceed(() => null));
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Partial<StoredIdentityFile>;
    if (typeof record.publicKey !== "string" || typeof record.privateKey !== "string") return null;
    return { version: 1, publicKey: record.publicKey, privateKey: record.privateKey };
  });
}

function fromStored(stored: StoredIdentityFile): Effect.Effect<PackSyncIdentity, PlannerSyncError> {
  const privateKey = decodeBase64(stored.privateKey);
  if (privateKey === null || privateKey.length !== 32) {
    return Effect.fail(new PlannerSyncError({ message: "That identity key could not be read." }));
  }
  const deviceId = deviceIdFrom(stored.publicKey);
  if (deviceId === null) {
    return Effect.fail(
      new PlannerSyncError({ message: "That identity public key is not 32 bytes." }),
    );
  }
  return Effect.succeed({
    deviceId,
    publicKey: stored.publicKey,
    path: IDENTITY_FILE,
    sign: (payload) => encodeBase64(ed.sign(asBytes(payload), privateKey)),
  });
}

/**
 * Load this installation's key, or make the first one.
 *
 * The key is written before it is used: an invitation spent against a key that was
 * never stored would ask somebody to add a device that cannot come back. The host's
 * write is atomic, so a crash leaves the old key or the new one, never half of either.
 */
export function loadOrCreateIdentity(
  files: SyncStoreFiles,
): Effect.Effect<PackSyncIdentity, PlannerSyncError> {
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
      try: () =>
        files.write(
          IDENTITY_FILE,
          new TextEncoder().encode(`${JSON.stringify(created, null, 2)}\n`),
        ),
      catch: (cause) => new PlannerSyncError({ message: describeCause(cause) }),
    });
    return yield* fromStored(created);
  });
}

/** Check an Ed25519 signature against a base64 public key. A malformed value is false. */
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
 * Pairing stays explicit: a link that carries a key is still added by the person,
 * and an unknown code is refused rather than trusted on first use. The sentences
 * are Planner's, because the next action differs by app.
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
  if (resolution.status === "known") return { ok: true, code: resolution.code, contact: resolution.contact };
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
