import type { PackHost } from "@suite/miniapp-runtime";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Open a document through the in-memory host, then draw the pack's own surface.
 *
 * The bytes come from `host.documents`, not from a prop the story also uses, so
 * a story that renders is a story that actually crossed the pack bridge. The
 * decoder is the pack's own file reader, so a fixture that no longer matches the
 * pack's format fails here instead of drawing an empty surface.
 */
export interface PackDocumentProps<T> {
  readonly host: PackHost;
  readonly documentId: string;
  readonly decode: (bytes: Uint8Array) => T;
  readonly children: (document: T) => ReactNode;
}

export function PackDocument<T>({
  host,
  documentId,
  decode,
  children,
}: PackDocumentProps<T>) {
  const [document, setDocument] = useState<T | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void host.documents
      .open(documentId)
      .then((record) => {
        if (!live) return;
        if (record === null) {
          setFailure(`The mock host has no document "${documentId}".`);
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
  }, [host, documentId, decode]);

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
        Opening the fixture document through the mock host…
      </p>
    );
  }
  return <>{children(document)}</>;
}
