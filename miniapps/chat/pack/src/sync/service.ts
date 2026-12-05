import { Effect } from "effect";
import {
  deriveFriendCode,
  type FriendInvite,
  type FriendInviteBody,
  friendInvitePayload,
  formatFriendLink,
  formatInvite,
  type InviteRecord,
  inviteRecordPayload,
  parseFriendCode,
  parseInvite,
  type RelayMember,
  type RelayWebSocketFactory,
  type SyncContact,
  type NewContact,
} from "@suite/sync";
import {
  createRelaySyncLifecycle,
  createSyncStoresFor,
  type SyncIdentity,
  type SyncStatus,
  type SyncStoreFiles,
} from "@suite/miniapp-runtime/relay";

import { ChatInviteError, ChatSyncError, describeCause } from "./errors.js";
import { createGapObservingFactory } from "./gapSocket.js";
import { deviceIdFrom, loadOrCreateIdentity, resolveInvite } from "./identity.js";

/**
 * One conversation's sync, owned by the miniapp.
 *
 * The lifecycle in `@suite/miniapp-runtime/relay` owns the socket, the durable cursor,
 * the ordered frame queue, reconnect and the pending join. Chat owns the one thing
 * that differs: a conversation is the grant unit, so its MLS group is keyed by an
 * opaque workspace id that is not the conversation id the relay must never see.
 */
export interface ChatSyncOptions {
  readonly files: SyncStoreFiles;
  /** Opaque to the relay. Never the conversation id, title or document id. */
  readonly workspaceId: string;
  readonly deviceName: string;
  /** Test seam; a superapp relay socket in the app. */
  readonly webSocket: RelayWebSocketFactory;
  readonly reconnect?: { readonly delayMs?: number; readonly maxDelayMs?: number } | null;
  readonly now?: () => Date;
}

export interface ChatGap {
  readonly missingFrom: number;
  readonly oldestIndex: number;
}

export interface ChatSyncService {
  identity(): { readonly deviceId: string; readonly publicKey: string };
  friendCode(): string;
  friendLink(): string;
  contacts(): readonly SyncContact[];
  addContact(input: NewContact): Effect.Effect<readonly SyncContact[], ChatSyncError>;
  share(url: string, fingerprint?: string): Effect.Effect<SyncStatus, ChatSyncError>;
  createInvite(
    role: "editor" | "viewer",
    to?: string,
  ): Effect.Effect<string, ChatSyncError | ChatInviteError>;
  join(link: string, fingerprint?: string): Effect.Effect<SyncStatus, ChatSyncError | ChatInviteError>;
  publish(update: Uint8Array): Effect.Effect<void, ChatSyncError>;
  resume(): Effect.Effect<void, ChatSyncError>;
  status(): SyncStatus;
  members(): readonly RelayMember[];
  gap(): ChatGap | null;
  /** The relay this service last used, for the configuration surface. */
  relayAddress(): string | null;
  /** The certificate pin it is using, when the relay is `wss://`. */
  relayFingerprint(): string | null;
  onUpdate(handler: (update: Uint8Array) => void): void;
  onStatus(handler: (status: SyncStatus) => void): void;
  onGap(handler: (gap: ChatGap) => void): void;
  onMembers(handler: () => void): void;
  dispose(): Promise<void>;
}

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;

function failure(cause: unknown): ChatSyncError {
  return new ChatSyncError({ message: describeCause(cause) });
}

function inviteFailure(message: string): ChatInviteError {
  return new ChatInviteError({ reason: message, message });
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function createChatSync(
  options: ChatSyncOptions,
): Effect.Effect<ChatSyncService, ChatSyncError> {
  return Effect.gen(function* () {
    const identity: SyncIdentity = yield* loadOrCreateIdentity(options.files);
    const stores = createSyncStoresFor(options.files, options.workspaceId);
    let contacts = yield* Effect.tryPromise({
      try: () => stores.contacts.load(),
      catch: failure,
    });
    let gap: ChatGap | null = null;
    let updateHandler: ((update: Uint8Array) => void) | null = null;
    let gapHandler: ((gap: ChatGap) => void) | null = null;
    let statusHandler: ((status: SyncStatus) => void) | null = null;
    let membersHandler: (() => void) | null = null;

    const socket = createGapObservingFactory({
      base: options.webSocket,
      cursor: () => stores.cursor.load(),
      onGap: (next) => {
        gap = next;
        gapHandler?.(next);
      },
    });

    const lifecycle = yield* Effect.tryPromise({
      try: () =>
        createRelaySyncLifecycle({
          stores,
          workspaceId: options.workspaceId,
          deviceName: options.deviceName,
          identity: () => identity,
          catchUpOn: "joined",
          reconnect: options.reconnect ?? { delayMs: 50, maxDelayMs: 1_000 },
          webSocketFor: () => socket,
        }),
      catch: failure,
    });

    lifecycle.onUpdate((update) => updateHandler?.(update));
    lifecycle.onStatus((status) => statusHandler?.(status));
    lifecycle.onMembers(() => membersHandler?.());

    const ownCode = deriveFriendCode(identity.publicKey);

    return {
      identity: () => ({ deviceId: identity.deviceId, publicKey: identity.publicKey }),

      friendCode: () => ownCode,

      friendLink: () => formatFriendLink({ code: ownCode, publicKey: identity.publicKey }),

      contacts: () => contacts,

      addContact(input) {
        return Effect.map(
          Effect.tryPromise({
            try: () => stores.contacts.remember(contacts, input),
            catch: failure,
          }),
          (next) => {
            contacts = next;
            return next;
          },
        );
      },

      share(url, fingerprint) {
        if (!/^wss?:\/\//u.test(url)) {
          return Effect.fail(new ChatSyncError({ message: "A relay address starts with ws:// or wss://." }));
        }
        return Effect.tryPromise({
          try: () => lifecycle.connect(url, fingerprint),
          catch: failure,
        });
      },

      createInvite(role, to) {
        return Effect.gen(function* () {
          const relay = lifecycle.client();
          const hostUrl = lifecycle.hostUrl();
          if (relay === null || hostUrl === null) {
            return yield* inviteFailure("Sync is not connected, so there is no invitation to create.");
          }
          const now = options.now?.() ?? new Date();
          const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS).toISOString();
          const inviteId = hex(randomBytes(32));
          let target: string | undefined;
          if (to !== undefined) {
            const parsed = parseFriendCode(to);
            if (!parsed.ok) return yield* inviteFailure(parsed.reason);
            target = parsed.code;
          }
          const unsigned = {
            workspaceId: options.workspaceId,
            inviteId,
            role,
            expiresAt,
            signerId: identity.deviceId,
          };
          const record: InviteRecord = {
            ...unsigned,
            signature: identity.sign(inviteRecordPayload(unsigned)),
          };
          relay.sendInvite(record);

          const body: FriendInviteBody = {
            from: { deviceId: identity.deviceId, publicKey: identity.publicKey },
            relay: { url: hostUrl, fingerprint: lifecycle.relayFingerprint() },
            workspace: options.workspaceId,
            invite: inviteId,
            ...(target === undefined ? {} : { to: target }),
            expiresAt,
            nonce: hex(randomBytes(16)),
          };
          const friend: FriendInvite = {
            ...body,
            signature: identity.sign(friendInvitePayload(body)),
          };
          return formatInvite({
            host: hostUrl,
            workspaceId: options.workspaceId,
            inviteId,
            friend,
          });
        });
      },

      join(link, fingerprint) {
        return Effect.gen(function* () {
          const parsed = parseInvite(link);
          if (!parsed.ok) return yield* inviteFailure(parsed.reason);
          if (parsed.value.workspaceId !== options.workspaceId) {
            return yield* inviteFailure("That invitation is for another conversation.");
          }
          if (parsed.value.friend === undefined) {
            return yield* inviteFailure("That invitation has no signed identity; ask for a new one.");
          }
          const friend = parsed.value.friend;
          const now = options.now?.() ?? new Date();
          const resolved = resolveInvite(friend, contacts, ownCode, now);
          if (!resolved.ok) return yield* inviteFailure(resolved.reason);
          contacts = yield* Effect.tryPromise({
            try: () => stores.contacts.noteSeen(contacts, friend, now),
            catch: failure,
          });

          const result = yield* Effect.tryPromise({
            try: () =>
              lifecycle.requestJoin({
                host: parsed.value.host,
                inviteId: parsed.value.inviteId,
                ...(fingerprint === undefined ? {} : { fingerprint }),
              }),
            catch: failure,
          });
          if (!result.ok) return yield* inviteFailure(result.reason);
          return result.status;
        });
      },

      publish(update) {
        return Effect.tryPromise({
          try: () => lifecycle.publish(update),
          catch: failure,
        });
      },

      resume() {
        return Effect.tryPromise({
          try: () => lifecycle.resume().then(() => undefined),
          catch: failure,
        });
      },

      status: () => lifecycle.status(),

      members: () => lifecycle.members(),

      gap: () => gap,

      relayAddress: () => lifecycle.hostUrl(),

      relayFingerprint: () => lifecycle.relayFingerprint(),

      onUpdate(handler) {
        updateHandler = handler;
      },

      onStatus(handler) {
        statusHandler = handler;
      },

      onGap(handler) {
        gapHandler = handler;
      },

      onMembers(handler) {
        membersHandler = handler;
      },

      dispose: () => lifecycle.disconnect(),
    };
  });
}

/** The device id a public key implies, exposed for a contact form. */
export { deviceIdFrom };
