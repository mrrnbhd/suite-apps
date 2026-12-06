import { CanvasMark } from "../chrome/CanvasMark";

export interface NewerDocumentProps {
  /** The schema the file claims, as the document's own meta records it. */
  readonly found: number;
  /** The newest schema this build can open. */
  readonly supported: number;
}

/**
 * Stand-in page for a document this build is too old to open.
 *
 * The alternative was worse than a refusal: the boot used to stamp the newer
 * document down to this build's schema and save it back, so opening it once
 * quietly deleted the records a newer build had written. The document is left
 * untouched and the page says why, with no button, because nothing this build
 * can do makes it able to read a schema it does not know.
 */
export function NewerDocument({ found, supported }: NewerDocumentProps) {
  return (
    <div
      className="app-canvas flex h-screen w-screen flex-col items-center justify-center gap-4 px-6 text-center"
      data-testid="newer-document"
      data-schema-found={found}
      data-schema-supported={supported}
    >
      <CanvasMark size="lg" />
      <div className="max-w-[360px]">
        <h1 className="text-[15px] font-semibold text-[var(--ink)]">
          This canvas was made by a newer Suite.
        </h1>
        <p className="mt-1 text-[12px] leading-5 text-[var(--ink-muted)]">
          It uses schema {found}, and this build can open up to {supported}. It has not been
          changed; open it in a newer Suite.
        </p>
      </div>
    </div>
  );
}
