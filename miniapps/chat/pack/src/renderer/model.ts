import type { SyncSituation } from "@suite/ui";

/** One message, as the thread renders it. */
export interface ChatMessage {
  readonly id: string;
  readonly author: string;
  readonly body: string;
  /** ISO-8601. */
  readonly sentAt: string;
  readonly replyTo?: string | undefined;
  /** A message this device has not had confirmed by the document yet. */
  readonly pending?: boolean;
  /** A send that failed and can be retried from the composer. */
  readonly failed?: boolean;
}

/** One conversation, with the messages the thread reads. */
export interface ChatConversation {
  readonly id: string;
  readonly title: string;
  readonly members: readonly string[];
  readonly createdAt: string;
  readonly messages: readonly ChatMessage[];
  /** Per-device, never a document field. */
  readonly lastReadMessageId?: string | undefined;
}

export type ChatPhase = "loading" | "ready" | "empty" | "error";

export type ChatConnection = "offline" | "connecting" | "synced" | "gap";

export interface ChatGap {
  readonly missingFrom: number;
  readonly oldestIndex: number;
}

export interface ChatFailedSend {
  readonly conversationId: string;
  readonly messageId: string;
  readonly body: string;
}

/** One person this installation knows, as the pairing surface lists them. */
export interface ChatContactView {
  readonly code: string;
  readonly name: string;
  readonly deviceId?: string | undefined;
  readonly publicKey?: string | undefined;
}

/** The friend code, the people it has met, and the invitation in flight. */
export interface ChatPairingState {
  readonly friendCode: string;
  readonly friendLink: string;
  readonly contacts: readonly ChatContactView[];
  /** The invitation this device made, so it can be copied again while it waits. */
  readonly invitation: string | null;
  /** An invitation was made and the other device has not appeared yet. */
  readonly invitationPending: boolean;
  /** This device spent an invitation and is waiting for the conversation to arrive. */
  readonly joinPending: boolean;
  /** How many devices the relay has listed in this workspace. */
  readonly peerCount: number;
  /** What went wrong, in the protocol's or the host's own sentence. */
  readonly error: string | null;
  /** What went right, or what the person should do next. */
  readonly message: string | null;
}

/** The relay this installation chose, and the last thing it said. */
export interface ChatRelayConfigState {
  readonly address: string;
  readonly pin: string;
  readonly configured: boolean;
  readonly error: string | null;
  readonly message: string | null;
}

/** The state of the one export or import errand. */
export interface ChatFilesState {
  readonly message: string | null;
  readonly error: string | null;
  readonly lastExportName: string | null;
}

/** Which of the three utility surfaces is open. A view choice, not document data. */
export type ChatDialog = "pairing" | "relay" | "files" | null;

/** Everything the surface renders. It lives in an atom, never in React state. */
export interface ChatState {
  readonly phase: ChatPhase;
  readonly conversations: readonly ChatConversation[];
  readonly selectedId: string | null;
  readonly connection: ChatConnection;
  readonly gap: ChatGap | null;
  readonly error: string | null;
  readonly draft: string;
  readonly sending: boolean;
  readonly failedSend: ChatFailedSend | null;
  readonly pairing: ChatPairingState;
  readonly relay: ChatRelayConfigState;
  readonly files: ChatFilesState;
  readonly dialog: ChatDialog;
}

export const emptyPairing = (): ChatPairingState => ({
  friendCode: "",
  friendLink: "",
  contacts: [],
  invitation: null,
  invitationPending: false,
  joinPending: false,
  peerCount: 0,
  error: null,
  message: null,
});

export const emptyRelay = (): ChatRelayConfigState => ({
  address: "",
  pin: "",
  configured: false,
  error: null,
  message: null,
});

export const emptyFiles = (): ChatFilesState => ({
  message: null,
  error: null,
  lastExportName: null,
});

export interface MessageGroup {
  readonly key: string;
  readonly label: string;
  readonly messages: readonly ChatMessage[];
}

const DAY_LABEL = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const MONTH_DAY = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Today, yesterday, then the calendar date; one label per day in the thread. */
export function dayLabel(sentAt: string, now: Date = new Date()): string {
  const date = new Date(sentAt);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.getFullYear() === now.getFullYear() ? MONTH_DAY.format(date) : DAY_LABEL.format(date);
}

/** Group messages by local calendar day, preserving order. */
export function groupMessages(messages: readonly ChatMessage[], now: Date = new Date()): MessageGroup[] {
  const groups: MessageGroup[] = [];
  for (const message of messages) {
    const label = dayLabel(message.sentAt, now);
    const key = label;
    const last = groups.at(-1);
    if (last !== undefined && last.key === key) {
      groups[groups.length - 1] = { ...last, messages: [...last.messages, message] };
    } else {
      groups.push({ key, label, messages: [message] });
    }
  }
  return groups;
}

/** `9:41 AM`, in the reader's locale. */
export function messageTime(sentAt: string): string {
  const date = new Date(sentAt);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(date);
}

/** The initials a row shows instead of an avatar image. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/u).filter((word) => word.length > 0);
  const letters = words.slice(0, 2).map((word) => word[0] ?? "");
  return letters.join("").toUpperCase() || "?";
}

export function unreadCount(conversation: ChatConversation): number {
  if (conversation.lastReadMessageId === undefined) return 0;
  const index = conversation.messages.findIndex(
    (message) => message.id === conversation.lastReadMessageId,
  );
  return index < 0 ? 0 : conversation.messages.length - index - 1;
}

export function lastMessage(conversation: ChatConversation): ChatMessage | undefined {
  return conversation.messages.at(-1);
}

export function conversationPreview(conversation: ChatConversation): string {
  const last = lastMessage(conversation);
  if (last === undefined) return "No messages yet";
  return last.failed === true ? "Not sent · retry in the composer" : last.body;
}

export function selectedConversation(state: ChatState): ChatConversation | null {
  if (state.selectedId === null) return null;
  return state.conversations.find((conversation) => conversation.id === state.selectedId) ?? null;
}

/** The one connection sentence, shared by the pill and the offline banner. */
export function connectionView(connection: ChatConnection, gap: ChatGap | null): {
  readonly situation: SyncSituation;
  readonly label: string;
  readonly detail: string;
} {
  switch (connection) {
    case "connecting":
      return {
        situation: "connecting",
        label: "Connecting",
        detail: "Trying the relay. Messages stay on this device until it answers.",
      };
    case "synced":
      return {
        situation: "synced",
        label: "Synced",
        detail: "The relay has this conversation. Edits still save locally first.",
      };
    case "gap":
      return {
        situation: "conflict",
        label: "Sync gap",
        detail:
          gap === null
            ? "A frame is missing. The conversation is not complete on this device."
            : `Frames from position ${gap.missingFrom} are missing; the relay now starts at ${gap.oldestIndex}.`,
      };
    case "offline":
      return {
        situation: "offline",
        label: "Offline",
        detail: "You can read and write. Sync waits for a relay to connect.",
      };
  }
}

/** A stable id for an optimistic message, before the document assigns its own. */
export function pendingId(sequence: number): string {
  return `pending-${sequence}-${Date.now().toString(36)}`;
}
