import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceDocument } from "../graph/index.js";
import { readWorkspace } from "../store/workspaceSnapshotStore";
import { useWorkspaceBoot } from "./useWorkspaceBoot";

/**
 * Boot refuses a document it cannot open, and writes nothing into it.
 *
 * The bug this pins: a file whose envelope claimed schema 6 and whose Loro meta
 * claimed 7 opened, the boot's own `ensureDefaultTypes` stamped the meta down to
 * 6, and the next save wrote a v6 file with the newer records gone. That is the
 * third time this port produced the class Budget (#642) and Planner (#651) fixed,
 * so the guard is here, at the boot, where no save can run first.
 *
 * The assertion is byte-identical rather than a write count: a count proves a
 * particular `subscribe` fired, while the bytes prove the document nobody can
 * read is the document that stays on disk.
 */

const ORIGINAL_URL = window.location.href;
const META = "meta";

/** A document whose own meta claims a version this build cannot open. */
function newerDocument(version: number): WorkspaceDocument {
  const workspace = new WorkspaceDocument();
  const board = workspace.ensureBoard();
  workspace.createCard({ id: "c1", boardId: board.id, position: { x: 0, y: 0 } });
  workspace.doc.getMap(META).set("schemaVersion", version);
  workspace.doc.commit();
  return workspace;
}

/** The bytes of a document, so "nothing was written" is a fact about the file. */
function bytesOf(workspace: WorkspaceDocument): Uint8Array {
  return new Uint8Array(workspace.exportSnapshot());
}

function boot(workspace: WorkspaceDocument): ReturnType<typeof renderHook> {
  window.history.replaceState(null, "", "/?workspace=ws-1&fresh=1");
  return renderHook(() =>
    useWorkspaceBoot({
      workspace,
      workspaceId: "ws-1",
      workspaceName: "",
      setWorkspaceName: () => {},
      snapshot: readWorkspace(workspace),
      share: null,
      readOnly: false,
      ready: true,
      synced: true,
      standalone: true,
      activeBoardId: null,
      newTab: false,
      setActiveBoardId: () => {},
      connect: () => {},
      provider: null,
      sync: null,
      presence: null,
      bindPresence: () => {},
      setBoard: () => {},
      editingNodeId: null,
      editingField: "title",
      setFocus: () => {},
      openInspector: () => {},
    }),
  );
}

afterEach(() => {
  window.history.replaceState(null, "", ORIGINAL_URL);
  window.localStorage.clear();
});

describe("the boot refuses a document it cannot open", () => {
  it("leaves the newer document byte-identical: no stamp, no seed, no repair", () => {
    const workspace = newerDocument(7);
    const before = bytesOf(workspace);

    const hook = boot(workspace);
    hook.unmount();

    // The down-stamp is the failure, and it is a write, so compare the bytes.
    expect(bytesOf(workspace)).toEqual(before);
    expect(workspace.schemaVersion()).toBe(7);
    expect(workspace.hasSupportedSchema()).toBe(false);
  });

  it("does not create a board, a starter card, a type repair or a reference index", () => {
    const workspace = newerDocument(7);
    const boards = workspace.listBoards().length;
    const cards = workspace.listCards().length;
    const types = workspace.listTypes().length;

    const hook = boot(workspace);
    hook.unmount();

    expect(workspace.listBoards().length).toBe(boards);
    expect(workspace.listCards().length).toBe(cards);
    expect(workspace.listTypes().length).toBe(types);
    expect(workspace.hasSeeded()).toBe(false);
  });

  it("does not re-stamp a document it can read, as the control", () => {
    // The same boot over a supported document writes normally, so the guard above
    // is refusing the version rather than every boot.
    const workspace = new WorkspaceDocument();
    const hook = boot(workspace);
    hook.unmount();

    expect(workspace.hasSeeded()).toBe(true);
    expect(workspace.listBoards().length).toBeGreaterThan(0);
    expect(workspace.schemaVersion()).toBe(6);
  });
});
