import { Effect, Option, Schema } from "effect";
import { dateStamp, safeFileName, withPickedFile, withSaveFile } from "@suite/miniapp-runtime";
import type { DocumentsService, FilesService } from "@suite/miniapp-runtime";
import type { NewContact } from "@suite/sync";
import type { SyncStatus } from "@suite/miniapp-runtime/relay";

import { ChatDocument } from "../document.js";
import { openConversation, readExport, importConversation, type ChatSession } from "../runtime.js";
import type { ChatSyncControl, ChatPairingInfo } from "../sync/control.js";
import {
  emptyFiles,
  emptyPairing,
  emptyRelay,
  type ChatConnection,
  type ChatConversation,
  type ChatFilesState,
  type ChatGap,
  type ChatMessage,
  type ChatPairingState,
  type ChatRelayConfigState,
  type ChatState,
} from "./model.js";

/** A sentence a person can act on, in the atom's error channel. */
export class ChatFailure extends Schema.TaggedError<ChatFailure>()("ChatFailure", {
  message: Schema.String,
}) {}

/** One change a surface can merge into the state without reloading the document. */
export interface ChatPatch {
  readonly pairing?: ChatPairingState;
  readonly relay?: ChatRelayConfigState;
  readonly files?: ChatFilesState;
  readonly connection?: ChatConnection;
  readonly gap?: ChatGap | null;
  /** Ask the atom graph to reload the list, after an import or a frame arrived. */
  readonly reload?: boolean;
}

export interface ChatPort {
  /** The first paint, before anything has loaded. A story may seed a ready state. */
  initial(): ChatState;
  load(): Effect.Effect<ChatState, ChatFailure>;
  send(conversationId: string, body: string): Effect.Effect<ChatMessage, ChatFailure>;
  retry(conversationId: string, body: string): Effect.Effect<ChatMessage, ChatFailure>;
  markRead(conversationId: string, messageId: string): Effect.Effect<void, ChatFailure>;
  pairing(): Effect.Effect<ChatPatch, ChatFailure>;
  addContact(input: NewContact): Effect.Effect<ChatPatch, ChatFailure>;
  createInvite(): Effect.Effect<ChatPatch, ChatFailure>;
  joinInvite(link: string): Effect.Effect<ChatPatch, ChatFailure>;
  cancelJoin(): Effect.Effect<ChatPatch, ChatFailure>;
  relayConfig(): Effect.Effect<ChatPatch, ChatFailure>;
  connectRelay(address: string, pin: string): Effect.Effect<ChatPatch, ChatFailure>;
  disconnectRelay(): Effect.Effect<ChatPatch, ChatFailure>;
  exportConversation(conversationId: string): Effect.Effect<ChatPatch, ChatFailure>;
  importConversation(): Effect.Effect<ChatPatch, ChatFailure>;
  /** Connection, gap and incoming changes the surface did not ask for. */
  watch(listener: (patch: ChatPatch) => void): () => void;
}

function failure(message: string): ChatFailure {
  return new ChatFailure({ message });
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function controlFailure(error: { readonly message: string }): ChatFailure {
  return failure(error.message);
}

function connectionFor(status: SyncStatus, gap: ChatGap | null): ChatConnection {
  switch (status.state) {
    case "connecting":
      return "connecting";
    case "syncing":
      return gap === null ? "synced" : "gap";
    case "off":
    case "asleep":
    case "refused":
    case "waiting":
    case "removed":
      return "offline";
  }
}

function statusMessage(status: SyncStatus): string | null {
  switch (status.state) {
    case "asleep":
    case "refused":
      return status.reason;
    default:
      return null;
  }
}

function pairingFor(
  info: ChatPairingInfo,
  invitation: string | null,
  invitationPending: boolean,
  joinPending: boolean,
  message: string | null,
  error: string | null = null,
): ChatPairingState {
  return {
    friendCode: info.friendCode,
    friendLink: info.friendLink,
    contacts: info.contacts.map((contact) => ({
      code: contact.code,
      name: contact.name,
      ...(contact.deviceId === undefined ? {} : { deviceId: contact.deviceId }),
      ...(contact.publicKey === undefined ? {} : { publicKey: contact.publicKey }),
    })),
    invitation,
    invitationPending,
    joinPending,
    peerCount: info.peerCount,
    error,
    message,
  };
}

const offline = (): Pick<
  ChatState,
  | "connection"
  | "gap"
  | "error"
  | "draft"
  | "sending"
  | "failedSend"
  | "pairing"
  | "relay"
  | "files"
  | "dialog"
> => ({
  connection: "offline",
  gap: null,
  error: null,
  draft: "",
  sending: false,
  failedSend: null,
  pairing: emptyPairing(),
  relay: emptyRelay(),
  files: emptyFiles(),
  dialog: null,
});

export interface MemoryChatPortSeed {
  readonly conversations: ChatState["conversations"];
  readonly selectedId?: string | null;
  readonly connection?: ChatConnection;
  readonly gap?: ChatGap | null;
  readonly failSend?: string;
  readonly pairing?: Partial<ChatPairingState>;
  readonly relay?: Partial<ChatRelayConfigState>;
  readonly files?: Partial<ChatFilesState>;
  /** A pairing refusal the next join returns. */
  readonly joinRefusal?: string;
  /** A contact refusal the next add returns. */
  readonly contactRefusal?: string;
  /** An invitation refusal the next create returns. */
  readonly inviteRefusal?: string;
  /** An export refusal the next export returns. */
  readonly exportRefusal?: string;
  /** An import refusal the next import returns. */
  readonly importRefusal?: string;
}

/** An in-memory port for a story or a test. It owns no document and no transport. */
export function createMemoryChatPort(seed: MemoryChatPortSeed): ChatPort {
  let conversations = seed.conversations;
  let lastRead = new Map(
    conversations
      .filter((conversation) => conversation.lastReadMessageId !== undefined)
      .map((conversation) => [conversation.id, conversation.lastReadMessageId as string]),
  );
  let selectedId = seed.selectedId ?? conversations[0]?.id ?? null;
  let pairingState: ChatPairingState = { ...emptyPairing(), ...seed.pairing };
  let relayState: ChatRelayConfigState = { ...emptyRelay(), ...seed.relay };
  let filesState: ChatFilesState = { ...emptyFiles(), ...seed.files };

  const configured = seed.relay?.configured ?? false;
  relayState = { ...relayState, configured };

  const snapshot = (phase: ChatState["phase"] = "ready"): ChatState => ({
    phase,
    conversations,
    selectedId,
    ...offline(),
    connection: seed.connection ?? "offline",
    gap: seed.gap ?? null,
    pairing: pairingState,
    relay: relayState,
    files: filesState,
  });

  function append(conversationId: string, body: string): ChatMessage {
    const message: ChatMessage = {
      id: `memory-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      author: "You",
      body,
      sentAt: new Date().toISOString(),
    };
    conversations = conversations.map((conversation) =>
      conversation.id === conversationId
        ? { ...conversation, messages: [...conversation.messages, message] }
        : conversation,
    );
    return message;
  }

  const patch = (): ChatPatch => ({ pairing: pairingState, relay: relayState, files: filesState });

  return {
    initial: () => snapshot(conversations.length === 0 ? "empty" : "ready"),
    load: () => Effect.succeed(snapshot(conversations.length === 0 ? "empty" : "ready")),
    send: (conversationId, body) =>
      seed.failSend === undefined
        ? Effect.succeed(append(conversationId, body))
        : Effect.fail(failure(seed.failSend)),
    retry: (conversationId, body) =>
      seed.failSend === undefined
        ? Effect.succeed(append(conversationId, body))
        : Effect.fail(failure(seed.failSend)),
    markRead: (conversationId, messageId) => {
      lastRead = new Map(lastRead).set(conversationId, messageId);
      conversations = conversations.map((conversation) =>
        conversation.id === conversationId
          ? { ...conversation, lastReadMessageId: messageId }
          : conversation,
      );
      return Effect.void;
    },

    pairing: () => Effect.succeed(patch()),

    addContact: (input) =>
      seed.contactRefusal === undefined
        ? Effect.succeed(
            (() => {
              pairingState = {
                ...pairingState,
                contacts: [
                  ...pairingState.contacts.filter((contact) => contact.code !== input.code),
                  {
                    code: input.code,
                    name: input.name,
                    ...(input.publicKey === undefined ? {} : { publicKey: input.publicKey }),
                  },
                ],
                error: null,
                message: `${input.name} is in your contacts.`,
              };
              return patch();
            })(),
          )
        : Effect.fail(failure(seed.contactRefusal)),

    createInvite: () =>
      seed.inviteRefusal !== undefined
        ? Effect.fail(failure(seed.inviteRefusal))
        : Effect.succeed(
            (() => {
              pairingState = {
                ...pairingState,
                invitation: "suite://join?h=ws%3A%2F%2F127.0.0.1%3A8787%2Fsync&w=demo&i=demo",
                invitationPending: true,
                error: null,
                message: "Invitation ready. Waiting for the other device to join.",
              };
              return patch();
            })(),
          ),

    joinInvite: (link) =>
      seed.joinRefusal === undefined
        ? Effect.succeed(
            (() => {
              pairingState = {
                ...pairingState,
                invitation: null,
                invitationPending: false,
                joinPending: true,
                error: null,
                message:
                  link.trim() === ""
                    ? "Paste the invitation first."
                    : "Invitation accepted. Waiting for the conversation to arrive.",
              };
              return patch();
            })(),
          )
        : Effect.fail(failure(seed.joinRefusal)),

    cancelJoin: () => {
      pairingState = {
        ...pairingState,
        invitation: null,
        invitationPending: false,
        joinPending: false,
        error: null,
        message: "Invitation cancelled. Nothing was joined.",
      };
      return Effect.succeed(patch());
    },

    relayConfig: () => Effect.succeed(patch()),

    connectRelay: (address, pin) => {
      if (address.trim() === "") return Effect.fail(failure("Enter the relay address first."));
      relayState = {
        address: address.trim(),
        pin: pin.trim(),
        configured: true,
        error: null,
        message: "Connected. The relay keeps sealed frames until the other device asks for them.",
      };
      return Effect.succeed({ ...patch(), connection: "synced" as const });
    },

    disconnectRelay: () => {
      relayState = {
        ...relayState,
        configured: false,
        error: null,
        message: "Disconnected. Chat is local only until you connect a relay again.",
      };
      return Effect.succeed({
        ...patch(),
        connection: "offline" as const,
        gap: null,
      });
    },

    exportConversation: (conversationId) => {
      if (seed.exportRefusal !== undefined) return Effect.fail(failure(seed.exportRefusal));
      const title = conversations.find((conversation) => conversation.id === conversationId)?.title;
      filesState = {
        ...filesState,
        error: null,
        lastExportName: `${safeFileName(title ?? "conversation", "conversation")}.json`,
        message: "Exported as plaintext suite.chat.conversation JSON.",
      };
      return Effect.succeed(patch());
    },

    importConversation: () => {
      if (seed.importRefusal !== undefined) return Effect.fail(failure(seed.importRefusal));
      filesState = {
        ...filesState,
        error: null,
        message: "Imported as a new conversation. The open conversation was not changed.",
      };
      return Effect.succeed({ ...patch(), reload: true });
    },

    watch: () => () => undefined,
  };
}

export interface RuntimeChatPortOptions {
  readonly documents: DocumentsService;
  readonly files?: Partial<FilesService> | null;
  readonly control?: ChatSyncControl | null;
  readonly connection?: ChatConnection;
  readonly gap?: ChatGap | null;
}

const EXPORT_SUFFIX = ".json";
const MAX_IMPORT_BYTES = 100 * 1024 * 1024;

/**
 * The port the miniapp runs on: conversations come from the superapp document service
 * through Chat's document session, and each send is saved locally before sync sees it.
 */
export function createRuntimeChatPort(options: RuntimeChatPortOptions): ChatPort {
  const sessions = new Map<string, ChatSession>();
  const read = new Map<string, string>();
  const listeners = new Set<(patch: ChatPatch) => void>();
  const control = options.control ?? null;
  let invitation: string | null = null;
  let invitationPending = false;
  let joinPending = false;
  let pairingMessage: string | null = null;
  let relayMessage: string | null = null;
  let remoteQueue: Promise<void> = Promise.resolve();

  const connection = (): ChatConnection =>
    control === null
      ? (options.connection ?? "offline")
      : connectionFor(control.status(), control.gap());

  const emptyState = (phase: ChatState["phase"]): ChatState => ({
    phase,
    conversations: [],
    selectedId: null,
    ...offline(),
    connection: connection(),
    gap: control?.gap() ?? options.gap ?? null,
  });

  function emit(patch: ChatPatch): void {
    for (const listener of listeners) listener(patch);
  }

  function sessionFor(conversationId: string): Effect.Effect<ChatSession, ChatFailure> {
    const existing = sessions.get(conversationId);
    if (existing !== undefined) return Effect.succeed(existing);
    return openConversation(options.documents, conversationId).pipe(
      Effect.mapError((error) => failure(describe(error))),
      Effect.map((opened) => {
        sessions.set(conversationId, opened);
        return opened;
      }),
    );
  }

  function applyRemote(update: Uint8Array): Effect.Effect<void, ChatFailure> {
    return Effect.gen(function* () {
      const document = yield* ChatDocument.fromSnapshot(update).pipe(
        Effect.mapError((error) => failure(describe(error))),
      );
      const metaId = document.getSnapshot().meta.id;
      const existing = [...sessions.values()].find(
        (session) => session.replica.getSnapshot().meta.id === metaId,
      );
      if (existing !== undefined) {
        existing.replica.replace(update);
        yield* existing.save().pipe(Effect.mapError((error) => failure(describe(error))));
        return;
      }
      const summaries = yield* Effect.tryPromise({
        try: () => options.documents.list(),
        catch: (cause) => failure(describe(cause)),
      });
      for (const summary of summaries) {
        if (sessions.has(summary.id)) continue;
        const opened = yield* Effect.option(openConversation(options.documents, summary.id));
        if (Option.isNone(opened)) continue;
        sessions.set(summary.id, opened.value);
        if (opened.value.replica.getSnapshot().meta.id === metaId) {
          opened.value.replica.replace(update);
          yield* opened.value.save().pipe(Effect.mapError((error) => failure(describe(error))));
          return;
        }
      }
      const documentId = `joined-${globalThis.crypto.randomUUID()}`;
      yield* Effect.gen(function* () {
        yield* Effect.tryPromise({
          try: () => options.documents.create(documentId),
          catch: (cause) => failure(describe(cause)),
        });
        yield* Effect.tryPromise({
          try: () => options.documents.save(documentId, update),
          catch: (cause) => failure(describe(cause)),
        });
        const opened = yield* openConversation(options.documents, documentId).pipe(
          Effect.mapError((error) => failure(describe(error))),
        );
        sessions.set(documentId, opened);
      }).pipe(
        Effect.tapError(() =>
          Effect.ignore(
            Effect.tryPromise({
              try: () => options.documents.remove(documentId),
              catch: (cause) => failure(describe(cause)),
            }),
          ),
        ),
      );
    });
  }

  if (control !== null) {
    control.onStatus((status) => {
      emit({
        connection: connectionFor(status, control.gap()),
        gap: control.gap(),
        relay: {
          address: control.relayAddress() ?? "",
          pin: control.relayPin() ?? "",
          configured: control.relayAddress() !== null,
          error: null,
          message: statusMessage(status),
        },
      });
    });
    control.onGap((gap) => emit({ connection: "gap", gap }));
    control.onPairing(() => emit({ reload: true }));
    control.onUpdate((update) => {
      remoteQueue = remoteQueue
        .then(() => Effect.runPromise(applyRemote(update)))
        .then(
          () => {
            emit({ reload: true });
          },
          (error: unknown) => {
            console.error("Chat could not apply a sync frame", describe(error));
          },
        );
    });
  }

  return {
    initial: () => emptyState("loading"),

    load: () =>
      Effect.gen(function* () {
        const summaries = yield* Effect.tryPromise({
          try: () => options.documents.list(),
          catch: (cause) => failure(describe(cause)),
        });
        const conversations: ChatConversation[] = [];
        for (const summary of summaries) {
          const opened = yield* Effect.option(
            openConversation(options.documents, summary.id),
          );
          if (Option.isNone(opened)) continue;
          const session = opened.value;
          sessions.set(summary.id, session);
          const snapshot = session.replica.getSnapshot();
          conversations.push({
            id: summary.id,
            title: snapshot.meta.title,
            members: snapshot.meta.members,
            createdAt: snapshot.meta.createdAt,
            messages: snapshot.messages,
            ...(read.get(summary.id) === undefined
              ? {}
              : { lastReadMessageId: read.get(summary.id) }),
          });
        }

        let pairing = emptyPairing();
        let relay = emptyRelay();
        if (control !== null) {
          const info = yield* Effect.option(control.pairing());
          if (Option.isSome(info)) {
            if (info.value.peerCount > 1) {
              invitation = null;
              invitationPending = false;
              joinPending = false;
              pairingMessage = "The other device joined. The conversation is in the list.";
            }
            pairing = pairingFor(
              info.value,
              invitation,
              invitationPending,
              joinPending,
              pairingMessage,
            );
          }
          const storedRelay = yield* Effect.option(control.relay().pipe(Effect.mapError(controlFailure)));
          if (Option.isSome(storedRelay)) {
            relay = {
              address: storedRelay.value.address ?? "",
              pin: storedRelay.value.pin ?? "",
              configured: storedRelay.value.address !== null,
              error: null,
              message: relayMessage,
            };
          }
          // A join that was waiting when the app closed picks up from its stored
          // pending identity rather than disappearing with the window.
          Effect.runFork(
            control.resume().pipe(
              Effect.catchTag("ChatSyncError", (error) =>
                Effect.sync(() => {
                  console.error("Chat could not resume a pending join", error.message);
                }),
              ),
            ),
          );
        }

        return {
          ...emptyState(conversations.length === 0 ? "empty" : "ready"),
          conversations,
          selectedId: conversations[0]?.id ?? null,
          pairing,
          relay,
          connection: connection(),
          gap: control?.gap() ?? options.gap ?? null,
        };
      }),

    send: (conversationId, body) =>
      Effect.gen(function* () {
        const session = yield* sessionFor(conversationId);
        const message = yield* session.replica.document
          .appendMessage({
            id: globalThis.crypto.randomUUID(),
            author: "You",
            sentAt: new Date().toISOString(),
            body,
          })
          .pipe(Effect.mapError((error) => failure(describe(error))));
        yield* session.save().pipe(Effect.mapError((error) => failure(describe(error))));
        if (control !== null) {
          yield* control
            .publish(session.replica.document.snapshot())
            .pipe(Effect.catchTag("ChatSyncError", () => Effect.void));
        }
        return {
          id: message.id,
          author: message.author,
          body: message.body,
          sentAt: message.sentAt,
          ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
        };
      }),

    retry: (conversationId, body) =>
      Effect.gen(function* () {
        const session = yield* sessionFor(conversationId);
        const message = yield* session.replica.document
          .appendMessage({
            id: globalThis.crypto.randomUUID(),
            author: "You",
            sentAt: new Date().toISOString(),
            body,
          })
          .pipe(Effect.mapError((error) => failure(describe(error))));
        yield* session.save().pipe(Effect.mapError((error) => failure(describe(error))));
        return {
          id: message.id,
          author: message.author,
          body: message.body,
          sentAt: message.sentAt,
          ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }),
        };
      }),

    markRead: (conversationId, messageId) => {
      read.set(conversationId, messageId);
      return Effect.void;
    },

    pairing: () =>
      Effect.gen(function* () {
        if (control === null) return {};
        const info = yield* control.pairing().pipe(Effect.mapError(controlFailure));
        if (info.peerCount > 1) {
          invitation = null;
          invitationPending = false;
          joinPending = false;
          pairingMessage = "The other device joined. The conversation is in the list.";
        }
        return {
          pairing: pairingFor(
            info,
            invitation,
            invitationPending,
            joinPending,
            pairingMessage,
          ),
        };
      }),

    addContact: (input) =>
      Effect.gen(function* () {
        if (control === null) {
          return yield* failure("This host cannot keep a contact yet.");
        }
        yield* control.addContact(input).pipe(Effect.mapError(controlFailure));
        pairingMessage = `${input.name} is in your contacts.`;
        const info = yield* control.pairing().pipe(Effect.mapError(controlFailure));
        return {
          pairing: pairingFor(
            info,
            invitation,
            invitationPending,
            joinPending,
            pairingMessage,
          ),
        };
      }),

    createInvite: () =>
      Effect.gen(function* () {
        if (control === null) {
          return yield* failure("Connect a relay before making an invitation.");
        }
        const made = yield* control.createInvite().pipe(Effect.mapError(controlFailure));
        invitation = made;
        invitationPending = true;
        pairingMessage = "Invitation ready. Waiting for the other device to join.";
        const info = yield* control.pairing().pipe(Effect.mapError(controlFailure));
        return {
          pairing: pairingFor(
            info,
            invitation,
            invitationPending,
            joinPending,
            pairingMessage,
          ),
        };
      }),

    joinInvite: (link) =>
      Effect.gen(function* () {
        if (control === null) {
          return yield* failure("This host cannot join an invitation yet.");
        }
        yield* control.join(link).pipe(Effect.mapError(controlFailure));
        invitation = null;
        invitationPending = false;
        joinPending = true;
        pairingMessage = "Invitation accepted. Waiting for the conversation to arrive.";
        const info = yield* control.pairing().pipe(Effect.mapError(controlFailure));
        return {
          pairing: pairingFor(
            info,
            invitation,
            invitationPending,
            joinPending,
            pairingMessage,
          ),
        };
      }),

    cancelJoin: () =>
      Effect.gen(function* () {
        if (control === null) return {};
        yield* control.cancelJoin().pipe(Effect.mapError(controlFailure));
        invitation = null;
        invitationPending = false;
        joinPending = false;
        pairingMessage = "Invitation cancelled. Nothing was joined.";
        const info = yield* control.pairing().pipe(Effect.mapError(controlFailure));
        return {
          pairing: pairingFor(
            info,
            invitation,
            invitationPending,
            joinPending,
            pairingMessage,
          ),
          connection: "offline" as const,
          gap: null,
        };
      }),

    relayConfig: () =>
      Effect.gen(function* () {
        const stored =
          control === null
            ? { address: null, pin: null }
            : yield* control.relay().pipe(Effect.mapError(controlFailure));
        return {
          relay: {
            address: stored.address ?? "",
            pin: stored.pin ?? "",
            configured: stored.address !== null,
            error: null,
            message: relayMessage,
          },
          connection: connection(),
          gap: control?.gap() ?? null,
        };
      }),

    connectRelay: (address, pin) =>
      Effect.gen(function* () {
        if (control === null) {
          return yield* failure("This host does not offer the relay capability.");
        }
        const status = yield* control.connect(address, pin).pipe(Effect.mapError(controlFailure));
        relayMessage =
          status.state === "refused" || status.state === "asleep"
            ? status.reason
            : "Connected. The relay keeps sealed frames until the other device asks for them.";
        const stored = yield* control.relay().pipe(Effect.mapError(controlFailure));
        return {
          relay: {
            address: stored.address ?? address,
            pin: stored.pin ?? pin,
            configured: stored.address !== null,
            error: statusMessage(status),
            message: relayMessage,
          },
          connection: connectionFor(status, control.gap()),
          gap: control.gap(),
        };
      }),

    disconnectRelay: () =>
      Effect.gen(function* () {
        if (control !== null) yield* control.disconnect().pipe(Effect.mapError(controlFailure));
        relayMessage = "Disconnected. Chat is local only until you connect a relay again.";
        const stored =
          control === null
            ? { address: null, pin: null }
            : yield* control.relay().pipe(Effect.mapError(controlFailure));
        return {
          relay: {
            address: stored.address ?? "",
            pin: stored.pin ?? "",
            configured: stored.address !== null,
            error: null,
            message: relayMessage,
          },
          connection: "offline" as const,
          gap: null,
        };
      }),

    exportConversation: (conversationId) =>
      Effect.gen(function* () {
        const session = yield* sessionFor(conversationId);
        const bytes = yield* session.export().pipe(Effect.mapError((error) => failure(describe(error))));
        const title = session.replica.getSnapshot().meta.title;
        const suggested = `${safeFileName(title, "conversation")}-${dateStamp(new Date())}${EXPORT_SUFFIX}`;
        const filesState = emptyFiles();
        const name = yield* Effect.tryPromise({
          try: () =>
            withSaveFile(
              options.files ?? null,
              suggested,
              "This host has no file picker, so the conversation could not be exported.",
              () => undefined,
              (handle) => handle.write(bytes).then(() => handle.info.name),
            ),
          catch: (cause) => failure(describe(cause)),
        });
        if (name === null) {
          return yield* Effect.succeed<ChatPatch>({
            files: { ...filesState, message: "Export cancelled." },
          });
        }
        return yield* Effect.succeed<ChatPatch>({
          files: {
            ...filesState,
            lastExportName: name,
            message: "Exported as plaintext suite.chat.conversation JSON.",
          },
        });
      }),

    importConversation: () =>
      Effect.gen(function* () {
        const picked = yield* Effect.tryPromise({
          try: () =>
            withPickedFile(
              options.files ?? null,
              [{ name: "Chat conversation", extensions: ["json"] }],
              "This host has no file picker, so a conversation could not be imported.",
              () => undefined,
              (handle) =>
                Effect.runPromise(
                  Effect.gen(function* () {
                    const size = handle.info.size;
                    if (size > MAX_IMPORT_BYTES) {
                      return yield* failure(
                        "That conversation file is larger than the 100 MB import limit.",
                      );
                    }
                    const bytes = yield* Effect.tryPromise({
                      try: () => handle.read(),
                      catch: (cause) => failure(describe(cause)),
                    });
                    if (bytes.byteLength > MAX_IMPORT_BYTES) {
                      return yield* failure(
                        "That conversation file is larger than the 100 MB import limit.",
                      );
                    }
                    // Read the whole payload before creating anything: a refused import
                    // must leave the open conversation and the document list untouched.
                    yield* readExport(bytes).pipe(
                      Effect.mapError((error) => failure(describe(error))),
                    );
                    const documentId = `imported-${globalThis.crypto.randomUUID()}`;
                    const session = yield* importConversation(
                      options.documents,
                      documentId,
                      bytes,
                    ).pipe(Effect.mapError((error) => failure(describe(error))));
                    sessions.set(documentId, session);
                    return { documentId, title: session.replica.getSnapshot().meta.title };
                  }),
                ),
            ),
          catch: (cause) => failure(describe(cause)),
        });
        if (picked === null) {
          return yield* Effect.succeed<ChatPatch>({
            files: { ...emptyFiles(), message: "Import cancelled." },
          });
        }
        return yield* Effect.succeed<ChatPatch>({
          files: {
            ...emptyFiles(),
            message: `Imported “${picked.title}” as a new conversation. The open conversation was not changed.`,
          },
          reload: true,
        });
      }),

    watch(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The port a host without the documents capability gives the surface. */
export function createUnavailableChatPort(message: string): ChatPort {
  const state: ChatState = {
    phase: "error",
    conversations: [],
    selectedId: null,
    ...offline(),
    error: message,
  };
  return {
    initial: () => state,
    load: () => Effect.succeed(state),
    send: () => Effect.fail(failure(message)),
    retry: () => Effect.fail(failure(message)),
    markRead: () => Effect.void,
    pairing: () => Effect.succeed({}),
    addContact: () => Effect.fail(failure(message)),
    createInvite: () => Effect.fail(failure(message)),
    joinInvite: () => Effect.fail(failure(message)),
    cancelJoin: () => Effect.succeed({}),
    relayConfig: () => Effect.succeed({}),
    connectRelay: () => Effect.fail(failure(message)),
    disconnectRelay: () => Effect.succeed({}),
    exportConversation: () => Effect.fail(failure(message)),
    importConversation: () => Effect.fail(failure(message)),
    watch: () => () => undefined,
  };
}
