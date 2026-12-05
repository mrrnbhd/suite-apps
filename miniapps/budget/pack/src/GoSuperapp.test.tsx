import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "@effect/vitest";

import { App } from "./renderer/App";
import { UiAtomsProvider } from "./renderer/state/atoms";
import { memoryDocuments, memoryFiles } from "./test/fakeHost";

/**
 * Budget on the phone host.
 *
 * Suite Go installs the same signed archive Desk installs and serves `window.suite` with the two
 * capabilities Budget declares — `documents` and `files` — and nothing else. This mounts the miniapp
 * over that shape and proves the budget opens through the launcher: no relay, no network client
 * and no second host service is needed.
 */
describe("Budget on the phone host", () => {
  afterEach(() => {
    const global = globalThis as {
      __suiteBudgetMiniapp?: { dispose(): void };
      suite?: unknown;
      suiteBudget?: unknown;
    };
    global.__suiteBudgetMiniapp?.dispose();
    delete global.__suiteBudgetMiniapp;
    delete global.suiteBudget;
    delete global.suite;
  });

  it("opens a budget with the document and file store this host serves", async () => {
    const documents = memoryDocuments();
    const files = memoryFiles();
    (globalThis as { suite?: unknown }).suite = {
      documents,
      files,
      info: async () => ({ platform: "android" }),
      launch: async () => ({ kind: "create" }),
    };
    await import("./prelude");

    render(
      <UiAtomsProvider>
        <App />
      </UiAtomsProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: /create budget/i }));

    await waitFor(() => expect(screen.getAllByText("My Budget").length).toBeGreaterThan(0));
    expect(screen.queryByText("Something went wrong")).toBeNull();
    expect(documents.files.size).toBe(1);
  });
});
