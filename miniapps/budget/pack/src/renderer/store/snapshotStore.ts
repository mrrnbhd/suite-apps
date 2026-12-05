import { BudgetDocument, type BudgetSnapshot } from "../../core/index.js";
import { DocumentReplica as SharedDocumentReplica } from "@suite/miniapp-runtime";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { createContext, useContext, useMemo } from "react";

import { getBridge } from "../platform/bridge";

/**
 * The renderer's replica of the open budget. `@suite/miniapp-runtime` owns the single `observe`
 * call site: edits are merged locally, forwarded to main as CRDT updates, and the UI reads a
 * rebuilt snapshot. This file names Budget's document and bridge for that runtime.
 */
export class DocumentReplica extends SharedDocumentReplica<BudgetDocument, BudgetSnapshot> {
  constructor(doc: BudgetDocument) {
    super({
      doc,
      load: BudgetDocument.fromSnapshot,
      commit: (update) => getBridge().commit(update),
      errorLabel: "Suite Budget",
    });
  }

  undo(): void {
    this.document.undo();
  }

  redo(): void {
    this.document.redo();
  }

  canUndo(): boolean {
    return this.document.canUndo();
  }

  canRedo(): boolean {
    return this.document.canRedo();
  }
}

export const WorkspaceContext = createContext<DocumentReplica | null>(null);

export function bootDocument(snapshot: Uint8Array): DocumentReplica {
  return new DocumentReplica(BudgetDocument.fromSnapshot(snapshot));
}

export function useReplica(): DocumentReplica {
  const replica = useContext(WorkspaceContext);
  if (!replica) throw new Error("useReplica must be used inside WorkspaceContext");
  return replica;
}

/**
 * The open budget's snapshot as an atom.
 *
 * The replica stays the single source: the atom subscribes to it, writes each new snapshot
 * to itself, and React renders the value the atom holds. No component keeps document state.
 */
export function useWorkspaceSnapshot(): BudgetSnapshot {
  const replica = useReplica();
  const snapshot = useMemo(
    () =>
      Atom.readable((get) => {
        get.addFinalizer(replica.subscribe(() => get.setSelf(replica.getSnapshot())));
        return replica.getSnapshot();
      }),
    [replica],
  );
  return useAtomValue(snapshot);
}
