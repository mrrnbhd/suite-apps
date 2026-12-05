import "fake-indexeddb/auto";

import {
  buildWorkspaceFile,
  WorkspaceDocument,
  type WorkspaceFileManifest,
} from "../../src/graph/index.js";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryDocuments, memoryFiles } from "./test/fakeHost";

/**
 * Canvas opened at tablet width, inside the pack host.
 *
 * The rendered half of the tablet work: the shell publishes the shared viewport name, and the
 * library takes the edge-panel shape instead of the floating drawer. `styles/tablet.css` is proved
 * by its own source test; this proves the two join up on a real render at 834 — the width the epic
 * names — rather than at the desktop fallback every other pack test runs under.
 *
 * It is a separate file because the prelude installs `window.suiteDesktop` once per module graph;
 * a second boot in the same file would import a cached prelude and assert against the first boot.
 */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const WORKSPACE_ID = "33333333-3333-4333-8333-333333333333";

function counts(workspace: WorkspaceDocument): WorkspaceFileManifest {
  return {
    boards: workspace.listBoards().length,
    cards: workspace.listCards().length,
    types: workspace.listTypes().length,
    tags: workspace.listTags().length,
  };
}

/** Answer the two shared viewport queries from one width, and nothing else. */
function stubViewport(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const minimum = query.match(/min-width:\s*(\d+)px/u);
    return {
      matches: minimum === null ? false : width >= Number(minimum[1]),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    };
  });
}

beforeEach(() => {
  stubViewport(834);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.viewport;
  const scope = globalThis as {
    __suiteCanvasPack?: { dispose(): void };
    suite?: unknown;
    suiteDesktop?: unknown;
  };
  scope.__suiteCanvasPack?.dispose();
  delete scope.__suiteCanvasPack;
  delete scope.suiteDesktop;
  delete scope.suite;
});

describe("Canvas opens on a tablet", () => {
  it("publishes the tablet viewport and puts the library on the edge", async () => {
    const workspace = new WorkspaceDocument();
    const board = workspace.createBoard({ name: "Tablet board" });
    const card = workspace.createCard({
      boardId: board.id,
      position: { x: 0, y: 0 },
      fromTemplate: false,
    });
    workspace.setTitleText(card.id, "Board on a tablet");
    workspace.renameWorkspace("Tablet workspace");

    const documents = memoryDocuments({
      [WORKSPACE_ID]: new TextEncoder().encode(
        JSON.stringify(
          buildWorkspaceFile({
            workspaceId: WORKSPACE_ID,
            snapshot: new Uint8Array(workspace.exportSnapshot()),
            manifest: counts(workspace),
          }),
        ),
      ),
    });
    Object.assign(globalThis, {
      suite: { documents, files: memoryFiles(), info: async () => ({ platform: "android" }) },
    });

    await import("./prelude");

    const { desktopBridge } = await import("../../src/host/bridge");
    const bridge = desktopBridge();
    if (bridge === null) throw new Error("the prelude installed no bridge");
    const { configureDesktopSession } = await import("../../src/session/desktopDocument");
    await configureDesktopSession(bridge);

    const { default: App } = await import("../../src/App");
    render(<App />);

    expect(
      await screen.findByText("Board on a tablet", {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    // The shell has published the shared name the tablet sheet keys off.
    await waitFor(() => expect(document.documentElement.dataset.viewport).toBe("tablet"));

    // The library is one dock press away, and it reports the edge-panel shape.
    const libraryButton = screen.getByTestId("dock-library");
    act(() => {
      fireEvent.click(libraryButton);
    });
    const drawer = await screen.findByTestId("library-drawer", {}, { timeout: 10_000 });
    expect(drawer).toHaveAttribute("data-surface", "side");
    expect(drawer).toHaveAttribute("data-viewport", "tablet");
    // The rows are still there; the tablet arrangement is a move, not a removal.
    expect(screen.getByTestId("library-search")).toBeInTheDocument();
  });
});
