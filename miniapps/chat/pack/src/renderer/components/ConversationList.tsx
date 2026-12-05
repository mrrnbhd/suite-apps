import { EmptyState, ListView, type ListViewItem } from "@suite/ui";
import { cx } from "@suite/ui";

import {
  conversationPreview,
  initials,
  lastMessage,
  messageTime,
  unreadCount,
  type ChatConversation,
} from "../model.js";

export interface ConversationListProps {
  readonly conversations: readonly ChatConversation[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onActivate: (id: string) => void;
}

/** The master pane: one row per conversation, newest message first. */
export function ConversationList({
  conversations,
  selectedId,
  onSelect,
  onActivate,
}: ConversationListProps) {
  if (conversations.length === 0) {
    return (
      <div className="p-4">
        <EmptyState title="No conversations yet">
          Pair another device to start one. A conversation stays on this device until you pair it.
        </EmptyState>
      </div>
    );
  }

  const items: ListViewItem[] = conversations.map((conversation) => {
    const unread = unreadCount(conversation);
    const last = lastMessage(conversation);
    return {
      id: conversation.id,
      content: (
        <span className="flex min-w-0 flex-1 items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-strong)] text-[length:var(--text-caption,11px)] font-semibold text-[var(--ink-muted)]"
          >
            {initials(conversation.title)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate font-medium">{conversation.title}</span>
              {last === undefined ? null : (
                <span className="shrink-0 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
                  {messageTime(last.sentAt)}
                </span>
              )}
            </span>
            <span className="flex items-baseline justify-between gap-3">
              <span
                className={cx(
                  "truncate text-[length:var(--text-label,12px)]",
                  unread > 0 ? "text-[var(--ink)]" : "text-[var(--ink-muted)]",
                )}
              >
                {conversationPreview(conversation)}
              </span>
              {unread === 0 ? null : (
                <span
                  aria-hidden="true"
                  className="min-w-5 shrink-0 rounded-full bg-[var(--accent)] px-1.5 text-center text-[length:var(--text-caption,11px)] font-semibold text-[var(--on-accent)]"
                >
                  {unread}
                </span>
              )}
            </span>
          </span>
        </span>
      ),
    };
  });

  return (
    <div className="p-2">
      <ListView
        label="Conversations"
        items={items}
        selectedId={selectedId}
        onSelect={onSelect}
        onActivate={onActivate}
      />
    </div>
  );
}
