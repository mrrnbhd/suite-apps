import { normaliseFingerprint } from "@suite/sync";
import { Effect, Schema } from "effect";

import type { SyncStoreError } from "../errors.js";
import { jsonRecord } from "./codecs.js";
import { storePath } from "./paths.js";
import type { SyncStoreFiles } from "./port.js";
import { asWriteFailure, encodeRecord, loadRecord, writeRecord } from "./record.js";

/**
 * Where this workspace's relay lives and which certificate it must present.
 *
 * The pin is configuration, not document state: it belongs to this installation, is written
 * beside the group, and never travels in a frame or into the renderer's storage. A workspace
 * whose relay is `wss://` cannot connect without it.
 */
export interface RelayConfig {
  readonly host: string;
  /** Null only for a plaintext `ws://` relay on loopback. */
  readonly fingerprint: string | null;
}

const StoredRelayConfig = Schema.Struct({
  version: Schema.Literal(1),
  host: Schema.NonEmptyString,
  fingerprint: Schema.NullOr(Schema.String),
});

const relayRecord = jsonRecord(StoredRelayConfig);

export interface RelayConfigStore {
  load(): Promise<RelayConfig | null>;
  save(config: RelayConfig): Promise<void>;
}

export interface RelayConfigStoreEffect {
  loadEffect(): Effect.Effect<RelayConfig | null, SyncStoreError>;
  saveEffect(config: RelayConfig): Effect.Effect<void, SyncStoreError>;
}

/**
 * A stored fingerprint in the one form the relay protocol compares.
 *
 * A hand-edited file may carry a bare digest, colons or the `sha256:` prefix a viewer prints;
 * `normaliseFingerprint` reads all of them and answers null when the value is not a SHA-256
 * digest at all. Null here means "no pin", which for a `wss://` relay is a refusal, not a
 * bypass — the same answer the previous reader gave an unparsable value.
 */
function pinOf(fingerprint: string | null): string | null {
  return fingerprint === null ? null : normaliseFingerprint(fingerprint);
}

/**
 * The relay pin store, rooted at the directory the app owns.
 *
 * The app passes its own root, so two apps keep two pins even when both work on the same
 * workspace: the relay address is an installation's choice, not a document field.
 */
export function createRelayConfigStore(
  files: SyncStoreFiles,
  workspaceId: string,
): RelayConfigStore & RelayConfigStoreEffect {
  const target = storePath("relay", workspaceId);

  const loadEffect = (): Effect.Effect<RelayConfig | null, SyncStoreError> =>
    loadRecord(files, "relay", target, relayRecord).pipe(
      Effect.map((stored) =>
        stored === null ? null : { host: stored.host, fingerprint: pinOf(stored.fingerprint) },
      ),
    );

  const saveEffect = (config: RelayConfig): Effect.Effect<void, SyncStoreError> =>
    // Deferred, for the same reason as everywhere else: a schema refusal must reject the
    // caller's promise, not throw from the call that built it.
    Effect.suspend(() => {
      const stored = {
        version: 1 as const,
        host: config.host,
        fingerprint: config.fingerprint,
      };
      // A pin is not a private key, but it is the trust decision for this workspace; the port
      // keeps it readable only by this account where the platform allows that.
      return encodeRecord(relayRecord, stored).pipe(
        Effect.flatMap((bytes) => writeRecord(files, "relay", target, bytes)),
        // An invalid config (an empty host, a malformed pin) is a refusal the caller can act
        // on, not a defect that escapes the declared `SyncStoreError` channel.
        asWriteFailure("relay"),
      );
    });

  return {
    load: () => Effect.runPromise(loadEffect()),
    save: (config) => Effect.runPromise(saveEffect(config)),
    loadEffect,
    saveEffect,
  };
}
