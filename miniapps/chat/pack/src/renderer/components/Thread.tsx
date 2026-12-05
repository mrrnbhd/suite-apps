import { EmptyState } from "@suite/ui";
import { cx } from "@suite/ui";

import { groupMessages, messageTime, type ChatConversation, type ChatMessage } from "../model.js";

export interface ThreadProps {
  readonly conversation: ChatConversation;
  readonly now?: Date;
}

function MessageRow({ message }: { readonly message: ChatMessage }) {
  const mine = message.author === "You";
  return (
    <article
      aria-label={`${mine ? "You" : message.author}, ${messageTime(message.sentAt)}`}
      className={cx("flex flex-col gap-1", mine ? "items-end" : "items-start")}
    >
      <div className="flex items-baseline gap-2 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
        <span className="font-medium text-[var(--ink-muted)]">{mine ? "You" : message.author}</span>
        <time dateTime={message.sentAt}>{messageTime(message.sentAt)}</time>
        {message.pending === true ? <span role="status">Sending…</span> : null}
        {message.failed === true ? <span className="text-[var(--danger)]">Not sent</span> : null}
      </div>
      <p
        className={cx(
          "max-w-[68ch] whitespace-pre-wrap rounded-lg px-3 py-2 text-[length:var(--text-body,13px)] leading-relaxed",
          mine
            ? "bg-[var(--accent)] text-[var(--on-accent)]"
            : "bg-[var(--surface-sunk)] text-[var(--ink)]",
        )}
      >
        {message.body}
      </p>
    </article>
  );
}

/** The thread body: messages grouped by day, oldest first, no local copy of the document. */
export function Thread({ conversation, now = new Date() }: ThreadProps) {
  if (conversation.messages.length === 0) {
    return (
      <EmptyState title="No messages yet">
        Write the first message. It saves here first and syncs when a relay is available.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-5" aria-label={`Messages in ${conversation.title}`}>
      {groupMessages(conversation.messages, now).map((group) => (
        <section key={group.key} aria-label={group.label} className="flex flex-col gap-3">
          <h3 className="self-center rounded-full bg-[var(--surface-sunk)] px-2.5 py-0.5 text-[length:var(--text-caption,11px)] font-medium text-[var(--ink-muted)]">
            {group.label}
          </h3>
          {group.messages.map((message) => (
            <MessageRow key={message.id} message={message} />
          ))}
        </section>
      ))}
    </div>
  );
}
