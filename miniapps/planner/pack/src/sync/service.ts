import { Effect } from "effect";
import type { FilesService, RelayService } from "@suite/miniapp-runtime";
import {
  createHostRelaySocketFactory,
  createRelaySyncLifecycle,
  createSyncStoresFor,
  RelayPinError,
  type SyncLifecycle,
  type SyncStatus,
  type SyncStores,
} from "@suite/miniapp-runtime/relay";
import {
  deriveFriendCode,
  type FriendInvite,
  type FriendInviteBody,
  formatFriendLink,
  formatInvite,
  friendInvitePayload,
  type InviteRecord,
  inviteRecordPayload,
  isLoopbackRelayUrl,
  type NewContact,
  normaliseFingerprint,
  parseFriendCode,
  parseInvite,
  type RelayWebSocket,
  type RelayWebSocketFactory,
  type SyncContact,
} from "@suite/sync";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import type { SyncInfo, SyncState } from "../core/index.js";
import { PlannerInviteError, PlannerSyncError, describeCause } from "./errors";
import { adoptLegacySyncState, requireSyncFiles } from "./files";
import { createGapObservingFactory, GAP_MESSAGE, type PlannerGap } from "./gap";
import { loadOrCreateIdentity, resolveInvite, type PackSyncIdentity } from "./identity";

/**
 * Planner's sync, in the pack.
 *
 * The document authority is the pack, so the keys and the sealed frames are too.
 * The superapp supplies one narrow service: open a socket to the relay it supervises
 * and move opaque bytes. It never sees a frame's plaintext, a workspace id or a path.
 * Every key, contact, group, cursor and pending join is a file in the pack's own
 * scoped root, not browser storage.
 *
 * The mechanics are `@suite/miniapp-runtime/relay`'s: the group, relay pin, cursor,
 * pending join, ordered frame queue, reconnect policy and retention-gap observation
 * are the same code Chat runs. Planner supplies only what differs: the document's
 * own opaque workspace id, its installation key and its people-facing sentences.
 */
const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** A legacy link carries no signature, so only a loopback demo may still use one. */
const LEGACY_REMOTE_MESSAGE =
  "That is an old invitation without a signature. Ask for a new signed invitation.";

const NO_RELAY_MESSAGE =
  "This host does not offer the relay capability, so this workspace stays local.";

export interface PlannerSyncHost {
  readonly relay?: RelayService | undefined;
  readonly files?: Partial<FilesService> | undefined;
  readonly info?: (() => Promise<{ readonly platform?: string | undefined }>) | undefined;
}

export interface PlannerSyncOptions {
  readonly host: PlannerSyncHost;
  /** The open workspace's own id. The service hashes it into the protocol's id. */
  readonly workspace: () => Promise<string | null>;
  /** Apply one opened update to the local document authority. */
  readonly onDocumentUpdate: (update: Uint8Array) => void | Promise<void>;
  /** The current snapshot to hand a new or reconnecting device. */
  readonly onDocumentSnapshot: () => Uint8Array | null;
  /** Status or membership changed; the bridge pushes a new `SyncInfo`. */
  readonly onChange?: (() => void) | undefined;
  /** Tests pin the clock; production uses the wall clock. */
  readonly now?: (() => Date) | undefined;
  /** Tests drive a real headless relay through this factory instead of a superapp. */
  readonly webSocket?: RelayWebSocketFactory | undefined;
  readonly reconnect?: { readonly delayMs?: number; readonly maxDelayMs?: number } | undefined;
}

export interface PlannerSync {
  info(): Promise<SyncInfo>;
  enable(url: string, fingerprint?: string): Promise<SyncInfo>;
  disable(): Promise<SyncInfo>;
  invite(role: "editor" | "viewer", to?: string): Promise<string | null>;
  join(link: string, fingerprint?: string): Promise<SyncInfo>;
  addContact(input: NewContact): Promise<SyncInfo>;
  removeContact(code: string): Promise<SyncInfo>;
  /** Hand one local document update to the shared lifecycle. Never a path or a key. */
  publish(update: Uint8Array): void;
  /** The open workspace was replaced; the next call builds against its id. */
  workspaceChanged(): Promise<void>;
  dispose(): Promise<void>;
  /** The retention gap this session found, if any. */
  gap(): PlannerGap | null;
}

interface Runtime {
  readonly plannerWorkspaceId: string;
  readonly workspaceId: string;
  readonly identity: PackSyncIdentity;
  readonly stores: SyncStores;
  readonly lifecycle: SyncLifecycle;
  /**
   * The clock this runtime verifies against.
   *
   * It is the one the superapp injected, not the wall clock, so an invitation is
   * checked against the same instant it was issued from. Reading `new Date()` here
   * instead would let an invite written from an injected clock expire against a
   * different one.
   */
  readonly now: () => Date;
  contacts: readonly SyncContact[];
}

export function toSyncWorkspaceId(plannerWorkspaceId: string): string {
  return bytesToHex(sha256(new TextEncoder().encode(`suite-planner/workspace\n${plannerWorkspaceId}`)));
}

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return bytesToHex(buffer);
}

function friendly(status: SyncStatus): SyncState {
  return status;
}

function emptyInfo(status: SyncState = { state: "off" }): SyncInfo {
  return {
    workspaceId: null,
    deviceId: "",
    status,
    members: [],
    friendCode: "",
    friendLink: "",
    contacts: [],
  };
}

function failure(cause: unknown): PlannerSyncError {
  return new PlannerSyncError({ message: describeCause(cause) });
}

function inviteFailure(message: string): PlannerInviteError {
  return new PlannerInviteError({ reason: message, message });
}

/** A socket that refuses a connection on a host with no relay service. */
function refusingSocket(message: string): RelayWebSocket {
  const close: Array<() => void> = [];
  const error: Array<(event: { error?: Error }) => void> = [];
  queueMicrotask(() => {
    for (const listener of error) listener({ error: new RelayPinError(message) });
    for (const listener of close) listener();
  });
  return {
    send: () => undefined,
    close: () => undefined,
    addEventListener(type: string, listener: never) {
      switch (type) {
        case "close":
          close.push(listener as () => void);
          return;
        case "error":
          error.push(listener as (event: { error?: Error }) => void);
          return;
      }
    },
  } as RelayWebSocket;
}

function refusingFactory(message: string): RelayWebSocketFactory {
  return () => refusingSocket(message);
}

export function createPlannerSync(options: PlannerSyncOptions): PlannerSync {
  const { host } = options;
  let runtime: Runtime | null = null;
  let opening: Promise<Runtime> | null = null;
  let gap: PlannerGap | null = null;
  /**
   * Bumped whenever the open workspace is replaced or the service is disposed.
   *
   * A build that started before the bump must not install itself: it belongs to a
   * workspace (or a session) that no longer exists. Without this a build finishing
   * after `workspaceChanged()` would overwrite the new runtime with its lifecycle,
   * and `publish()` would seal the new document's updates against the old group.
   */
  let buildGeneration = 0;
  let disposed = false;
  /** How many switches one call follows before it stops rather than looping. */
  const MAX_WORKSPACE_SWITCHES = 4;

  const run = <A, E>(effect: Effect.Effect<A, E>): Promise<A> => Effect.runPromise(effect);

  function deviceName(): Effect.Effect<string> {
    const info = host.info;
    if (info === undefined) return Effect.succeed("Planner");
    return Effect.tryPromise({ try: () => info(), catch: failure }).pipe(
      Effect.map((facts) =>
        typeof facts.platform === "string" && facts.platform.length > 0
          ? `Planner on ${facts.platform}`
          : "Planner",
      ),
      Effect.orElseSucceed(() => "Planner"),
    );
  }

  function closeRuntime(previous: Runtime): Effect.Effect<void, PlannerSyncError> {
    return Effect.tryPromise({
      try: () => previous.lifecycle.disconnect(),
      catch: failure,
    }).pipe(Effect.ignore);
  }

  function buildRuntime(plannerWorkspaceId: string): Effect.Effect<Runtime, PlannerSyncError> {
    return Effect.gen(function* () {
      const files = yield* requireSyncFiles(host.files);
      const identity = yield* loadOrCreateIdentity(files);
      const workspaceId = toSyncWorkspaceId(plannerWorkspaceId);
      yield* adoptLegacySyncState(files, workspaceId);
      const stores = createSyncStoresFor(files, workspaceId);
      const name = yield* deviceName();

      const relay = host.relay;
      const socketFor = (fingerprint: string | null): RelayWebSocketFactory => {
        if (options.webSocket !== undefined) return options.webSocket;
        if (relay === undefined) return refusingFactory(NO_RELAY_MESSAGE);
        return createHostRelaySocketFactory({ relay, fingerprint });
      };
      const onGap = (next: PlannerGap): void => {
        gap = next;
        const current = runtime;
        if (current !== null) current.lifecycle.refuse(GAP_MESSAGE);
        options.onChange?.();
      };
      // The lifecycle asks for a fresh factory per connection, with the pin it resolved.
      // The gap observer wraps that factory, so it sees the same socket the client does.
      const webSocketFor = (fingerprint: string | null): RelayWebSocketFactory =>
        createGapObservingFactory({
          base: socketFor(fingerprint),
          cursor: () => stores.cursor.load(),
          onGap,
        });

      const lifecycle = yield* Effect.tryPromise({
        try: () =>
          createRelaySyncLifecycle({
            stores,
            workspaceId,
            deviceName: name,
            identity: () => identity,
            catchUpOn: "joined",
            reconnect: options.reconnect ?? {},
            webSocketFor,
            onGroupChanged: () => options.onChange?.(),
          }),
        catch: failure,
      });

      const next: Runtime = {
        plannerWorkspaceId,
        workspaceId,
        identity,
        stores,
        lifecycle,
        // The clock the superapp injected, kept once so issuance and verification
        // cannot disagree about "now".
        now: options.now ?? (() => new Date()),
        contacts: yield* Effect.tryPromise({
          try: () => stores.contacts.load(),
          catch: failure,
        }),
      };

      lifecycle.onUpdate((update) => {
        if (runtime !== next) return;
        void options.onDocumentUpdate(update);
      });
      lifecycle.onStatus(() => {
        if (runtime !== next) return;
        options.onChange?.();
      });
      lifecycle.onMembers(() => {
        if (runtime !== next) return;
        options.onChange?.();
      });
      const handOver = (): void => {
        if (runtime !== next) return;
        const snapshot = options.onDocumentSnapshot();
        if (snapshot !== null) {
          void Effect.runPromise(
            Effect.tryPromise({
              try: () => lifecycle.publish(snapshot),
              catch: failure,
            }).pipe(Effect.ignore),
          );
        }
      };
      lifecycle.onJoinedByAnother(handOver);
      lifecycle.onConnected(handOver);

      // A join that was still waiting when the pack closed picks itself up here.
      void Effect.runPromise(
        Effect.tryPromise({ try: () => lifecycle.resume(), catch: failure }).pipe(Effect.ignore),
      );
      return next;
    });
  }

  /**
   * Build the runtime for the workspace that is open now.
   *
   * A build is asynchronous (it reads the identity, the group and the contacts), and
   * the person can open another workspace while it runs. Two things therefore have to
   * be true when it finishes: it only installs if the workspace it built is still the
   * one that was asked for, and a build that lost the race is closed rather than left
   * to reconnect and publish. A generation counter covers the case a workspace id
   * alone cannot: `workspaceChanged()` may leave the id the same (a reload), and a
   * build that started before it must still not install over the new runtime.
   */
  function ensure(): Effect.Effect<Runtime, PlannerSyncError> {
    return Effect.gen(function* () {
      const plannerWorkspaceId = yield* Effect.tryPromise({
        try: () => options.workspace(),
        catch: failure,
      });
      if (plannerWorkspaceId === null) {
        return yield* new PlannerSyncError({ message: "No workspace is open." });
      }
      return yield* ensureWorkspace(plannerWorkspaceId, 0);
    });
  }

  function ensureWorkspace(
    plannerWorkspaceId: string,
    attempt: number,
  ): Effect.Effect<Runtime, PlannerSyncError> {
    return Effect.gen(function* () {
      if (disposed || attempt > MAX_WORKSPACE_SWITCHES) {
        return yield* new PlannerSyncError({
          message: disposed
            ? "Sync has been closed."
            : "The open workspace kept changing, so sync did not start. Try again.",
        });
      }
      const current = runtime;
      if (current !== null && current.plannerWorkspaceId === plannerWorkspaceId) return current;
      if (opening === null) {
        const previous = current;
        const generation = buildGeneration;
        runtime = null;
        gap = null;
        opening = Effect.runPromise(
          Effect.gen(function* () {
            if (previous !== null) yield* closeRuntime(previous);
            const built = yield* buildRuntime(plannerWorkspaceId);
            // A switch or a dispose during the build owns the outcome now. The build
            // still resolves, so the caller can compare ids, but it is never installed
            // and its lifecycle is closed before it can reconnect or publish.
            if (buildGeneration !== generation || disposed) {
              yield* closeRuntime(built);
              return built;
            }
            runtime = built;
            return built;
          }),
        ).finally(() => {
          opening = null;
        });
      }
      const pending = opening;
      if (pending === null) return yield* new PlannerSyncError({ message: "No workspace is open." });
      const built = yield* Effect.tryPromise({ try: () => pending, catch: failure });
      if (built.plannerWorkspaceId === plannerWorkspaceId && runtime === built) return built;

      // A build for another workspace finished first. Drop it before building the one
      // that was asked for, so two builds cannot race to assign `runtime`.
      if (runtime === built) runtime = null;
      yield* closeRuntime(built);
      return yield* ensureWorkspace(plannerWorkspaceId, attempt + 1);
    });
  }

  function infoOf(current: Runtime, status: SyncState = friendly(current.lifecycle.status())): SyncInfo {
    const friendCode = deriveFriendCode(current.identity.publicKey);
    return {
      workspaceId: current.workspaceId,
      deviceId: current.identity.deviceId,
      status,
      members: current.lifecycle.members().map((member) => ({
        deviceId: member.deviceId,
        name: member.name,
        role: member.role,
      })),
      friendCode,
      friendLink: formatFriendLink({ code: friendCode, publicKey: current.identity.publicKey }),
      contacts: current.contacts.map((contact) => ({
        code: contact.code,
        name: contact.name,
        addedAt: contact.addedAt,
        trusted: contact.trusted,
        ...(contact.deviceId === undefined ? {} : { deviceId: contact.deviceId }),
        ...(contact.publicKey === undefined ? {} : { publicKey: contact.publicKey }),
        ...(contact.lastSeenAt === undefined ? {} : { lastSeenAt: contact.lastSeenAt }),
      })),
    };
  }

  function refusal(reason: string): SyncInfo {
    if (runtime === null) return emptyInfo({ state: "refused", reason });
    return infoOf(runtime, { state: "refused", reason });
  }

  return {
    info() {
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          return infoOf(current);
        }).pipe(Effect.orElseSucceed(() => emptyInfo({ state: "off" }))),
      );
    },

    enable(url, fingerprint) {
      if (host.relay === undefined && options.webSocket === undefined) {
        return Promise.resolve(refusal(NO_RELAY_MESSAGE));
      }
      if (!/^wss?:\/\//u.test(url)) {
        return Promise.resolve(refusal("A relay address starts with ws:// or wss://."));
      }
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          gap = null;
          const status = yield* Effect.tryPromise({
            try: () => current.lifecycle.connect(url, fingerprint),
            catch: failure,
          });
          options.onChange?.();
          return infoOf(current, status);
        }).pipe(
          Effect.matchEffect({
            onSuccess: (info) => Effect.succeed(info),
            onFailure: (error) => Effect.succeed(refusal(error.message)),
          }),
        ),
      );
    },

    disable() {
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          yield* Effect.tryPromise({
            try: () => current.lifecycle.disconnect(),
            catch: failure,
          });
          gap = null;
          options.onChange?.();
          return infoOf(current, { state: "off" });
        }).pipe(
          Effect.orElseSucceed(() =>
            runtime === null
              ? emptyInfo({ state: "off" })
              : infoOf(runtime, { state: "off" }),
          ),
        ),
      );
    },

    invite(role, to) {
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          const relay = current.lifecycle.client();
          const hostUrl = current.lifecycle.hostUrl();
          if (relay === null || hostUrl === null) {
            return yield* inviteFailure("Sync is not connected, so no invitation was written.");
          }

          const expiresAt = new Date(current.now().getTime() + INVITE_LIFETIME_MS).toISOString();
          const inviteId = randomHex(32);
          let target: string | undefined;
          if (to !== undefined) {
            const parsedTo = parseFriendCode(to);
            if (!parsedTo.ok) return yield* inviteFailure(parsedTo.reason);
            target = parsedTo.code;
          }
          const unsigned = {
            workspaceId: current.workspaceId,
            inviteId,
            role,
            expiresAt,
            signerId: current.identity.deviceId,
          };
          const record: InviteRecord = {
            ...unsigned,
            signature: current.identity.sign(inviteRecordPayload(unsigned)),
          };
          relay.sendInvite(record);

          const body: FriendInviteBody = {
            from: {
              deviceId: current.identity.deviceId,
              publicKey: current.identity.publicKey,
            },
            relay: { url: hostUrl, fingerprint: current.lifecycle.relayFingerprint() },
            workspace: current.workspaceId,
            invite: inviteId,
            ...(target === undefined ? {} : { to: target }),
            expiresAt,
            nonce: randomHex(16),
          };
          const friend: FriendInvite = {
            ...body,
            signature: current.identity.sign(friendInvitePayload(body)),
          };
          return formatInvite({
            host: hostUrl,
            workspaceId: current.workspaceId,
            inviteId,
            friend,
          });
        }),
      );
    },

    join(link, fingerprint) {
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          const parsed = parseInvite(link);
          if (!parsed.ok) return yield* inviteFailure(parsed.reason);
          if (parsed.value.workspaceId !== current.workspaceId) {
            return yield* inviteFailure(
              "That invitation is for another workspace. Open a copy of the same workspace first.",
            );
          }
          if (current.lifecycle.group() !== null) {
            return yield* inviteFailure("This device is already in this workspace.");
          }
          if (parsed.value.friend === undefined && !isLoopbackRelayUrl(parsed.value.host)) {
            return yield* inviteFailure(LEGACY_REMOTE_MESSAGE);
          }

          let suppliedPin = fingerprint;
          const friend = parsed.value.friend;
          if (friend !== undefined) {
            const resolution = resolveFriendInviteFor(current, friend);
            if (!resolution.ok) return yield* inviteFailure(resolution.reason);
            current.contacts = yield* Effect.tryPromise({
              try: () => current.stores.contacts.noteSeen(current.contacts, friend),
              catch: failure,
            });

            if (friend.relay.fingerprint !== null && suppliedPin !== undefined) {
              const typed = normaliseFingerprint(suppliedPin);
              if (typed !== null && typed !== friend.relay.fingerprint) {
                return yield* inviteFailure(
                  "That invitation's certificate does not match the one in the field. Ask for a fresh invitation.",
                );
              }
            }
            suppliedPin = friend.relay.fingerprint ?? suppliedPin;
          }

          const requested = yield* Effect.tryPromise({
            try: () =>
              current.lifecycle.requestJoin({
                host: parsed.value.host,
                inviteId: parsed.value.inviteId,
                ...(suppliedPin === undefined ? {} : { fingerprint: suppliedPin }),
              }),
            catch: failure,
          });
          if (!requested.ok) return yield* inviteFailure(requested.reason);
          options.onChange?.();
          return infoOf(current, requested.status);
        }),
      );
    },

    addContact(input) {
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          current.contacts = yield* Effect.tryPromise({
            try: () => current.stores.contacts.remember(current.contacts, input),
            catch: failure,
          });
          options.onChange?.();
          return infoOf(current);
        }),
      );
    },

    removeContact(code) {
      return run(
        Effect.gen(function* () {
          const current = yield* ensure();
          current.contacts = yield* Effect.tryPromise({
            try: () => current.stores.contacts.forget(current.contacts, code),
            catch: failure,
          });
          options.onChange?.();
          return infoOf(current);
        }),
      );
    },

    publish(update) {
      const current = runtime;
      if (current === null) return;
      void Effect.runPromise(
        Effect.tryPromise({
          try: () => current.lifecycle.publish(update),
          catch: failure,
        }).pipe(Effect.ignore),
      );
    },

    workspaceChanged() {
      return run(
        Effect.gen(function* () {
          const previous = runtime;
          buildGeneration += 1;
          runtime = null;
          gap = null;
          if (previous !== null) yield* closeRuntime(previous);
        }),
      );
    },

    dispose() {
      return run(
        Effect.gen(function* () {
          const previous = runtime;
          disposed = true;
          buildGeneration += 1;
          runtime = null;
          opening = null;
          gap = null;
          if (previous !== null) yield* closeRuntime(previous);
        }),
      );
    },

    /**
     * The retention gap this session found, or null.
     *
     * The refusal it publishes is not sticky: `enable()` clears the gap and asks the
     * lifecycle to connect again, so a person who has copied the file from a peer can
     * retry without reloading the app.
     */
    gap() {
      return gap;
    },
  };
}

/** Resolve a signed invite against this installation's contacts, with Planner's words. */
function resolveFriendInviteFor(
  current: Runtime,
  friend: FriendInvite,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const ownCode = deriveFriendCode(current.identity.publicKey);
  const resolution = resolveInvite(friend, current.contacts, ownCode, current.now());
  return resolution.ok ? { ok: true } : { ok: false, reason: resolution.reason };
}
