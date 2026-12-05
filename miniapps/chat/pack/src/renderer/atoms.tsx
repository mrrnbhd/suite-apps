import { createContext, useContext, useMemo, type ReactNode } from "react";
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import type { NewContact } from "@suite/sync";

import type { ChatConversation, ChatDialog, ChatMessage, ChatState } from "./model.js";
import { pendingId, selectedConversation } from "./model.js";
import { ChatFailure, createUnavailableChatPort, type ChatPatch, type ChatPort } from "./port.js";

/**
 * Chat's small state machine, one atom graph.
 *
 * A component reads `state` and writes an action; it never keeps a conversation, a
 * draft or a send result in React state. The port is the seam: the miniapp supplies
 * the document-backed one, a story supplies an in-memory one.
 */
function withConversation(
  state: ChatState,
  conversationId: string,
  change: (conversation: ChatConversation) => ChatConversation,
): ChatState {
  return {
    ...state,
    conversations: state.conversations.map((conversation) =>
      conversation.id === conversationId ? change(conversation) : conversation,
    ),
  };
}

function replaceMessage(
  conversation: ChatConversation,
  messageId: string,
  next: ChatMessage,
): ChatConversation {
  return {
    ...conversation,
    messages: conversation.messages.map((message) => (message.id === messageId ? next : message)),
  };
}

function mergePatch(state: ChatState, patch: ChatPatch): ChatState {
  return {
    ...state,
    ...(patch.pairing === undefined ? {} : { pairing: patch.pairing }),
    ...(patch.relay === undefined ? {} : { relay: patch.relay }),
    ...(patch.files === undefined ? {} : { files: patch.files }),
    ...(patch.connection === undefined ? {} : { connection: patch.connection }),
    ...(patch.gap === undefined ? {} : { gap: patch.gap }),
  };
}

export function createChatAtoms(port: ChatPort) {
  const state = Atom.make(port.initial());

  const markRead = Atom.fn((arg: { conversationId: string; messageId: string }, get) =>
    Effect.gen(function* () {
      yield* port.markRead(arg.conversationId, arg.messageId);
      const current = get(state);
      get.set(
        state,
        withConversation(current, arg.conversationId, (conversation) => ({
          ...conversation,
          lastReadMessageId: arg.messageId,
        })),
      );
    }).pipe(Effect.catchTag("ChatFailure", () => Effect.void)),
  );

  const load = Atom.fn((_: void, get) =>
    Effect.gen(function* () {
      const current = get(state);
      get.set(state, { ...current, phase: "loading", error: null });
      const next = yield* port.load();
      const selectedId =
        current.selectedId !== null &&
        next.conversations.some((conversation) => conversation.id === current.selectedId)
          ? current.selectedId
          : next.selectedId;
      get.set(state, { ...next, selectedId, dialog: current.dialog });
    }).pipe(
      Effect.catchTag("ChatFailure", (error: ChatFailure) =>
        Effect.sync(() => {
          const current = get(state);
          get.set(state, { ...current, phase: "error", error: error.message });
        }),
      ),
    ),
  );

  const select = Atom.fnSync((conversationId: string, get) => {
    const current = get(state);
    const conversation = current.conversations.find((entry) => entry.id === conversationId);
    if (conversation === undefined) return;
    const last = conversation.messages.at(-1);
    get.set(state, {
      ...withConversation(current, conversationId, (entry) => ({
        ...entry,
        ...(last === undefined ? {} : { lastReadMessageId: last.id }),
      })),
      selectedId: conversationId,
      failedSend: null,
      error: null,
    });
    if (last !== undefined) get.set(markRead, { conversationId, messageId: last.id });
  });

  const close = Atom.fnSync((_: void, get) => {
    get.set(state, { ...get(state), selectedId: null, failedSend: null, error: null });
  });

  const setDraft = Atom.fnSync((draft: string, get) => {
    get.set(state, { ...get(state), draft });
  });

  const send = Atom.fn((body: string, get) =>
    Effect.gen(function* () {
      const current = get(state);
      const conversation = selectedConversation(current);
      const text = body.trim();
      if (conversation === null || text.length === 0) return;

      const messageId = pendingId(current.conversations.length);
      const optimistic: ChatMessage = {
        id: messageId,
        author: "You",
        body: text,
        sentAt: new Date().toISOString(),
        pending: true,
      };
      get.set(state, {
        ...withConversation(current, conversation.id, (entry) => ({
          ...entry,
          messages: [...entry.messages, optimistic],
        })),
        draft: "",
        sending: true,
        error: null,
        failedSend: null,
      });

      const sent = yield* port.send(conversation.id, text);
      const next = get(state);
      get.set(state, {
        ...withConversation(next, conversation.id, (entry) =>
          replaceMessage(entry, messageId, sent),
        ),
        sending: false,
      });
    }).pipe(
      Effect.catchTag("ChatFailure", (error: ChatFailure) =>
        Effect.sync(() => {
          const current = get(state);
          const conversation = selectedConversation(current);
          if (conversation === null) {
            get.set(state, { ...current, sending: false, error: error.message });
            return;
          }
          const pending = conversation.messages.at(-1);
          const failedId = pending?.pending === true ? pending.id : "";
          get.set(state, {
            ...withConversation(current, conversation.id, (entry) => ({
              ...entry,
              messages: entry.messages.map((message) =>
                message.id === failedId ? { ...message, pending: false, failed: true } : message,
              ),
            })),
            sending: false,
            error: error.message,
            failedSend:
              failedId.length === 0
                ? null
                : { conversationId: conversation.id, messageId: failedId, body: pending?.body ?? "" },
          });
        }),
      ),
    ),
  );

  const retry = Atom.fn((_: void, get) =>
    Effect.gen(function* () {
      const current = get(state);
      const failed = current.failedSend;
      if (failed === null) return;
      get.set(state, {
        ...withConversation(current, failed.conversationId, (conversation) => ({
          ...conversation,
          messages: conversation.messages.filter((message) => message.id !== failed.messageId),
        })),
        sending: true,
        error: null,
        failedSend: null,
      });
      const sent = yield* port.retry(failed.conversationId, failed.body);
      const next = get(state);
      get.set(state, {
        ...withConversation(next, failed.conversationId, (conversation) => ({
          ...conversation,
          messages: [...conversation.messages, sent],
        })),
        sending: false,
      });
    }).pipe(
      Effect.catchTag("ChatFailure", (error: ChatFailure) =>
        Effect.sync(() => {
          const current = get(state);
          const failed = current.failedSend;
          get.set(state, {
            ...current,
            sending: false,
            error: error.message,
            ...(failed === null ? {} : { failedSend: failed }),
          });
        }),
      ),
    ),
  );

  const applyPatch = Atom.fnSync((patch: ChatPatch, get) => {
    get.set(state, mergePatch(get(state), patch));
  });

  const openDialog = Atom.fnSync((dialog: ChatDialog, get) => {
    get.set(state, { ...get(state), dialog });
  });

  const closeDialog = Atom.fnSync((_: void, get) => {
    get.set(state, { ...get(state), dialog: null });
  });

  function command<A>(
    work: (argument: A, current: ChatState) => Effect.Effect<ChatPatch, ChatFailure>,
  ) {
    return Atom.fn((argument: A, get) =>
      work(argument, get(state)).pipe(
        Effect.map((patch) => get.set(state, mergePatch(get(state), patch))),
        Effect.catchTag("ChatFailure", (error: ChatFailure) =>
          Effect.sync(() => {
            const current = get(state);
            get.set(state, {
              ...current,
              pairing: { ...current.pairing, error: error.message },
              relay: { ...current.relay, error: error.message },
              files: { ...current.files, error: error.message },
            });
          }),
        ),
      ),
    );
  }

  const refreshPairing = command<void>(() => port.pairing());

  const addContact = Atom.fn((input: NewContact, get) =>
    port.addContact(input).pipe(
      Effect.map((patch) => get.set(state, mergePatch(get(state), patch))),
      Effect.catchTag("ChatFailure", (error: ChatFailure) =>
        Effect.sync(() => {
          const current = get(state);
          get.set(state, {
            ...current,
            pairing: { ...current.pairing, error: error.message },
          });
        }),
      ),
    ),
  );

  const createInvite = command<void>(() => port.createInvite());

  const joinInvite = command<string>((link) => port.joinInvite(link));

  const cancelJoin = command<void>(() => port.cancelJoin());

  const refreshRelay = command<void>(() => port.relayConfig());

  const connectRelay = Atom.fn((input: { address: string; pin: string }, get) =>
    port.connectRelay(input.address, input.pin).pipe(
      Effect.map((patch) => get.set(state, mergePatch(get(state), patch))),
      Effect.catchTag("ChatFailure", (error: ChatFailure) =>
        Effect.sync(() => {
          const current = get(state);
          get.set(state, {
            ...current,
            relay: { ...current.relay, error: error.message },
          });
        }),
      ),
    ),
  );

  const disconnectRelay = command<void>(() => port.disconnectRelay());

  const exportConversation = command<string>((conversationId) =>
    port.exportConversation(conversationId),
  );

  const importConversation = Atom.fn((_: void, get) =>
    port.importConversation().pipe(
      Effect.map((patch) => {
        get.set(state, mergePatch(get(state), patch));
        if (patch.reload === true) get.set(load, undefined);
      }),
      Effect.catchTag("ChatFailure", (error: ChatFailure) =>
        Effect.sync(() => {
          const current = get(state);
          get.set(state, {
            ...current,
            files: { ...current.files, error: error.message },
          });
        }),
      ),
    ),
  );

  return {
    state,
    load,
    select,
    close,
    setDraft,
    send,
    retry,
    markRead,
    applyPatch,
    openDialog,
    closeDialog,
    refreshPairing,
    addContact,
    createInvite,
    joinInvite,
    cancelJoin,
    refreshRelay,
    connectRelay,
    disconnectRelay,
    exportConversation,
    importConversation,
    port,
  } as const;
}

export type ChatAtomsValue = ReturnType<typeof createChatAtoms>;

const ChatAtomsContext = createContext<ChatAtomsValue>(
  createChatAtoms(createUnavailableChatPort("Chat is not inside its atoms provider.")),
);

export function ChatAtomsProvider({
  port,
  children,
}: {
  readonly port: ChatPort;
  readonly children: ReactNode;
}) {
  const value = useMemo(() => createChatAtoms(port), [port]);
  return <ChatAtomsContext.Provider value={value}>{children}</ChatAtomsContext.Provider>;
}

export function useChatAtoms(): ChatAtomsValue {
  return useContext(ChatAtomsContext);
}
