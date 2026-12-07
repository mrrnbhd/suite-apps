import {
  type createDeviceIdentity,
  decodeBase64,
  decodeKeyPackageBytes,
  encodeBase64,
  encodeKeyPackageBytes,
} from "@suite/sync";
import { Effect, Schema } from "effect";

import { SyncStoreError } from "../errors.js";
import { jsonRecord } from "./codecs.js";
import { storePath } from "./paths.js";
import type { SyncStoreFiles } from "./port.js";
import { encodeRecord, loadDisposableRecord, removeRecord, writeRecord } from "./record.js";

/**
 * The identity a device made in order to ask to join, kept until somebody answers.
 *
 * An invitation is spent the moment the relay stores the key package, so the identity behind
 * that key package is the only thing that can open the welcome that comes back. Held in a
 * variable it lasted until the app closed, which is a promise that ends when a window does:
 * quit here and the invitation is gone while the other person adds a device that will never
 * appear. So it goes on disk, keyed by workspace, and the join resumes on launch.
 *
 * **This is the one record a damaged file does not refuse.** A group, a cursor, a relay pin or
 * a contact list that cannot be read loses membership, position, identity or the contact list,
 * so those refuse and say so. A pending join that cannot be read is an invitation to ask for
 * again: clearing it and starting with "nothing pending" costs the person one new invitation,
 * while refusing to start costs every device its sync. The tolerance here is deliberate, not
 * an oversight, and `record.ts` puts the rule where it can be read with the strict one.
 */
export type PendingIdentity = Awaited<ReturnType<typeof createDeviceIdentity>>;

/**
 * The stored shape, as schema.
 *
 * The private keys are base64 in the file and stay base64 here: turning them into bytes is a
 * codec step the store does after the shape matches, because a key that is not base64 is a
 * damaged file rather than a different shape. `host` is a `NonEmptyString`, which subsumes
 * the old `length === 0` check.
 */
const StoredPending = Schema.Struct({
  version: Schema.Literal(1),
  name: Schema.String,
  keyPackage: Schema.String,
  /** The relay this device asked, so the wait can pick up where it left off. */
  host: Schema.NonEmptyString,
  private: Schema.Struct({
    initPrivateKey: Schema.String,
    hpkePrivateKey: Schema.String,
    signaturePrivateKey: Schema.String,
  }),
});

const pendingRecord = jsonRecord(StoredPending, { pretty: true });

/** A join that has not finished yet: what to open the welcome with, and where to wait. */
export interface PendingJoin {
  readonly identity: PendingIdentity;
  readonly host: string;
}

export interface PendingStore {
  load(): Promise<PendingJoin | null>;
  save(identity: PendingIdentity, host: string): Promise<void>;
  clear(): Promise<void>;
}

export interface PendingStoreEffect {
  loadEffect(): Effect.Effect<PendingJoin | null, SyncStoreError>;
  saveEffect(identity: PendingIdentity, host: string): Effect.Effect<void, SyncStoreError>;
  clearEffect(): Effect.Effect<void, SyncStoreError>;
}

/**
 * The identity behind a stored record.
 *
 * A record whose shape matched but whose keys are not base64, or whose key package the MLS
 * library refuses, is damage too: the file exists and cannot be used. It is a `null` here for
 * the same reason a wrong shape is — see the tolerance above — so the two kinds of damage are
 * handled once, by the caller, rather than one of them reaching `construct` and bricking boot.
 */
function identityFrom(
  stored: Schema.Schema.Type<typeof StoredPending>,
): Effect.Effect<PendingIdentity | null> {
  return Effect.gen(function* () {
    const initPrivateKey = decodeBase64(stored.private.initPrivateKey);
    const hpkePrivateKey = decodeBase64(stored.private.hpkePrivateKey);
    const signaturePrivateKey = decodeBase64(stored.private.signaturePrivateKey);
    const keyPackageBytes = decodeBase64(stored.keyPackage);
    if (
      initPrivateKey === null ||
      hpkePrivateKey === null ||
      signaturePrivateKey === null ||
      keyPackageBytes === null
    ) {
      return null;
    }
    // `@suite/sync` throws for a key package it cannot decode; that is damage here too.
    const keyPackage = yield* Effect.try({
      try: () => decodeKeyPackageBytes(keyPackageBytes),
      catch: (cause) => cause,
    }).pipe(Effect.match({ onFailure: () => null, onSuccess: (value) => value }));
    if (keyPackage === null) return null;
    return {
      name: stored.name,
      keyPackage,
      privateKeys: { initPrivateKey, hpkePrivateKey, signaturePrivateKey },
    };
  });
}

export function createPendingStore(
  files: SyncStoreFiles,
  workspaceId: string,
): PendingStore & PendingStoreEffect {
  const target = storePath("pending", workspaceId);

  /** A record this build could not use is cleared, so the next launch is not asked again. */
  const clearDamaged = (): Effect.Effect<null, SyncStoreError> =>
    removeRecord(files, "pending", target).pipe(Effect.as(null));

  const loadEffect = (): Effect.Effect<PendingJoin | null, SyncStoreError> =>
    loadDisposableRecord(files, "pending", target, pendingRecord).pipe(
      Effect.flatMap((stored) =>
        stored === null
          ? Effect.succeed(null)
          : identityFrom(stored).pipe(
              Effect.flatMap((identity) =>
                identity === null
                  ? clearDamaged()
                  : Effect.succeed({ host: stored.host, identity }),
              ),
            ),
      ),
    );

  const saveEffect = (
    identity: PendingIdentity,
    host: string,
  ): Effect.Effect<void, SyncStoreError> =>
    // Deferred, so a key the MLS library refuses is a rejected promise rather than a throw
    // from the call that built it: the miniapp awaits this and catches the rejection.
    Effect.suspend(() => {
      const stored = {
        version: 1 as const,
        name: identity.name,
        keyPackage: encodeBase64(encodeKeyPackageBytes(identity.keyPackage)),
        host,
        private: {
          initPrivateKey: encodeBase64(identity.privateKeys.initPrivateKey),
          hpkePrivateKey: encodeBase64(identity.privateKeys.hpkePrivateKey),
          signaturePrivateKey: encodeBase64(identity.privateKeys.signaturePrivateKey),
        },
      };
      // The port writes through a temporary file: half a key package is not a key package,
      // and a crash should leave the previous attempt intact rather than a file nothing reads.
      return encodeRecord(pendingRecord, stored).pipe(
        Effect.flatMap((bytes) => writeRecord(files, "pending", target, bytes)),
      );
    }).pipe(
      // An identity the library refused while encoding is damage in the argument, reported as
      // a write failure the caller can act on instead of a defect that kills the fiber.
      Effect.catchCause((cause) =>
        Effect.fail(
          new SyncStoreError("pending", "write", cause, "The pending join could not be written."),
        ),
      ),
    );

  const clearEffect = (): Effect.Effect<void, SyncStoreError> =>
    removeRecord(files, "pending", target);

  return {
    load: () => Effect.runPromise(loadEffect()),
    save: (identity, host) => Effect.runPromise(saveEffect(identity, host)),
    clear: () => Effect.runPromise(clearEffect()),
    loadEffect,
    saveEffect,
    clearEffect,
  };
}
