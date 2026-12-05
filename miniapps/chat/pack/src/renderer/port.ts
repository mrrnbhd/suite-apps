import { Effect, Option, Schema } from "effect";

import type { DocumentsService } from "@suite/miniapp-runtime";
import type { ChatSyncService } from "../sync/service.js";
import { openConversation, type ChatSession } from "../runtime.js";
import type { ChatConnection, ChatConversation, ChatGap, ChatMessage, ChatState } from "./model.js";

/** A sentence a person can act on, in the atom's error channel. */
export class ChatFailure extends Schema.TaggedError<ChatFailure>()("ChatFailure", {
  message: Schema.String,
}) {}

export interface ChatPort {
  /** The first paint, before anything has loaded. A story may seed a ready state. */
  initial(): ChatState;
  load(): Effect.Effect<ChatState, ChatFailure>;
  send(conversationId: string, body: string): Effect.Effect<ChatMessage, ChatFailure>;
  retry(conversationId: string, body: string): Effect.Effect<ChatMessage, ChatFailure>;
  markRead(conversationId: string, messageId: string): Effect.Effect<void, ChatFailure>;
}

function failure(message: string): ChatFailure {
  return new ChatFailure({ message });
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

const offline = (): Pick<ChatState, "connection" | "gap" | "error" | "draft" | "sending" | "failedSend"> => ({
  connection: "offline",
  gap: null,
  error: null,
  draft: "",
  sending: false,
  failedSend: null,
});

/** An in-memory port for a story or a test. It owns no document and no transport. */
export function createMemoryChatPort(seed: {
  readonly conversations: ChatState["conversations"];
  readonly selectedId?: string | null;
  readonly connection?: ChatConnection;
  readonly gap?: ChatGap | null;
  readonly failSend?: string;
}): ChatPort {
  let conversations = seed.conversations;
  let lastRead = new Map(
    conversations
      .filter((conversation) => conversation.lastReadMessageId !== undefined)
      .map((conversation) => [conversation.id, conversation.lastReadMessageId as string]),
  );
  let selectedId = seed.selectedId ?? conversations[0]?.id ?? null;

  const snapshot = (phase: ChatState["phase"] = "ready"): ChatState => ({
    phase,
    conversations,
    selectedId,
    ...offline(),
    connection: seed.connection ?? "offline",
    gap: seed.gap ?? null,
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
  };
}

export interface RuntimeChatPortOptions {
  readonly documents: DocumentsService;
  readonly sync?: ChatSyncService | null;
  readonly connection?: ChatConnection;
  readonly gap?: ChatGap | null;
}

/**
 * The port the miniapp runs on: conversations come from the superapp document service
 * through Chat's document session, and each send is saved locally before sync sees it.
 */
export function createRuntimeChatPort(options: RuntimeChatPortOptions): ChatPort {
  const sessions = new Map<string, ChatSession>();
  const read = new Map<string, string>();
  const connection = options.connection ?? "offline";

  const emptyState = (phase: ChatState["phase"]): ChatState => ({
    phase,
    conversations: [],
    selectedId: null,
    connection,
    gap: options.gap ?? null,
    error: null,
    draft: "",
    sending: false,
    failedSend: null,
  });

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
        return {
          ...emptyState(conversations.length === 0 ? "empty" : "ready"),
          conversations,
          selectedId: conversations[0]?.id ?? null,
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
        if (options.sync !== null && options.sync !== undefined) {
          yield* options.sync
            .publish(session.replica.document.snapshot())
            .pipe(Effect.catchTags({ ChatSyncError: () => Effect.void }));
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
  };
}

/** The port a host without the documents capability gives the surface. */
export function createUnavailableChatPort(message: string): ChatPort {
  const state: ChatState = {
    phase: "error",
    conversations: [],
    selectedId: null,
    connection: "offline",
    gap: null,
    error: message,
    draft: "",
    sending: false,
    failedSend: null,
  };
  return {
    initial: () => state,
    load: () => Effect.succeed(state),
    send: () => Effect.fail(failure(message)),
    retry: () => Effect.fail(failure(message)),
    markRead: () => Effect.void,
  };
}
