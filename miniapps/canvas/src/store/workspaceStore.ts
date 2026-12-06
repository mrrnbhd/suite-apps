import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Board, Card, GraphEdge } from "../graph/index.js";
import type { WorkspaceSnapshot } from "../hooks/snapshotMerge";
import { useCanvasStore } from "./useCanvasStore";
import { type WorkspaceSnapshotStore, workspaceSnapshotStore } from "./workspaceSnapshotStore";

export function useWorkspaceStore(): WorkspaceSnapshotStore {
  const workspace = useCanvasStore((state) => state.workspace);
  return workspaceSnapshotStore(workspace);
}

/**
 * The workspace's own name, read through its meta subscription.
 *
 * The name lives in the document's `meta` map, not in the snapshot, so it gets its own external
 * store: `observeWorkspaceMeta` is the change signal, and a component never keeps a second copy
 * that a rename or a hydration could leave stale.
 */
export function useWorkspaceName(): string {
  const workspace = useCanvasStore((state) => state.workspace);
  const subscribe = useCallback(
    (listener: () => void) => workspace.observeWorkspaceMeta(listener),
    [workspace],
  );
  const get = useCallback(() => workspace.workspaceName(), [workspace]);
  return useSyncExternalStore(subscribe, get, get);
}

function useSelect<T>(select: (snapshot: WorkspaceSnapshot) => T): T {
  const store = useWorkspaceStore();
  const get = () => select(store.getSnapshot());
  return useSyncExternalStore(store.subscribe, get, get);
}

/**
 * Whole-workspace binding for consumers that genuinely read several sections
 * (`CanvasBoard`, the shell). The snapshot identity only changes when a
 * section did, and unchanged sections keep their array identity.
 */
export function useWorkspaceSnapshot(): WorkspaceSnapshot {
  const store = useWorkspaceStore();
  const ready = useCanvasStore((state) => state.ready);
  const synced = useCanvasStore((state) => state.synced);

  // biome-ignore lint/correctness/useExhaustiveDependencies: ready/synced are re-read triggers, not inputs.
  useEffect(() => {
    store.refresh();
  }, [store, ready, synced]);

  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function useBoards(): Board[] {
  return useSelect((snapshot) => snapshot.boards);
}

export function useCards(): Card[] {
  return useSelect((snapshot) => snapshot.cards);
}

export function useEdges(): GraphEdge[] {
  return useSelect((snapshot) => snapshot.edges);
}

export function useCard(cardId: string | null | undefined): Card | undefined {
  const store = useWorkspaceStore();
  const get = () => (cardId ? store.card(cardId) : undefined);
  return useSyncExternalStore(store.subscribe, get, get);
}
