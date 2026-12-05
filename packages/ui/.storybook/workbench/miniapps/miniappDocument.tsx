import type { SuperappServices } from "@suite/miniapp-runtime";
import { type ReactNode, useEffect, useState } from "react";

/**
 * Open a document through the in-memory superapp, then draw the miniapp's own surface.
 *
 * The bytes come from `superapp.documents`, not from a prop the story also uses, so
 * a story that renders is a story that actually crossed the miniapp bridge. The
 * decoder is the miniapp's own file reader, so a fixture that no longer matches the
 * miniapp's format fails here instead of drawing an empty surface.
 */
export interface MiniappDocumentProps<T> {
  readonly superapp: SuperappServices;
  readonly documentId: string;
  readonly decode: (bytes: Uint8Array) => T;
  readonly children: (document: T) => ReactNode;
}

export function MiniappDocument<T>({
  superapp,
  documentId,
  decode,
  children,
}: MiniappDocumentProps<T>) {
  const [document, setDocument] = useState<T | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void superapp.documents
      .open(documentId)
      .then((record) => {
        if (!live) return;
        if (record === null) {
          setFailure(`The mock superapp has no document "${documentId}".`);
          return;
        }
        setDocument(decode(record.bytes));
      })
      .catch((cause: unknown) => {
        if (!live) return;
        setFailure(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      live = false;
    };
  }, [superapp, documentId, decode]);

  if (failure !== null) {
    return (
      <p role="alert" className="text-[length:var(--text-body,13px)] text-[var(--ink)]">
        {failure}
      </p>
    );
  }
  if (document === null) {
    return (
      <p className="text-[length:var(--text-body,13px)] text-[var(--ink-muted)]">
        Opening the fixture document through the mock superapp…
      </p>
    );
  }
  return <>{children(document)}</>;
}
