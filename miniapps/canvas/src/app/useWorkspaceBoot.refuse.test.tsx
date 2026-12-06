import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WorkspaceDocument } from "../graph/index.js";
import { rememberWorkspaceName } from "../session/workspaceName";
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
 * **Why there is one test per write site.** An earlier draft asserted only the
 * seed effect's refusal, and removing either of the boot's other two guards — the
 * launcher-name adopt and the board mint — still left it green, because the
 * fixture never reached those effects. A guard the test cannot catch is the same
 * failure the architecture test had. Each write site therefore gets its own case
 * with the input that would trigger it, and each fails if its guard is removed.
 *
 * **Why byte-identity.** A staged write that was never committed still changes an
 * exported snapshot (Loro exports staged state), so `commit` is no choke point and
 * a write count would prove only that one subscriber fired. Comparing the whole
 * snapshot proves the document nobody can read is the document that stays.
 */

const ORIGINAL_URL = window.location.href;
const META = "meta";

/**
 * A document whose own meta claims a version this build cannot open.
 *
 * `seeded` decides which effects would write without the guard: an unseeded,
 * empty document is what the seed effect and the board mint act on, while a
 * document that has a board and a card exercises the seed effect's
 * `ensureDefaultTypes` repair rather than its first-write branch.
 */
function newerDocument(options: {
  readonly seeded: boolean;
  /** Marked seeded but with no board: only the board-mint effect would write. */
  readonly seededWithoutBoards?: boolean;
}): WorkspaceDocument {
  const workspace = new WorkspaceDocument();
  if (options.seeded) {
    const board = workspace.ensureBoard();
    workspace.createCard({ id: "c1", boardId: board.id, position: { x: 0, y: 0 } });
  }
  if (options.seededWithoutBoards === true) workspace.markSeeded();
  workspace.doc.getMap(META).set("schemaVersion", 7);
  workspace.doc.commit();
  return workspace;
}

/** The bytes of a document, so "nothing was written" is a fact about the file. */
function bytesOf(workspace: WorkspaceDocument): Uint8Array {
  return new Uint8Array(workspace.exportSnapshot());
}

/**
 * The snapshot the boot sees. For the board-mint case this is taken before the
 * boot writes anything, so an empty projection is what `ensureBoard` would act on.
 * A test that wants the projection empty passes `snapshotOverride`.
 */
function boot(
  workspace: WorkspaceDocument,
  snapshotOverride?: ReturnType<typeof readWorkspace>,
): ReturnType<typeof renderHook> {
  window.history.replaceState(null, "", "/?workspace=ws-1&fresh=1");
  return renderHook(() =>
    useWorkspaceBoot({
      workspace,
      workspaceId: "ws-1",
      workspaceName: "",
      setWorkspaceName: () => {},
      snapshot: snapshotOverride ?? readWorkspace(workspace),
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

const EMPTY_SNAPSHOT = {
  boards: [],
  cards: [],
  placements: [],
  edges: [],
  types: [],
  tags: [],
  sections: [],
  references: [],
} as unknown as ReturnType<typeof readWorkspace>;

afterEach(() => {
  window.history.replaceState(null, "", ORIGINAL_URL);
  window.localStorage.clear();
});

describe("the boot refuses a document it cannot open", () => {
  it("leaves a seeded newer document byte-identical: no type stamp, no seed, no repair", () => {
    // The seed effect is the one that stamps `schemaVersion`, and it also runs
    // `ensureDefaultTypes` and the reference index on a document that is already
    // seeded, so this is the case that catches the seed guard being removed.
    const workspace = newerDocument({ seeded: true });
    const before = bytesOf(workspace);

    const hook = boot(workspace);
    hook.unmount();

    expect(bytesOf(workspace)).toEqual(before);
    expect(workspace.schemaVersion()).toBe(7);
    expect(workspace.hasSupportedSchema()).toBe(false);
  });

  it("leaves an empty newer document byte-identical: no first board, no starter cards", () => {
    // The unseeded, empty document is what makes the seed effect take its
    // first-write branch: `ensureBoard`, the starter cards, `markSeeded`. It also
    // makes the board-resolution effect see an empty projection and call
    // `ensureBoard`, which is the second write site.
    const workspace = newerDocument({ seeded: false });
    const before = bytesOf(workspace);

    const hook = boot(workspace, EMPTY_SNAPSHOT);
    hook.unmount();

    expect(bytesOf(workspace)).toEqual(before);
    expect(workspace.listBoards()).toHaveLength(0);
    expect(workspace.listCards()).toHaveLength(0);
    expect(workspace.hasSeeded()).toBe(false);
  });

  it("does not adopt the launcher's mirrored name into a refused document", () => {
    // The name-adopt effect writes only when the document has no name of its own
    // and the launcher mirror holds one. Both are primed here, so removing that
    // guard writes a name and this fails.
    const workspace = newerDocument({ seeded: true });
    expect(workspace.hasWorkspaceName()).toBe(false);
    rememberWorkspaceName("ws-1", "Research");
    const before = bytesOf(workspace);

    const hook = boot(workspace);
    hook.unmount();

    expect(bytesOf(workspace)).toEqual(before);
    expect(workspace.hasWorkspaceName()).toBe(false);
  });

  it("does not mint a board for a refused document even on an empty projection", () => {
    // The board-resolution effect calls `ensureBoard` when the projection is
    // empty. The document is marked seeded with no boards, so the seed effect
    // takes no write branch of its own and the board mint is the *only* effect
    // that would write: removing just that guard adds a board and fails here.
    const workspace = newerDocument({ seeded: false, seededWithoutBoards: true });
    expect(workspace.hasSeeded()).toBe(true);
    expect(workspace.listBoards()).toHaveLength(0);
    const before = bytesOf(workspace);

    const hook = boot(workspace, EMPTY_SNAPSHOT);
    hook.unmount();

    expect(bytesOf(workspace)).toEqual(before);
    expect(workspace.listBoards()).toHaveLength(0);
  });

  it("stamps and seeds a document it can read, as the control", () => {
    // The same boot over a supported document writes normally, so the cases above
    // refuse the version rather than every boot.
    const workspace = new WorkspaceDocument();
    const before = bytesOf(workspace);

    const hook = boot(workspace);
    hook.unmount();

    expect(bytesOf(workspace)).not.toEqual(before);
    expect(workspace.hasSeeded()).toBe(true);
    expect(workspace.listBoards().length).toBeGreaterThan(0);
    expect(workspace.schemaVersion()).toBe(6);
  });
});
