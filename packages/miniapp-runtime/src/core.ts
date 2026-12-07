import {
  addDevice,
  applyCommit,
  createDeviceIdentity,
  createRelayClient,
  createWorkspaceGroup,
  type DeviceGroup,
  decodeBase64,
  decodeKeyPackageBytes,
  type EphemeralMessage,
  encodeBase64,
  encodeKeyPackageBytes,
  type Frame,
  frameRejection,
  isLoopbackRelayUrl,
  joinWorkspaceGroup,
  normaliseFingerprint,
  open as openMessage,
  type RelayClient,
  type RelayClientHandlers,
  type RelayMember,
  type RelayWebSocketFactory,
  roleRecordPayload,
  seal,
  signFrame,
} from "@suite/sync";
import { Effect, type Fiber, Option, Result, Schema, Semaphore } from "effect";

import { SyncGroupError, type SyncGroupOperation, SyncStoreError } from "./errors.js";
import type { SyncStores } from "./stores/index.js";

/**
 * The pin sentences, duplicated here so the shared lifecycle has no `node:` import.
 *
 * `@suite/sync/node` exports the same two lines for the Electron superapps. A miniapp cannot import
 * that module — it reaches for `node:crypto` and `node:tls` — so the words live beside the
 * rule they explain and the two copies are asserted equal in the sync-desktop tests.
 */
export const PIN_REQUIRED_MESSAGE =
  "This relay uses wss://, so its certificate fingerprint is required. " +
  "Copy the SHA-256 fingerprint line suite-sync prints at startup.";
export const PIN_MALFORMED_MESSAGE =
  "That is not a certificate fingerprint. Copy the SHA-256 fingerprint line suite-sync prints at startup.";

/**
 * A refusal from the pin, carrying a sentence a person can act on.
 *
 * A tagged error rather than a hand-rolled `Error` subclass: the sentence is the `message` a
 * dialog shows, and the tag lets the lifecycle recover it with `catchTag`. It keeps its
 * `Error` identity and its name because a miniapp's own socket adapter constructs one to
 * refuse a host that granted no relay capability, and the core recognises that refusal by
 * name across a bundle boundary.
 */
export class RelayPinError extends Schema.TaggedError<RelayPinError>()("RelayPinError", {
  message: Schema.String,
}) {
  constructor(message: string) {
    super({ message });
    // The name is the portable half of the refusal across a bundle boundary, where the class
    // identity is not shared. An Error subclass does not get it from the tag alone.
    this.name = "RelayPinError";
  }
}

/**
 * A final refusal from either side of the bridge.
 *
 * The Node socket throws `@suite/sync/node`'s class, and a miniapp's adapter throws either its own
 * `RelayPinError` or a subclass. The names are the portable part: a bundle cannot share a class
 * identity across an alias, and Planner's capability refusal deliberately extends its pin error
 * so the lifecycle stops rather than retrying. Both names are accepted, and the reason reaches
 * the person.
 */
function isPinRefusal(error: unknown): error is Error {
  if (!(error instanceof Error)) return false;
  const tag = (error as { readonly _tag?: unknown })._tag;
  return (
    tag === "RelayPinError" ||
    error.name === "RelayPinError" ||
    error.name === "RelayCapabilityRefused"
  );
}

/** How the core opens a socket: the caller supplies the implementation and its pin. */
export type OpenSyncWebSocket = (fingerprint: string | null) => RelayWebSocketFactory;

/**
 * What sync is doing, as one value.
 *
 * Structurally the same union both apps already expose to their renderers. It lives here
 * because the lifecycle owns the transitions; each app keeps its own alias at the IPC edge.
 */
export type SyncStatus =
  | { readonly state: "off" }
  | { readonly state: "connecting" }
  | { readonly state: "syncing"; readonly count: number }
  | { readonly state: "asleep"; readonly reason: string }
  | { readonly state: "refused"; readonly reason: string }
  | { readonly state: "waiting" }
  | { readonly state: "removed" };

/**
 * The relay pin a caller asked for, or the sentence that kept it from being taken.
 *
 * A refused pin is not an error a caller composes with: it is a state the person has to read.
 * Keeping the two outcomes in one value means every entry point reports it the same way.
 */
type PinOutcome =
  | { readonly ok: true; readonly pin: string | null }
  | { readonly ok: false; readonly reason: string };

/** The installation key the lifecycle signs with. The app owns the file and the key. */
export interface SyncIdentity {
  /** SHA-256 of the raw Ed25519 public key, lower-case hex. */
  readonly deviceId: string;
  /** Base64 of the 32 raw Ed25519 bytes. */
  readonly publicKey: string;
  sign(payload: Uint8Array | string): string;
}

/** A join the app has already accepted, before the key package is sent. */
export interface PreparedJoin {
  readonly host: string;
  readonly inviteId: string;
  /** A pin the person typed, which wins over the stored one. */
  readonly fingerprint?: string;
}

export type JoinRequestResult =
  | { readonly ok: true; readonly status: SyncStatus }
  | { readonly ok: false; readonly reason: string };

/**
 * The relay policy the app chooses.
 *
 * `null` is a deliberate "no automatic retry": Canvas has none today, and turning one on
 * would change what a closed socket means to its dialog. Planner passes both delays and
 * keeps the doubling wait it already had.
 */
export interface ReconnectPolicy {
  readonly delayMs?: number;
  readonly maxDelayMs?: number;
}

export interface SyncLifecycleOptions {
  /** The app's stores, rooted at that app's data directory. */
  readonly stores: SyncStores;
  readonly workspaceId: string;
  /** What this device is called on the other person's screen. */
  readonly deviceName: string;
  /** Read the current installation key; a recovery file may replace it. */
  readonly identity: () => SyncIdentity;
  readonly webSocket?: RelayWebSocketFactory;
  /** `null` (the default) leaves a closed socket closed. */
  readonly reconnect?: ReconnectPolicy | null;
  /**
   * When to ask for frames after the cursor.
   *
   * Planner asks after `joined`, because a `since` sent before the relay has answered `join`
   * is refused. Canvas has always asked as soon as the client exists and its tests drive that
   * order, so the difference is kept rather than silently rewritten.
   */
  readonly catchUpOn?: "connect" | "joined";
  /**
   * Seal a document update inside the ordered queue.
   *
   * Planner already serialises publish against incoming frames because sealing and opening
   * both move the MLS state. Canvas has always published outside its frame queue, so the
   * default here is the safe policy and Canvas opts out to keep its current ordering.
   *
   * **Known limitation: `false` is not safe for concurrent publishes.** `seal` reads the
   * current group and `replaceGroup` writes the advanced one back, so two publishes that
   * overlap around that await can seal from the same epoch; the second `replaceGroup` then
   * discards the first's ratchet advance. MLS refuses the *second* message from a stale
   * epoch, so this surfaces as a dropped update rather than a silent fork, and a peer sees
   * one of the two. The fix is to give `sealPublish` its own one-permit `Semaphore` for the
   * `false` path — not to reuse `queue`, because Canvas opted out of frame-queue ordering on
   * purpose. That changes what a closed socket means to Canvas's dialog, so it is a decision
   * to take with the app rather than a refactor to land behind it. Tracked in #630.
   */
  readonly serialisePublish?: boolean;
  /** How long a revoke waits for the numbered echo of its commit. */
  readonly echoTimeoutMs?: number;
  /** The app's presence opener, when it has one (Canvas). */
  readonly onEphemeral?: (message: EphemeralMessage) => void;
  /** Called whenever the group state is replaced, so an app can drop derived keys. */
  readonly onGroupChanged?: () => void;
  /** Called once, when a first share creates the group and marks it owned. */
  readonly onGroupCreated?: (context: {
    readonly group: DeviceGroup;
    readonly url: string;
  }) => Promise<void> | void;
}

/**
 * The part of desktop sync that is the same in both apps.
 *
 * It owns the socket, the relay pin, the durable cursor, the pending join, the ordered frame
 * queue and the reconnect policy. It does not own the app's identity file, its contacts
 * decision, its capability surface or its IPC names: the app passes those in and keeps them.
 *
 * The methods stay `Promise`-returning because the three miniapps already await them. Each is
 * a `runPromise` edge over the `…Effect` member beside it; converting the call sites is the
 * miniapps' own slice.
 */
export interface SyncLifecycle {
  readonly workspaceId: string;
  status(): SyncStatus;
  members(): readonly RelayMember[];
  /** The current group, for an app method that must derive a key from it. */
  group(): DeviceGroup | null;
  /** Whether a join is waiting for its welcome, for an import that must not overwrite one. */
  hasPendingJoin(): boolean;
  /** Whether this device started the group, which a recovery import must not overwrite. */
  createdHere(): boolean;
  /** Replace the group and persist it; the app calls this after an import or a revoke. */
  setGroup(group: DeviceGroup | null): Promise<void>;
  /** The live client, for an app method the lifecycle does not own (invite, presence). */
  client(): RelayClient | null;
  hostUrl(): string | null;
  relayFingerprint(): string | null;
  /** Share or reconnect; creates the group on the first share. */
  connect(url: string, fingerprint?: string): Promise<SyncStatus>;
  disconnect(): Promise<void>;
  /** Pick up a join that was still waiting when the app closed. */
  resume(): Promise<SyncStatus>;
  /** Send the key package for a join the app has already accepted. */
  requestJoin(prepared: PreparedJoin): Promise<JoinRequestResult>;
  /** Seal one document update and send it. */
  publish(update: Uint8Array): Promise<void>;
  /** Publish a local refusal, for a trust decision the app made before connecting. */
  refuse(reason: string): void;
  /** Re-publish `syncing` at the current cursor, after an app-driven group change. */
  refreshStatus(): void;
  /** Wait for the relay to number and echo a frame the app sent. */
  awaitEcho(signature: string): Promise<void>;
  onUpdate(handler: (update: Uint8Array) => void): void;
  onStatus(handler: (status: SyncStatus) => void): void;
  onMembers(handler: () => void): void;
  onJoinedByAnother(handler: () => void): void;
  onConnected(handler: () => void): void;
}

/** The lifecycle with typed effects, for a caller that composes rather than awaits. */
export interface SyncLifecycleEffect {
  setGroupEffect(group: DeviceGroup | null): Effect.Effect<void, SyncStoreError>;
  connectEffect(url: string, fingerprint?: string): Effect.Effect<SyncStatus, SyncStoreError>;
  disconnectEffect(): Effect.Effect<void>;
  resumeEffect(): Effect.Effect<SyncStatus, SyncStoreError>;
  requestJoinEffect(prepared: PreparedJoin): Effect.Effect<JoinRequestResult, SyncStoreError>;
  publishEffect(update: Uint8Array): Effect.Effect<void, SyncStoreError | SyncGroupError>;
  waitForEchoEffect(signature: string): Effect.Effect<void, EchoRefusal>;
}

/**
 * The relay refused the frame a revoke was waiting on.
 *
 * `stale-epoch` is the one refusal worth retrying: the commit was written against an epoch
 * the relay has since moved past. Every other reason means the revoke cannot land as written.
 */
export class EchoRefused extends Schema.TaggedError<EchoRefused>()("EchoRefused", {
  reason: Schema.String,
  message: Schema.String,
}) {
  constructor(reason: string) {
    super({ reason, message: `the host refused the commit: ${reason}` });
  }
}

/** The relay never numbered the frame a revoke was waiting on. */
export class EchoTimeout extends Schema.TaggedError<EchoTimeout>()("EchoTimeout", {
  message: Schema.String,
}) {
  constructor(message = "The host did not confirm that the commit was stored.") {
    super({ message });
  }
}

/** This device was taken out of the workspace before its commit was confirmed. */
export class DeviceRemoved extends Schema.TaggedError<DeviceRemoved>()("DeviceRemoved", {
  message: Schema.String,
}) {
  constructor(message = "This device was removed before the commit was confirmed.") {
    super({ message });
  }
}

/** The socket closed before the relay confirmed a commit. */
export class RelayClosed extends Schema.TaggedError<RelayClosed>()("RelayClosed", {
  message: Schema.String,
}) {
  constructor(message = "The host went away before it confirmed the commit.") {
    super({ message });
  }
}

/** Every way waiting for an echo can end. */
export type EchoRefusal = EchoRefused | EchoTimeout | DeviceRemoved | RelayClosed;

const DEFAULT_RECONNECT_DELAY_MS = 1_000;
const DEFAULT_RECONNECT_MAX_DELAY_MS = 15_000;
const DEFAULT_ECHO_TIMEOUT_MS = 10_000;

/** Plaintext is local only; an address that leaves this machine needs TLS and a pin. */
const PLAINTEXT_REMOTE_MESSAGE =
  "Plaintext sync is only for a relay on this machine. Ask for a wss:// address and its certificate fingerprint.";

/** `@suite/sync` is promise-shaped and can throw; this wraps one call exactly once. */
function groupOperation<A>(
  operation: SyncGroupOperation,
  run: () => Promise<A>,
): Effect.Effect<A, SyncGroupError> {
  return Effect.tryPromise({
    try: run,
    catch: (cause) =>
      new SyncGroupError(
        operation,
        cause instanceof Error && cause.message.length > 0
          ? cause.message
          : "the group operation was refused",
        cause,
      ),
  });
}

/**
 * Build the shared lifecycle.
 *
 * Reading the durable state is the only thing that can fail before the object exists, so
 * creation is an Effect with `SyncStoreError`. The object it returns carries both the
 * `Promise` methods the miniapps call and the `…Effect` methods beside them.
 */
export function createSyncLifecycleCore(
  options: SyncLifecycleOptions,
  openWebSocket: OpenSyncWebSocket,
): Effect.Effect<SyncLifecycle & SyncLifecycleEffect, SyncStoreError> {
  return Effect.gen(function* () {
    const { stores, workspaceId } = options;
    const identity = options.identity;
    const reconnect = options.reconnect ?? null;
    const catchUpOn = options.catchUpOn ?? "joined";
    const serialisePublish = options.serialisePublish ?? true;
    const echoTimeoutMs = options.echoTimeoutMs ?? DEFAULT_ECHO_TIMEOUT_MS;

    let group = yield* stores.group.loadEffect();
    /** This device started this workspace's group, so it may own it if nobody does. */
    let startedHere = yield* stores.group.isOwnedEffect();
    /** A join in flight: the identity whose key package is waiting for a welcome. */
    let pending = yield* stores.pending.loadEffect();
    /**
     * The last frame this device applied, as the relay numbered it.
     *
     * Persisted beside the group, because a count held in a variable means nothing after a
     * restart. `null` means nothing has been applied and the next catch-up starts at 0.
     */
    let cursor = yield* stores.cursor.loadEffect();
    /** The relay this workspace last used, and the certificate it must present. */
    const storedRelay = yield* stores.relay.loadEffect();
    let relayHost: string | null = storedRelay?.host ?? null;
    let pinnedFingerprint: string | null = storedRelay?.fingerprint ?? null;
    let relay: RelayClient | null = null;
    let status: SyncStatus = { state: "off" };
    let updateHandler: ((update: Uint8Array) => void) | null = null;
    let statusHandler: ((status: SyncStatus) => void) | null = null;
    let membersHandler: (() => void) | null = null;
    let joinedHandler: (() => void) | null = null;
    let connectedHandler: (() => void) | null = null;
    /** The address written into a link, remembered from the last connection. */
    let hostUrl: string | null = null;
    /** Who the relay says is here, refreshed on every join and on every role change. */
    let members: readonly RelayMember[] = [];
    /** Set when an owner took this device out, so the socket closing is not read as a fault. */
    let removedByOwner = false;
    /** True after an explicit stop, which a closed socket must not undo. */
    let stopped = true;
    let reconnectFiber: Fiber.Fiber<void, never> | null = null;
    let reconnectAttempt = 0;
    /** Bumped on every connection, so a callback from a closed socket changes nothing. */
    let generation = 0;
    /**
     * A device that asked to be let in, and the role its invitation promised.
     *
     * The relay announces this before it relays the key package, so letting the device in
     * knows what record to write without asking a question the invitation already answered.
     */
    const waitingRoles = new Map<string, RelayMember["role"]>();
    /**
     * One permit for every group operation, in order.
     *
     * Opening a frame and sealing one both change the MLS state. Run them at once and a
     * snapshot that followed a welcome is evaluated before the group exists, or a seal
     * finishes against an epoch an incoming commit has already moved past. A semaphore is a
     * fact about what is running now, not a replayable promise chain, so a successor never
     * re-runs an ancestor.
     */
    const queue = Semaphore.makeUnsafe(1);
    /** A catch-up already asked for, so a burst of out-of-step frames asks once per gap. */
    let catchUpFrom: number | null = null;
    /** Revokes waiting for the numbered echo of a commit, keyed by the commit's signature. */
    const echoWaiters = new Map<
      string,
      { readonly settle: () => void; readonly refuse: (error: EchoRefusal) => void }
    >();

    /** Frames applied, for a status line. The cursor is what a catch-up uses. */
    const applied = (): number => (cursor === null ? 0 : cursor + 1);

    const publishStatus = (next: SyncStatus): void => {
      status = next;
      statusHandler?.(next);
    };

    /**
     * Run one queued unit of work, alone.
     *
     * A failure here must never escape: the queue is the frame callback's spine, and a
     * rejection inside it would become an unhandled one from a socket callback.
     */
    const enqueue = <A, E>(work: Effect.Effect<A, E>): Effect.Effect<void> =>
      Effect.suspend(() => queue.withPermits(1)(work).pipe(Effect.ignoreCause, Effect.asVoid));

    /** Start a socket callback's work on its own fiber, since the client is callback-shaped. */
    const runCallback = <A, E>(work: Effect.Effect<A, E>): void => {
      void Effect.runFork(work.pipe(Effect.ignoreCause));
    };

    /**
     * Ask for the frames after the cursor, when a frame is newer than this device's epoch.
     *
     * A newer frame — even an application frame — means a commit is missing; opening it
     * would either fail or, worse, quietly do nothing while the workspace looks current.
     */
    const requestCatchUp = (): void => {
      if (relay === null) return;
      const from = cursor === null ? 0 : cursor + 1;
      if (catchUpFrom === from) return;
      catchUpFrom = from;
      relay.since(from);
    };

    /** Move the durable cursor, once, in order. A gap is caught up rather than skipped. */
    const advanceCursor = (index: number): Effect.Effect<void, SyncStoreError> =>
      Effect.gen(function* () {
        if (cursor !== null && index <= cursor) return;
        cursor = index;
        catchUpFrom = null;
        yield* stores.cursor.saveEffect(index);
      });

    const replaceGroup = (next: DeviceGroup): Effect.Effect<void, SyncStoreError> =>
      Effect.gen(function* () {
        group = next;
        yield* stores.group.saveEffect(next);
        options.onGroupChanged?.();
      });

    /** This device started this group, so claim the workspace while nobody owns it. */
    const claimOwnership = (): void => {
      if (relay === null || !startedHere) return;
      if (members.some((member) => member.role === "owner")) return;
      const current = identity();
      const unsigned = {
        workspaceId,
        deviceId: current.deviceId,
        role: "owner" as const,
        seq: 0,
        signerId: current.deviceId,
      };
      relay.setRole({ ...unsigned, signature: current.sign(roleRecordPayload(unsigned)) });
    };

    /**
     * Wait for the relay to number and echo the frame that carries a decision.
     *
     * A frame that was sent is not a frame that was stored. The numbered echo is the only
     * thing that says the relay has it, and a revoke that reports success before it is a
     * promise about a key rotation that may still be in flight.
     */
    const waitForEchoEffect = (signature: string): Effect.Effect<void, EchoRefusal> =>
      Effect.suspend(() => {
        // A promise the relay's numbered echo settles. The timeout wins the race, but the
        // waiter stays registered until it does, so an echo that arrives late is still a
        // `resolve` on a promise nobody is waiting on rather than a leak in the map.
        const echoed = new Promise<void>((settle, refuse) => {
          echoWaiters.set(signature, { settle, refuse });
        });
        return Effect.tryPromise({
          try: () => echoed,
          catch: (cause) => cause as EchoRefusal,
        }).pipe(
          Effect.timeoutOption(echoTimeoutMs),
          Effect.ensuring(Effect.sync(() => echoWaiters.delete(signature))),
          Effect.flatMap((settled) =>
            Option.isNone(settled) ? Effect.fail(new EchoTimeout()) : Effect.void,
          ),
        );
      });

    const settleEcho = (signature: string): void => {
      const waiter = echoWaiters.get(signature);
      if (waiter === undefined) return;
      echoWaiters.delete(signature);
      // A socket callback runs outside a fiber, so the waiter is completed directly.
      waiter.settle();
    };

    const rejectEchoes = (error: EchoRefusal): void => {
      for (const signature of [...echoWaiters.keys()]) {
        const waiter = echoWaiters.get(signature);
        if (waiter === undefined) continue;
        echoWaiters.delete(signature);
        waiter.refuse(error);
      }
    };

    /**
     * Decide which certificate this connection must present, and remember it.
     *
     * Plaintext is only for loopback, and a `wss://` address has no fallback: without a pin
     * there is nothing to trust, so the answer is a refusal with the line a person can copy.
     * A supplied pin wins over the stored one, which is how a rotated certificate is entered.
     */
    const resolvePin = (
      url: string,
      supplied: string | undefined,
    ): Effect.Effect<string | null, RelayPinError | SyncStoreError> =>
      Effect.gen(function* () {
        const trimmed = url.trim();
        const lower = trimmed.toLowerCase();
        const secure = lower.startsWith("wss://");
        if (!secure) {
          if (!lower.startsWith("ws://") || !isLoopbackRelayUrl(trimmed)) {
            return yield* new RelayPinError(PLAINTEXT_REMOTE_MESSAGE);
          }
          relayHost = url;
          pinnedFingerprint = null;
          yield* stores.relay.saveEffect({ host: url, fingerprint: null });
          return null;
        }

        const typed = supplied?.trim() ?? "";
        let fingerprint: string | null = null;
        if (typed.length > 0) {
          fingerprint = normaliseFingerprint(typed);
          if (fingerprint === null) return yield* new RelayPinError(PIN_MALFORMED_MESSAGE);
        } else if (relayHost === url && pinnedFingerprint !== null) {
          fingerprint = pinnedFingerprint;
        }
        if (fingerprint === null) return yield* new RelayPinError(PIN_REQUIRED_MESSAGE);

        relayHost = url;
        pinnedFingerprint = fingerprint;
        yield* stores.relay.saveEffect({ host: url, fingerprint });
        return fingerprint;
      });

    /**
     * The pin, or the refusal sentence.
     *
     * `resolvePin` fails with a `RelayPinError` for a malformed or missing pin; every caller
     * turns that into a refusal rather than an error, so the conversion lives here once.
     */
    const pinFor = (
      url: string,
      supplied: string | undefined,
    ): Effect.Effect<PinOutcome, SyncStoreError> =>
      resolvePin(url, supplied).pipe(
        Effect.map((pin): PinOutcome => ({ ok: true, pin })),
        Effect.catchTag("RelayPinError", (refusal) =>
          Effect.succeed<PinOutcome>({ ok: false, reason: refusal.message }),
        ),
      );

    /** Somebody asked to join, so let them in and hand them a copy of the workspace. */
    const admitDevice = (
      frame: Frame,
      role: RelayMember["role"],
      current: DeviceGroup,
    ): Effect.Effect<void, SyncStoreError | SyncGroupError> =>
      Effect.gen(function* () {
        if (relay === null) return;

        const payload = decodeBase64(frame.payload);
        if (payload === null) return;

        const signer = identity();
        const added = yield* groupOperation("add-device", () =>
          addDevice(current, decodeKeyPackageBytes(payload)),
        );
        yield* replaceGroup(added.group);

        relay.send(
          signFrame(signer.sign, {
            kind: "commit",
            workspaceId,
            deviceId: signer.deviceId,
            epoch: added.group.epoch,
            payload: encodeBase64(added.commit),
          }),
        );
        relay.send(
          signFrame(signer.sign, {
            kind: "welcome",
            workspaceId,
            deviceId: signer.deviceId,
            epoch: added.group.epoch,
            payload: encodeBase64(added.welcome),
          }),
        );

        // The role the invitation granted. Without it the device is in the group but may not
        // write, which reads as a broken workspace rather than a missing step.
        const unsigned = {
          workspaceId,
          deviceId: frame.deviceId,
          role,
          seq: 0,
          signerId: signer.deviceId,
        };
        relay.setRole({ ...unsigned, signature: signer.sign(roleRecordPayload(unsigned)) });

        // Now the document itself, which is what a device that cannot read anything from before
        // it joined actually needs.
        joinedHandler?.();
      });

    /**
     * Somebody else changed who is in the group, so move to the epoch they made.
     *
     * Without this a member is left at the epoch it joined in: it would read nothing that came
     * after an Add or a Remove and would never say so, because a frame it cannot open is not
     * an error.
     */
    const applyCommitFromPeer = (
      frame: Frame,
      current: DeviceGroup,
    ): Effect.Effect<void, SyncStoreError> =>
      Effect.gen(function* () {
        const payload = decodeBase64(frame.payload);
        if (payload === null) return;
        // A commit this device cannot apply is one it is already past, or one for a group it
        // is no longer in. Neither is worth telling a person about.
        const committed = yield* groupOperation("apply-commit", () =>
          applyCommit(current, payload),
        ).pipe(Effect.catchTag("SyncGroupError", () => Effect.succeed(null)));
        if (committed === null) return;
        yield* replaceGroup(committed.group);
      });

    /** This device was let in, so take the welcome and become part of the group. */
    const acceptWelcome = (frame: Frame): Effect.Effect<void, SyncStoreError> =>
      Effect.gen(function* () {
        if (pending === null) return;
        const payload = decodeBase64(frame.payload);
        if (payload === null) return;

        const waiting = pending;
        const joined = yield* groupOperation("join", () =>
          joinWorkspaceGroup(payload, waiting.identity),
        ).pipe(Effect.catchTag("SyncGroupError", () => Effect.succeed(null)));
        if (joined === null) {
          publishStatus({ state: "refused", reason: "That invitation could not be used." });
          return;
        }
        // Persist the group and clear the pending join before forgetting either in memory: a
        // failed write must leave the welcome retryable, not advance the cursor past a group
        // that was never saved. A failure is published, because the frame callback's fiber
        // would otherwise swallow it.
        const stored = yield* Effect.result(
          Effect.gen(function* () {
            yield* replaceGroup(joined);
            yield* stores.pending.clearEffect();
          }),
        );
        if (Result.isFailure(stored)) {
          publishStatus({ state: "refused", reason: stored.failure.message });
          return;
        }
        pending = null;
        publishStatus({ state: "syncing", count: applied() });
        // This copy may have edits made before the invitation arrived. Hand them over now.
        connectedHandler?.();
      });

    /**
     * Apply one frame, and say whether it was consumed.
     *
     * `false` means "do not move the cursor": the frame is newer than this device's epoch,
     * so a commit before it is missing and the answer is to catch up rather than open
     * something the group cannot read yet.
     */
    const applyFrame = (frame: Frame): Effect.Effect<boolean, SyncStoreError> =>
      Effect.gen(function* () {
        // A welcome is the one frame a device with no group is waiting for, so it is handled
        // before any of the epoch reasoning below — the joiner has no epoch to compare against.
        if (frame.kind === "welcome") {
          yield* acceptWelcome(frame);
          return true;
        }

        // A key package is not group traffic: it carries epoch 0 because the asking device has
        // no group, and it is the join request, not a message in the ordering.
        if (frame.kind === "keypackage") {
          // Only a device the relay has just announced, and only once. A key package replayed
          // from the log on connect is a device that is already a member, so adding it again
          // would put a second copy in the tree and a second join on everyone's screen.
          const role = waitingRoles.get(frame.deviceId);
          if (role === undefined) return true;
          waitingRoles.delete(frame.deviceId);
          const current = group;
          if (current !== null) {
            // A group refusing the key package is a request that cannot be granted; the next
            // join attempt from that device is the one that reports it.
            yield* admitDevice(frame, role, current).pipe(
              Effect.catchTag("SyncGroupError", () => Effect.void),
            );
          }
          return true;
        }

        if (group === null) return true;

        // One rule for every frame that is group traffic. Exact equality is right for an
        // application frame; a commit one epoch ahead is how this device moves, and everything
        // else is either already past (drop) or not reachable yet (catch up in index order).
        const current = group;
        const verdict = frameRejection(frame, { workspaceId, epoch: current.epoch });
        if (verdict !== null) {
          // A frame from an epoch this device has left is not late, it is irrelevant; MLS would
          // quietly decrypt it as an old application message rather than refuse it.
          if (verdict === "wrong-workspace" || frame.epoch < current.epoch) return true;
          // Newer, and not the commit that moves us: a commit is missing. Do not open it.
          requestCatchUp();
          return false;
        }

        if (frame.kind === "commit") {
          yield* applyCommitFromPeer(frame, current);
          return true;
        }

        if (frame.kind !== "application") return true;

        const payload = decodeBase64(frame.payload);
        if (payload === null) return true;

        // A frame this device cannot read is not an error worth surfacing: it is what a device
        // that joined later sees of the past, by design.
        const opened = yield* groupOperation("open", () => openMessage(current, payload)).pipe(
          Effect.catchTag("SyncGroupError", () => Effect.succeed(null)),
        );
        if (opened === null) return true;
        yield* replaceGroup(opened.group);
        if (opened.plaintext !== null) updateHandler?.(opened.plaintext);
        return true;
      });

    const clearReconnect = (): void => {
      const fiber = reconnectFiber;
      reconnectFiber = null;
      if (fiber !== null) fiber.interruptUnsafe();
    };

    /**
     * Try the same relay again after it goes away.
     *
     * A relay that is restarted is not a workspace that stopped existing, and a person should
     * not have to reopen the dialog to reconnect. The wait doubles so a relay that is off for
     * the evening is one timer, not a busy loop. A policy of `null` leaves the socket closed.
     */
    const scheduleReconnect = (): void => {
      if (reconnect === null) return;
      if (stopped || hostUrl === null || reconnectFiber !== null) return;
      const base = reconnect.delayMs ?? DEFAULT_RECONNECT_DELAY_MS;
      const ceiling = reconnect.maxDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS;
      const wait = Math.min(base * 2 ** reconnectAttempt, ceiling);
      reconnectAttempt += 1;
      const target = hostUrl;
      const pin = pinnedFingerprint;
      reconnectFiber = Effect.runFork(
        Effect.sleep(wait).pipe(
          Effect.andThen(
            Effect.suspend(() => {
              reconnectFiber = null;
              return connectTo(target, pin);
            }),
          ),
          Effect.ignoreCause,
        ),
      );
    };

    /** One connection's handlers, tagged so a stale socket cannot change the current state. */
    const handlersFor = (connection: number): RelayClientHandlers => {
      const current = (): boolean => connection === generation;
      return {
        onJoined: (info) => {
          if (!current()) return;
          members = info.members;
          claimOwnership();
          publishStatus({ state: "syncing", count: info.frames });
          // Ask only now. A `since` sent before the relay has answered `join` is refused as
          // "not joined", and a refused catch-up is indistinguishable from an empty one.
          if (catchUpOn === "joined") {
            catchUpFrom = null;
            requestCatchUp();
          }
          // Already a member (a first share or a reconnect): hand over a snapshot, because
          // edits made while the socket was down were never published as frames.
          if (group !== null) connectedHandler?.();
        },
        onFrame: (index, frame) => {
          if (!current()) return;
          // The numbered echo says the relay has stored what this device sent, which is what a
          // revoke waits for. It is settled before the frame is applied, because the answer is
          // about the relay's log, not about the local group.
          settleEcho(frame.signature);
          // One at a time, in the order the relay sent them. Applying a frame is not a pure
          // read: opening a welcome creates the group and opening an application message
          // ratchets the secret tree.
          runCallback(
            enqueue(
              Effect.gen(function* () {
                // A frame this device already applied is a replay, not a second change.
                if (cursor !== null && index <= cursor) return;
                // A gap means a frame before this one is missing. Catch up in index order rather
                // than opening something whose commit has not arrived.
                if (cursor !== null && index > cursor + 1) {
                  requestCatchUp();
                  return;
                }
                if (yield* applyFrame(frame)) yield* advanceCursor(index);
              }),
            ),
          );
        },
        onWaiting: (waiting) => {
          if (!current()) return;
          waitingRoles.set(waiting.deviceId, waiting.role);
        },
        onRoster: (roster) => {
          if (!current()) return;
          members = roster.members;
          membersHandler?.();
        },
        onEphemeral: (message) => {
          if (!current()) return;
          options.onEphemeral?.(message);
        },
        onRemoved: () => {
          if (!current()) return;
          removedByOwner = true;
          stopped = true;
          clearReconnect();
          pending = null;
          rejectEchoes(new DeviceRemoved());
          runCallback(stores.pending.clearEffect());
          relay?.close();
          relay = null;
          publishStatus({ state: "removed" });
        },
        onRefused: (reason) => {
          if (!current()) return;
          rejectEchoes(new EchoRefused(reason));
          publishStatus({ state: "refused", reason });
        },
        onError: (code, message) => {
          if (!current()) return;
          publishStatus({ state: "asleep", reason: `${code}: ${message}` });
        },
        onClosed: () => {
          if (!current()) return;
          relay = null;
          // A socket that closes because somebody removed this device is not a relay that
          // went to sleep, and saying so would offer a retry that can never work.
          if (removedByOwner) return;
          rejectEchoes(new RelayClosed());
          publishStatus({ state: "asleep", reason: "the host is not answering" });
          scheduleReconnect();
        },
      };
    };

    const connectTo = (
      url: string,
      fingerprint: string | null,
    ): Effect.Effect<SyncStatus, SyncStoreError> =>
      Effect.gen(function* () {
        if (relay !== null) return status;
        stopped = false;
        removedByOwner = false;
        clearReconnect();
        hostUrl = url;
        publishStatus({ state: "connecting" });
        const connection = ++generation;
        const current = identity();
        // The factory throws before it returns a promise; `tryPromise` catches both paths.
        const opened = yield* Effect.tryPromise({
          try: () =>
            createRelayClient(
              {
                url,
                workspaceId,
                deviceId: current.deviceId,
                publicKey: current.publicKey,
                name: options.deviceName,
                sign: current.sign,
                webSocket: options.webSocket ?? openWebSocket(fingerprint),
              },
              handlersFor(connection),
            ),
          catch: (cause) => cause,
        }).pipe(
          Effect.match({
            onSuccess: (client) => ({ client, failure: null }),
            onFailure: (failure) => ({ client: null, failure }),
          }),
        );

        if (opened.client === null) {
          if (connection !== generation) return status;
          relay = null;
          const { failure } = opened;
          publishStatus(
            isPinRefusal(failure)
              ? { state: "refused", reason: failure.message }
              : {
                  state: "asleep",
                  reason: failure instanceof Error ? failure.message : "the host is not answering",
                },
          );
          if (!isPinRefusal(failure)) scheduleReconnect();
          return status;
        }

        // A disconnect while the socket was opening wins: the client is not ours to keep.
        if (connection !== generation || stopped) {
          opened.client.close();
          return status;
        }
        relay = opened.client;
        reconnectAttempt = 0;
        if (catchUpOn === "connect") {
          catchUpFrom = null;
          requestCatchUp();
        }
        return status;
      });

    /**
     * Turn sync on for this workspace.
     *
     * Sharing a workspace that has never been shared is where its group is made: one member,
     * this device, in the first epoch. That is also what makes this device the owner.
     * Joining somebody else's does not come through here — that group arrives in the welcome.
     */
    const share = (
      url: string,
      fingerprint: string | undefined,
    ): Effect.Effect<SyncStatus, SyncStoreError> =>
      Effect.gen(function* () {
        const resolved = yield* pinFor(url, fingerprint);
        if (!resolved.ok) {
          publishStatus({ state: "refused", reason: resolved.reason });
          return status;
        }
        if (group === null) {
          // One identity, then the group it belongs to; the two calls are one operation, so
          // a failure in either is a `create` that did not happen. A failure is published as a
          // refusal the dialog can show, not returned as the unchanged "off" status.
          const created = yield* Effect.result(
            groupOperation("create", () =>
              createDeviceIdentity(options.deviceName).then((device) =>
                createWorkspaceGroup(workspaceId, device),
              ),
            ),
          );
          if (Result.isFailure(created)) {
            publishStatus({ state: "refused", reason: created.failure.message });
            return status;
          }
          const next = created.success;
          group = next;
          yield* stores.group.saveEffect(next);
          yield* stores.group.markOwnedEffect();
          startedHere = true;
          options.onGroupChanged?.();
          yield* Effect.tryPromise({
            try: () => Promise.resolve(options.onGroupCreated?.({ group: next, url })),
            catch: (cause) =>
              new SyncStoreError(
                "group",
                "write",
                cause,
                "The workspace was created, but the app could not be told.",
              ),
          });
        }
        return yield* connectTo(url, resolved.pin);
      });

    const setGroupEffect = (next: DeviceGroup | null): Effect.Effect<void, SyncStoreError> =>
      Effect.gen(function* () {
        if (next === null) {
          group = null;
          return;
        }
        yield* replaceGroup(next);
      });

    const disconnectEffect = (): Effect.Effect<void> =>
      Effect.sync(() => {
        stopped = true;
        clearReconnect();
        generation += 1;
        relay?.close();
        relay = null;
        publishStatus({ state: "off" });
      });

    const resumeEffect = (): Effect.Effect<SyncStatus, SyncStoreError> =>
      Effect.gen(function* () {
        if (pending === null || relay !== null) return status;
        const waitingHost = pending.host;
        const resolved = yield* pinFor(waitingHost, undefined);
        if (!resolved.ok) {
          publishStatus({ state: "refused", reason: resolved.reason });
          return status;
        }
        yield* connectTo(waitingHost, resolved.pin);
        if (relay === null) return status;
        publishStatus({ state: "waiting" });
        return status;
      });

    /**
     * The key package is persisted the moment it is made. An invitation is spent when the
     * relay stores it, so quitting before the welcome would otherwise leave the other
     * person adding a device that never appears.
     */
    const requestJoinEffect = (
      prepared: PreparedJoin,
    ): Effect.Effect<JoinRequestResult, SyncStoreError> =>
      Effect.gen(function* () {
        const resolved = yield* pinFor(prepared.host, prepared.fingerprint);
        if (!resolved.ok) {
          return { ok: false, reason: resolved.reason };
        }

        yield* connectTo(prepared.host, resolved.pin);
        if (relay === null) return { ok: true, status };

        const current = identity();
        // The group's credential is the device id, not the name: names are cosmetic and two
        // devices may share one, but removing the wrong device is not a cosmetic mistake.
        const asked = yield* groupOperation("identity", () =>
          createDeviceIdentity(current.deviceId),
        ).pipe(
          // An identity the MLS library refuses is a request that cannot be made; the lifecycle
          // reports it as a refused join rather than a thrown one.
          Effect.catchTag("SyncGroupError", () => Effect.succeed(null)),
        );
        if (asked === null) {
          return { ok: false, reason: "This device could not prepare a join request." };
        }
        pending = { identity: asked, host: prepared.host };
        yield* stores.pending.saveEffect(asked, prepared.host);
        const header = {
          kind: "keypackage" as const,
          workspaceId,
          deviceId: current.deviceId,
          epoch: 0,
          payload: encodeBase64(encodeKeyPackageBytes(asked.keyPackage)),
        };
        relay.sendKeyPackage({
          inviteId: prepared.inviteId,
          deviceId: current.deviceId,
          publicKey: current.publicKey,
          name: options.deviceName,
          frame: signFrame(current.sign, header),
        });
        publishStatus({ state: "waiting" });
        return { ok: true, status };
      });

    /**
     * Seal and send one update.
     *
     * The update is a parameter, never shared state. Canvas publishes without taking the queue
     * (its tests drive that ordering), so two calls can overlap; a field read at seal time
     * would let the second publish send the first one's bytes. The ordering is what the
     * parameter protects, and no test here proves it — the concurrent-seal hazard is a
     * separate, documented limitation above.
     */
    const sealPublish = (
      update: Uint8Array,
    ): Effect.Effect<void, SyncStoreError | SyncGroupError> =>
      Effect.gen(function* () {
        const current = group;
        const client = relay;
        if (client === null || current === null) return;
        const signer = identity();
        const sealed = yield* groupOperation("seal", () => seal(current, update));
        yield* replaceGroup(sealed.group);

        const header = {
          kind: "application" as const,
          workspaceId,
          deviceId: signer.deviceId,
          epoch: sealed.group.epoch,
          payload: encodeBase64(sealed.message),
        };
        client.send(signFrame(signer.sign, header));
      });

    const publishEffect = (
      update: Uint8Array,
    ): Effect.Effect<void, SyncStoreError | SyncGroupError> =>
      Effect.suspend(() => {
        const work = sealPublish(update);
        return serialisePublish ? queue.withPermits(1)(work) : work;
      });

    const lifecycle: SyncLifecycle & SyncLifecycleEffect = {
      workspaceId,

      status: () => status,

      members: () => members,

      group: () => group,

      hasPendingJoin: () => pending !== null,

      createdHere: () => startedHere,

      setGroup: (next) => Effect.runPromise(setGroupEffect(next)),

      client: () => relay,

      hostUrl: () => hostUrl,

      relayFingerprint: () => pinnedFingerprint,

      connect: (url, fingerprint) => Effect.runPromise(share(url, fingerprint)),

      disconnect: () => Effect.runPromise(disconnectEffect()),

      resume: () => Effect.runPromise(resumeEffect()),

      requestJoin: (prepared) => Effect.runPromise(requestJoinEffect(prepared)),

      publish: (update) => Effect.runPromise(publishEffect(update)),

      refuse: (reason) => publishStatus({ state: "refused", reason }),

      refreshStatus: () => publishStatus({ state: "syncing", count: applied() }),

      awaitEcho: (signature) => Effect.runPromise(waitForEchoEffect(signature)),

      onUpdate(handler) {
        updateHandler = handler;
      },

      onStatus(handler) {
        statusHandler = handler;
      },

      onMembers(handler) {
        membersHandler = handler;
      },

      onJoinedByAnother(handler) {
        joinedHandler = handler;
      },

      onConnected(handler) {
        connectedHandler = handler;
      },

      setGroupEffect,
      connectEffect: share,
      disconnectEffect,
      resumeEffect,
      requestJoinEffect,
      publishEffect,
      waitForEchoEffect,
    };

    return lifecycle;
  });
}
