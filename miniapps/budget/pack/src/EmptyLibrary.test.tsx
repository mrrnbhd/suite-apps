import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { App } from "./renderer/App";
import { UiAtomsProvider } from "./renderer/state/atoms";
import { memoryDocuments, memoryFiles } from "./test/fakeHost";

/**
 * A fresh miniapp host opens Budget with no document and a launcher context.
 *
 * Suite Go has no shell window to hand the miniapp a file and no file picker at
 * launch, so the miniapp has to offer the first budget itself. Before this, the
 * app rendered nothing for that state.
 */
describe("Budget on a fresh miniapp host", () => {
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

  it("renders the empty library and the first-budget action instead of a blank frame", async () => {
    const documents = memoryDocuments();
    (globalThis as { suite?: unknown }).suite = {
      documents,
      files: memoryFiles(),
      info: async () => ({ platform: "android" }),
      launch: async () => ({ kind: "launcher" }),
    };
    await import("./prelude");

    const { container } = render(
      <UiAtomsProvider>
        <App />
      </UiAtomsProvider>,
    );

    expect(await screen.findByTestId("budget-launcher")).toBeInTheDocument();
    // The launcher settles its list after the deferred `listBudgets` resolves.
    expect(await screen.findByTestId("budget-empty")).toBeInTheDocument();
    expect(container.innerHTML.length).toBeGreaterThan(0);
    // An empty library is a choice, not a document invented behind the reader.
    expect(documents.files.size).toBe(0);

    // The empty state asks for the first budget through the app's existing dialog.
    fireEvent.click(screen.getAllByRole("button", { name: "New budget" })[0] as HTMLElement);
    expect(await screen.findByRole("heading", { name: "New budget" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create budget" })).toBeInTheDocument();
  });
});
