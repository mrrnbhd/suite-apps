import { todayKey } from "@suite/planner-core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { App } from "./renderer/App";
import { bootDocument } from "./renderer/store/snapshotStore";
import { useUiStore } from "./renderer/store/uiStore";
import { memoryDocuments, memoryFiles, memoryRecents } from "./test/fakeHost";

/**
 * Planner on a phone host.
 *
 * Suite Go installs the same signed archive Desk installs and serves `window.suite` with the
 * capabilities Go declares: documents, files, recents and notifications. It does not serve the
 * optional `relay` or `commands` channels. This mounts the pack over exactly that shape and
 * proves both halves of the contract: the workspace opens, and a capability the host withholds
 * refuses in words rather than crashing or pretending to connect.
 */
describe("Planner on the phone host", () => {
  beforeEach(() => {
    useUiStore.setState({
      view: "today",
      selectedDate: todayKey(),
      selectedTaskId: null,
      notice: null,
    });
  });

  afterEach(() => {
    cleanup();
    const global = globalThis as {
      __suitePlannerPack?: { dispose(): void };
      suite?: unknown;
      suitePlanner?: unknown;
    };
    global.__suitePlannerPack?.dispose();
    delete global.__suitePlannerPack;
    delete global.suitePlanner;
    delete global.suite;
  });

  it("opens without the optional relay and says so instead of pretending to sync", async () => {
    const documents = memoryDocuments();
    const files = memoryFiles();
    const recents = memoryRecents();
    (globalThis as { suite?: unknown }).suite = {
      documents,
      files,
      recents,
      info: async () => ({ platform: "android" }),
    };
    await import("./prelude");

    const { replica } = await bootDocument();
    render(<App replica={replica} />);

    // The day plan is the pack's first surface, not a blank frame or an error.
    expect(await screen.findByLabelText("Capture a task")).toBeInTheDocument();
    expect(await screen.findByText("Local only")).toBeInTheDocument();

    const bridge = (
      globalThis as {
        suitePlanner?: {
          syncEnable(url: string): Promise<{ readonly status: unknown }>;
          recentDocuments(): Promise<readonly unknown[]>;
        };
      }
    ).suitePlanner;
    if (bridge === undefined) throw new Error("the prelude did not install the bridge");

    const refused = await bridge.syncEnable("ws://127.0.0.1:8787/sync");
    expect(refused.status).toMatchObject({ state: "refused" });
    expect(JSON.stringify(refused.status)).toMatch(/relay capability/u);

    // `recents` is served by this host; an empty list is an answer, not a failure.
    expect(await bridge.recentDocuments()).toEqual([]);
  });
});
