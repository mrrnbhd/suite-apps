import { SyncPill } from "@suite/ui";

import { connectionView, type ChatConnection, type ChatGap } from "../model.js";

export interface ConnectionStateProps {
  readonly connection: ChatConnection;
  readonly gap: ChatGap | null;
}

/** The one connection pill and the sentence that explains a gap. */
export function ConnectionState({ connection, gap }: ConnectionStateProps) {
  const view = connectionView(connection, gap);
  return (
    <div className="flex items-center gap-2">
      <SyncPill situation={view.situation} label={view.label} tooltip={view.detail} />
      <span className="sr-only">{view.detail}</span>
    </div>
  );
}

export function ConnectionNotice({ connection, gap }: ConnectionStateProps) {
  const view = connectionView(connection, gap);
  if (connection === "synced") return null;
  return (
    <p
      role={connection === "gap" ? "alert" : "status"}
      className="border-b border-[var(--hairline)] bg-[var(--surface-sunk)] px-5 py-2 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]"
    >
      {view.detail}
    </p>
  );
}
