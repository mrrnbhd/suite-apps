import { Effect, Option } from "effect";
import type { FilesService, RelayService } from "@suite/miniapp-runtime";
import {
  deriveFriendCode,
  formatFriendLink,
  parseInvite,
  type NewContact,
  type SyncContact,
} from "@suite/sync";
import { createSyncStoresFor, type SyncStatus } from "@suite/miniapp-runtime/relay";

import { ChatInviteError, ChatSyncError, describeCause } from "./errors.js";
import { createFilesSyncPort } from "./files.js";
import { loadOrCreateIdentity, resolveInvite } from "./identity.js";
import { createChatSync, type ChatGap, type ChatSyncService } from "./service.js";
import { createHostRelayWebSocketFactory } from "./transport.js";

/**
 * Chat's pairing and relay, in one small controller.
 *
 * The transport itself is the proven two-instance path in `service.ts`. This
 * layer gives a person the doors: it keeps the workspace id, the identity file
 * and the contacts in the miniapp's own scoped files, and it exposes the friend
 * code, invitation, join and relay calls the surface renders.
 *
 * Contacts belong to the installation, not to a workspace. Adding somebody must
 * not create a group: the workspace id is adopted only when a device shares,
 * makes an invitation, or joins one that has already verified.
 */

const WORKSPACE_FILE = "sync/chat-workspace.json";
const DEVICE_NAME = "Chat";
/** The contacts store ignores the workspace id; this one never names a real group. */
const CONTACTS_WORKSPACE = "0".repeat(64);

interface StoredWorkspace {
  readonly version: 1;
  readonly workspaceId: string;
}

export interface ChatPairingInfo {
  readonly friendCode: string;
  readonly friendLink: string;
  readonly contacts: readonly SyncContact[];
  readonly peerCount: number;
  readonly relayAddress: string | null;
  readonly relayPin: string | null;
}

export interface StoredRelay {
  readonly address: string | null;
  readonly pin: string | null;
}

export interface ChatSyncControl {
  pairing(): Effect.Effect<ChatPairingInfo, ChatSyncError>;
  relay(): Effect.Effect<StoredRelay, ChatSyncError>;
  addContact(input: NewContact): Effect.Effect<readonly SyncContact[], ChatSyncError>;
  createInvite(): Effect.Effect<string, ChatSyncError | ChatInviteError>;
  join(link: string, fingerprint?: string): Effect.Effect<void, ChatSyncError | ChatInviteError>;
  connect(address: string, fingerprint?: string): Effect.Effect<SyncStatus, ChatSyncError>;
  disconnect(): Effect.Effect<void, ChatSyncError>;
  publish(update: Uint8Array): Effect.Effect<void, ChatSyncError>;
  resume(): Effect.Effect<void, ChatSyncError>;
  cancelJoin(): Effect.Effect<void, ChatSyncError>;
  status(): SyncStatus;
  gap(): ChatGap | null;
  relayAddress(): string | null;
  relayPin(): string | null;
  onUpdate(handler: (update: Uint8Array) => void): void;
  onStatus(handler: (status: SyncStatus) => void): void;
  onGap(handler: (gap: ChatGap) => void): void;
  onPairing(handler: () => void): void;
  dispose(): Promise<void>;
}

export interface ChatSyncControlOptions {
  readonly files: FilesService;
  readonly relay?: RelayService | undefined;
  readonly deviceName?: string;
  readonly now?: () => Date;
  /** Test seam: a socket the suite drives instead of the host relay. */
  readonly webSocket?: Parameters<typeof createChatSync>[0]["webSocket"];
}

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buffer);
  return [...buffer].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function failure(message: string): ChatSyncError {
  return new ChatSyncError({ message });
}

function inviteFailure(message: string): ChatInviteError {
  return new ChatInviteError({ message, reason: message });
}

function promiseFailure(cause: unknown): ChatSyncError {
  return failure(describeCause(cause));
}

export function createChatSyncControl(options: ChatSyncControlOptions): ChatSyncControl {
  const files = createFilesSyncPort(options.files);
  const contacts = createSyncStoresFor(files, CONTACTS_WORKSPACE).contacts;
  const pins = new Map<string, string>();
  const updates = new Set<(update: Uint8Array) => void>();
  const statuses = new Set<(status: SyncStatus) => void>();
  const gaps = new Set<(gap: ChatGap) => void>();
  const pairings = new Set<() => void>();

  let service: ChatSyncService | null = null;
  let serviceWorkspace: string | null = null;
  let opening: Promise<ChatSyncService> | null = null;

  const readWorkspace: Effect.Effect<string | null, ChatSyncError> = Effect.gen(function* () {
    const bytes = yield* Effect.tryPromise({
      try: () => files.read(WORKSPACE_FILE),
      catch: promiseFailure,
    });
    if (bytes === null) return null;
    const parsed = yield* Effect.option(
      Effect.try({
        try: (): unknown => JSON.parse(new TextDecoder().decode(bytes)),
        catch: () => null,
      }),
    );
    if (Option.isNone(parsed)) return null;
    const record = parsed.value as Partial<StoredWorkspace>;
    return typeof record.workspaceId === "string" && /^[0-9a-f]{64}$/u.test(record.workspaceId)
      ? record.workspaceId
      : null;
  });

  function writeWorkspace(workspaceId: string): Effect.Effect<void, ChatSyncError> {
    const record: StoredWorkspace = { version: 1, workspaceId };
    return Effect.tryPromise({
      try: () =>
        files.write(WORKSPACE_FILE, new TextEncoder().encode(`${JSON.stringify(record)}\n`)),
      catch: promiseFailure,
    });
  }

  function loadStoredRelay(workspaceId: string): Effect.Effect<StoredRelay, ChatSyncError> {
    const stores = createSyncStoresFor(files, workspaceId);
    return Effect.tryPromise({
      try: () => stores.relay.load(),
      catch: promiseFailure,
    }).pipe(
      Effect.map((config) => {
        if (config !== null && config.fingerprint !== null) {
          pins.set(config.host, config.fingerprint);
        }
        return {
          address: config?.host ?? null,
          pin: config?.fingerprint ?? null,
        };
      }),
    );
  }

  function attach(created: ChatSyncService): void {
    created.onUpdate((update) => {
      for (const handler of updates) handler(update);
    });
    created.onStatus((status) => {
      for (const handler of statuses) handler(status);
    });
    created.onGap((gap) => {
      for (const handler of gaps) handler(gap);
    });
    created.onMembers(() => {
      for (const handler of pairings) handler();
    });
  }

  function rememberPin(address: string, fingerprint: string | undefined): void {
    const trimmed = fingerprint?.trim() ?? "";
    if (trimmed === "") return;
    pins.set(address, trimmed);
  }

  /** A provisional service from a join that did not land is not kept. */
  function discard(created: ChatSyncService): Effect.Effect<void> {
    return Effect.promise(() => created.dispose()).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          if (service === created) {
            service = null;
            serviceWorkspace = null;
          }
        }),
      ),
    );
  }

  /**
   * The one service this install keeps.
   *
   * `persist` is false for a join: the invitation's workspace id becomes this
   * device's only after the service has verified and accepted it. An existing
   * different workspace is refused rather than replaced.
   */
  function buildService(
    desired?: string,
    persist = true,
  ): Effect.Effect<ChatSyncService, ChatSyncError> {
    return Effect.gen(function* () {
      const stored = yield* readWorkspace;
      const workspaceId = desired ?? stored ?? randomHex(32);
      if (stored !== null && stored !== workspaceId) {
        return yield* failure(
          "This device already belongs to another conversation workspace. Keep this one, or export it and pair on a fresh install.",
        );
      }
      if (service !== null) {
        if (serviceWorkspace === workspaceId) return service;
        return yield* failure(
          "This device already belongs to another conversation workspace. Keep this one, or export it and pair on a fresh install.",
        );
      }
      const seeded = yield* loadStoredRelay(workspaceId);
      if (seeded.address !== null && seeded.pin !== null) {
        pins.set(seeded.address, seeded.pin);
      }
      const created = yield* createChatSync({
        files,
        workspaceId,
        deviceName: options.deviceName ?? DEVICE_NAME,
        webSocket:
          options.webSocket ??
          createHostRelayWebSocketFactory({
            relay: options.relay,
            pinFor: (url) => pins.get(url) ?? null,
          }),
        ...(options.now === undefined ? {} : { now: options.now }),
      });
      service = created;
      serviceWorkspace = workspaceId;
      attach(created);
      if (persist && stored === null) yield* writeWorkspace(workspaceId);
      return created;
    });
  }

  /**
   * One open at a time.
   *
   * Two fresh-install actions used to read a null workspace, generate two ids and
   * write both. The in-flight promise is the lock; a second caller waits for the
   * service the first one built.
   */
  function ensureService(
    desired?: string,
    persist = true,
  ): Effect.Effect<ChatSyncService, ChatSyncError> {
    return Effect.suspend(() => {
      if (opening !== null) {
        return Effect.tryPromise({ try: () => opening as Promise<ChatSyncService>, catch: promiseFailure });
      }
      const started = Effect.runPromise(buildService(desired, persist)).then(
        (value) => {
          opening = null;
          return value;
        },
        (error) => {
          opening = null;
          return Promise.reject(error);
        },
      );
      opening = started;
      return Effect.tryPromise({ try: () => started, catch: promiseFailure });
    });
  }

  return {
    pairing: () =>
      Effect.gen(function* () {
        const identity = yield* loadOrCreateIdentity(files);
        const code = deriveFriendCode(identity.publicKey);
        const known = yield* Effect.tryPromise({
          try: () => contacts.load(),
          catch: promiseFailure,
        });
        const storedRelay =
          service === null
            ? yield* Effect.gen(function* () {
                const workspaceId = yield* readWorkspace;
                return workspaceId === null ? { address: null, pin: null } : yield* loadStoredRelay(workspaceId);
              })
            : { address: service.relayAddress(), pin: service.relayFingerprint() };
        return {
          friendCode: code,
          friendLink: formatFriendLink({ code, publicKey: identity.publicKey }),
          contacts: known,
          peerCount: service?.members().length ?? 0,
          relayAddress: storedRelay.address,
          relayPin: storedRelay.pin,
        };
      }),

    relay: () =>
      Effect.gen(function* () {
        if (service !== null) {
          return { address: service.relayAddress(), pin: service.relayFingerprint() };
        }
        const workspaceId = yield* readWorkspace;
        return workspaceId === null
          ? { address: null, pin: null }
          : yield* loadStoredRelay(workspaceId);
      }),

    addContact: (input) =>
      Effect.gen(function* () {
        const known = yield* Effect.tryPromise({
          try: () => contacts.load(),
          catch: promiseFailure,
        });
        return yield* Effect.tryPromise({
          try: () => contacts.remember(known, input),
          catch: promiseFailure,
        });
      }),

    createInvite: () =>
      Effect.gen(function* () {
        const current = yield* ensureService();
        return yield* current.createInvite("editor");
      }),

    join: (link, fingerprint) =>
      Effect.gen(function* () {
        const parsed = parseInvite(link);
        if (!parsed.ok) return yield* inviteFailure(parsed.reason);
        if (parsed.value.friend === undefined) {
          return yield* inviteFailure("That invitation has no signed identity; ask for a new one.");
        }
        const identity = yield* loadOrCreateIdentity(files);
        const known = yield* Effect.tryPromise({
          try: () => contacts.load(),
          catch: promiseFailure,
        });
        const now = options.now?.() ?? new Date();
        const resolved = resolveInvite(
          parsed.value.friend,
          known,
          deriveFriendCode(identity.publicKey),
          now,
        );
        if (!resolved.ok) return yield* inviteFailure(resolved.reason);

        // The signed envelope carries the pin; a person may also have typed one.
        const pin = fingerprint ?? parsed.value.friend.relay.fingerprint ?? undefined;
        rememberPin(parsed.value.host, pin);

        const stored = yield* readWorkspace;
        if (stored !== null && stored !== parsed.value.workspaceId) {
          return yield* inviteFailure(
            "This device already belongs to another conversation workspace. Keep this one, or export it and pair on a fresh install.",
          );
        }
        const provisional = stored === null && service === null;
        const current = yield* ensureService(parsed.value.workspaceId, false);
        const joined = yield* current.join(link, pin).pipe(
          Effect.tapError(() => (provisional ? discard(current) : Effect.void)),
          Effect.mapError((error) => inviteFailure(error.message)),
        );
        void joined;
        if (stored === null) yield* writeWorkspace(parsed.value.workspaceId);
      }),

    connect: (address, fingerprint) =>
      Effect.gen(function* () {
        rememberPin(address, fingerprint);
        const current = yield* ensureService();
        return yield* current.share(address, fingerprint);
      }),

    disconnect: () =>
      Effect.gen(function* () {
        const current = service;
        if (current === null) return;
        service = null;
        serviceWorkspace = null;
        yield* Effect.promise(() => current.dispose());
      }),

    publish: (update) =>
      Effect.gen(function* () {
        if (service === null) return;
        yield* service.publish(update);
      }),

    resume: () =>
      Effect.gen(function* () {
        const stored = yield* readWorkspace;
        if (stored === null) return;
        const current = yield* ensureService(stored, true);
        yield* current.resume();
      }),

    cancelJoin: () =>
      Effect.gen(function* () {
        const current = service;
        if (current !== null) {
          service = null;
          serviceWorkspace = null;
          yield* Effect.promise(() => current.dispose());
        }
        const stored = yield* readWorkspace;
        if (stored === null) return;
        yield* Effect.tryPromise({
          try: () => files.remove(`sync/pending/${stored}.json`),
          catch: promiseFailure,
        });
      }),

    status: () => service?.status() ?? { state: "off" },

    gap: () => service?.gap() ?? null,

    relayAddress: () => service?.relayAddress() ?? null,

    relayPin: () => service?.relayFingerprint() ?? null,

    onUpdate(handler) {
      updates.add(handler);
    },

    onStatus(handler) {
      statuses.add(handler);
    },

    onGap(handler) {
      gaps.add(handler);
    },

    onPairing(handler) {
      pairings.add(handler);
    },

    dispose() {
      const current = service;
      service = null;
      serviceWorkspace = null;
      return current?.dispose() ?? Promise.resolve();
    },
  };
}
