import { Button, Field } from "@suite/ui";

import type { ChatFailedSend } from "../model.js";

export interface ComposerProps {
  readonly draft: string;
  readonly sending: boolean;
  readonly error: string | null;
  readonly failedSend: ChatFailedSend | null;
  readonly onDraftChange: (draft: string) => void;
  readonly onSend: () => void;
  readonly onRetry: () => void;
}

/** The footer: one message field, one primary action, and a retry when a send failed. */
export function Composer({
  draft,
  sending,
  error,
  failedSend,
  onDraftChange,
  onSend,
  onRetry,
}: ComposerProps) {
  const empty = draft.trim().length === 0;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!empty && !sending) onSend();
      }}
    >
      {error === null && failedSend === null ? null : (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--danger)] px-3 py-2 text-[length:var(--text-label,12px)] text-[var(--danger)]"
        >
          <span>{error ?? "That message did not send."}</span>
          {failedSend === null ? null : (
            <Button size="sm" onClick={onRetry} disabled={sending}>
              Retry
            </Button>
          )}
        </div>
      )}
      <div className="flex items-end gap-2">
        <Field
          label="Message"
          className="min-w-0 flex-1"
          value={draft}
          disabled={sending}
          autoComplete="off"
          placeholder="Write a message"
          onChange={(event) => onDraftChange(event.target.value)}
        />
        <Button type="submit" variant="primary" disabled={empty || sending}>
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
