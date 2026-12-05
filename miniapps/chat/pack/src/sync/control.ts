import { Effect } from "effect";
import type { FilesService, RelayService } from "@suite/miniapp-runtime";
import {
  deriveFriendCode,
  formatFriendLink,
  parseInvite,
  type NewContact,
  type SyncContact,
} from "@suite/sync";
import type { SyncStatus } from "@suite/miniapp-runtime/relay";

import { ChatInviteError, ChatSyncError, describeCause } from "./errors.js";
import { createFilesSyncPort } from "./files.js";
import { loadOrCreateIdentity } from "./identity.js";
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
 * One workspace id per install is deliberate in this slice. It is the same
 * opaque value the relay sees; joining an invitation adopts the inviter's id, so
 * two devices meet in the same group without either one learning the other's
 * conversation id.
 */

const WORKSPACE_FILE = "sync/chat-workspace.json";
const DEVICE_NAME = "Chat";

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

export interface ChatSyncControl {
  pairing(): Effect.Effect<ChatPairingInfo, ChatSyncError>;
  addContact(input: NewContact): Effect.Effect<readonly SyncContact[], ChatSyncError>;
  createInvite(): Effect.Effect<string, ChatSyncError | ChatInviteError>;
  join(link: string, fingerprint?: string): Effect.Effect<void, ChatSyncError | ChatInviteError>;
  connect(address: string, fingerprint?: string): Effect.Effect<SyncStatus, ChatSyncError>;
  disconnect(): Effect.Effect<void, ChatSyncError>;
  publish(update: Uint8Array): Effect.Effect<void, ChatSyncError>;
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

export function createChatSyncControl(options: ChatSyncControlOptions): ChatSyncControl {
  const files = createFilesSyncPort(options.files);
  const pins = new Map<string, string>();
  const updates = new Set<(update: Uint8Array) => void>();
  const statuses = new Set<(status: SyncStatus) => void>();
  const gaps = new Set<(gap: ChatGap) => void>();
  const pairings = new Set<() => void>();

  let service: ChatSyncService | null = null;
  let serviceWorkspace: string | null = null;

  const readWorkspace = Effect.tryPromise({
    try: async (): Promise<string | null> => {
      const bytes = await files.read(WORKSPACE_FILE);
      if (bytes === null) return null;
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<StoredWorkspace>;
        return typeof parsed.workspaceId === "string" && /^[0-9a-f]{64}$/u.test(parsed.workspaceId)
          ? parsed.workspaceId
          : null;
      } catch {
        return null;
      }
    },
    catch: (cause) => failure(describeCause(cause)),
  });

  function writeWorkspace(workspaceId: string): Effect.Effect<void, ChatSyncError> {
    const record: StoredWorkspace = { version: 1, workspaceId };
    return Effect.tryPromise({
      try: () =>
        files.write(WORKSPACE_FILE, new TextEncoder().encode(`${JSON.stringify(record)}\n`)),
      catch: (cause) => failure(describeCause(cause)),
    });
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
    if (fingerprint === undefined || fingerprint.trim() === "") {
      pins.delete(address);
      return;
    }
    pins.set(address, fingerprint.trim());
  }

  /**
   * The one service this install keeps.
   *
   * An invitation names the workspace to adopt. A second, different workspace is
   * refused rather than replacing the first: a person keeps one conversation
   * workspace per installation in this slice.
   */
  function ensureService(desired?: string): Effect.Effect<ChatSyncService, ChatSyncError> {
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
      if (stored === null) yield* writeWorkspace(workspaceId);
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
      return created;
    });
  }

  return {
    pairing: () =>
      Effect.gen(function* () {
        const identity = yield* loadOrCreateIdentity(files);
        const code = deriveFriendCode(identity.publicKey);
        return {
          friendCode: code,
          friendLink: formatFriendLink({ code, publicKey: identity.publicKey }),
          contacts: service?.contacts() ?? [],
          peerCount: service?.members().length ?? 0,
          relayAddress: service?.relayAddress() ?? null,
          relayPin: service?.relayFingerprint() ?? null,
        };
      }),

    addContact: (input) =>
      Effect.gen(function* () {
        const current = yield* ensureService();
        return yield* current.addContact(input);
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
        const current = yield* ensureService(parsed.value.workspaceId);
        yield* current.join(link, fingerprint);
      }),

    connect: (address, fingerprint) =>
      Effect.gen(function* () {
        rememberPin(address, fingerprint);
        const current = yield* ensureService();
        return yield* current.share(address, fingerprint);
      }),

    disconnect: () =>
      Effect.gen(function* () {
        if (service === null) return;
        yield* Effect.tryPromise({
          try: () => service?.dispose() ?? Promise.resolve(),
          catch: (cause) => failure(describeCause(cause)),
        });
      }),

    publish: (update) =>
      Effect.gen(function* () {
        if (service === null) return;
        yield* service.publish(update);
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

    async dispose() {
      await service?.dispose();
      service = null;
      serviceWorkspace = null;
    },
  };
}
