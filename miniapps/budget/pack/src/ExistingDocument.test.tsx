import { BudgetDocument } from "./core/index.js";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { App } from "./renderer/App";
import { UiAtomsProvider } from "./renderer/state/atoms";
import { memoryDocuments, memoryFiles } from "./test/fakeHost";

const NOW = new Date("2026-02-03T04:05:06.000Z");

/**
 * A host that launches an existing document must land on the register.
 *
 * The launcher reads and parses up to a hundred budgets; showing it for one
 * frame while the document opens both flashes the library and pays that cost.
 */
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

describe("Budget with a document launch", () => {
  it("opens the register without rendering the library or listing budgets", async () => {
    const doc = BudgetDocument.create({ name: "Existing budget", currency: "USD", now: NOW });
    doc.applyStarterTemplate("blank", NOW);
    const id = `${doc.getMeta().budgetId}.budget`;
    const documents = memoryDocuments({ [id]: doc.snapshot() });

    let listCalls = 0;
    const list = documents.list.bind(documents);
    documents.list = async () => {
      listCalls += 1;
      return list();
    };

    (globalThis as { suite?: unknown }).suite = {
      documents,
      files: memoryFiles(),
      info: async () => ({ platform: "linux" }),
      launch: async () => ({ kind: "document", documentId: id }),
    };
    await import("./prelude");

    render(
      <UiAtomsProvider>
        <App />
      </UiAtomsProvider>,
    );

    expect((await screen.findAllByText("Existing budget")).length).toBeGreaterThan(0);
    expect(screen.queryByTestId("budget-launcher")).toBeNull();
    expect(listCalls).toBe(0);
  });
});
