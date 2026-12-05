import "fake-indexeddb/auto";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { desktopBridge } from "../../src/host/bridge";
import { memoryDocuments, memoryFiles, memoryRecents } from "./test/fakeHost";

/**
 * A pack host mounts the pack with no file picker and no window to hand a file
 * to. A fresh install lists no documents, and that used to set the session's
 * workspace id to null, which `App` rendered as nothing. This is the first
 * screen a person on Suite Go sees; it has to be a workspace, not a blank frame.
 */

// React Flow measures its container; jsdom has no layout engine.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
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

describe("the first open on a pack host", () => {
  it("creates the first workspace and renders it instead of a blank frame", async () => {
    const documents = memoryDocuments();
    Object.assign(globalThis, {
      suite: {
        documents,
        files: memoryFiles(),
        recents: memoryRecents(),
        info: async () => ({ platform: "android" }),
      },
    });

    await import("./prelude");
    const bridge = desktopBridge();
    if (bridge === null) throw new Error("the prelude installed no bridge");

    const { configureDesktopSession } = await import("../../src/session/desktopDocument");
    expect(await configureDesktopSession(bridge)).toBe("new");

    const { default: App } = await import("../../src/App");
    render(<App />);

    // The shell names the new workspace in its own bar; the old boot left #root
    // with an empty div, so the request never settled.
    expect(await screen.findByTestId("workspace-name", {}, { timeout: 10_000 })).toHaveTextContent(
      "Untitled workspace",
    );
    // The document is real: the boot asked the host for it before the store loaded.
    await waitFor(() => expect(documents.files.size).toBe(1), { timeout: 10_000 });
  });
});
