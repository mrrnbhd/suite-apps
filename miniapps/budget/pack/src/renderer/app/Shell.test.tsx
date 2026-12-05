import { type BudgetBridge, BudgetDocument } from "../../core/index.js";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";

import { DocumentReplica, WorkspaceContext } from "../store/snapshotStore";
import { UiAtomsProvider, useUiStore } from "../state/atoms";
import { Shell } from "./Shell";

/**
 * The phone's navigation.
 *
 * The desktop rail is `hidden` below `md`, so the bar is the only way between Plan,
 * Accounts and Reports on a phone; the low-frequency tools live in its sheet. jsdom
 * has no layout, so this proves the controls exist, are named, and change the view.
 */
const NOW = new Date(2026, 2, 15, 12, 0, 0, 0);

function setup() {
  const doc = BudgetDocument.create({ name: "Phone", currency: "USD", now: NOW });
  doc.createAccount(
    {
      name: "Checking",
      type: "checking",
      startingBalanceMinor: 100_000,
      startingDate: "2026-03-01",
    },
    NOW,
  );
  return new DocumentReplica(doc);
}

function stubViewport(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const minimum = Number(query.match(/min-width:\s*(\d+)px/u)?.[1] ?? 0);
    return {
      matches: width >= minimum,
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

describe("Budget's phone navigation", () => {
  const commit = vi.fn(async () => undefined);
  let replica: DocumentReplica | null = null;

  beforeEach(() => {
    window.suiteBudget = { commit } as unknown as BudgetBridge;
    useUiStore.setState({
      view: "plan",
      month: "2026-03",
      selectedAccountId: null,
      notice: null,
    });
  });

  afterEach(() => {
    replica?.dispose();
    replica = null;
    delete window.suiteBudget;
    vi.unstubAllGlobals();
  });

  function renderShell() {
    replica = setup();
    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={replica}>
          <Shell
            onCloseBudget={() => undefined}
            onExportBudget={() => undefined}
            onExportRecords={() => undefined}
          />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );
    return replica;
  }

  it("names the four primary destinations and marks the current one", () => {
    stubViewport(390);
    renderShell();

    const nav = screen.getByTestId("mobile-nav");
    expect(within(nav).getByRole("button", { name: "Plan" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("button", { name: "Accounts" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Reports" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Tools" })).toBeInTheDocument();
  });

  it("puts the desktop rail in the shared frame's navigation landmark", () => {
    renderShell();

    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(within(nav).getByRole("listbox", { name: "Views" })).toBeInTheDocument();
    expect(within(nav).getByRole("option", { name: "Plan" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(nav).getByRole("listbox", { name: "On budget accounts" })).toBeInTheDocument();
    expect(within(nav).getByRole("listbox", { name: "Tools" })).toBeInTheDocument();
  });

  it("switches views and accounts from the desktop rail's listboxes", () => {
    renderShell();

    const nav = screen.getByRole("navigation", { name: "Sections" });
    fireEvent.click(within(nav).getByRole("option", { name: "Reports" }));
    expect(useUiStore.getState().view).toBe("reports");
    expect(screen.getByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();

    fireEvent.click(within(nav).getByRole("option", { name: /Checking/u }));
    expect(useUiStore.getState().view).toBe("accounts");
    expect(useUiStore.getState().selectedAccountId).not.toBeNull();
  });

  it("omits the desktop rail below the breakpoint", () => {
    stubViewport(390);
    renderShell();

    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
    expect(screen.getByTestId("mobile-nav")).toBeInTheDocument();
  });

  it("gives a tablet the shared drawer instead of the rail, and closes it on a choice", async () => {
    stubViewport(834);
    renderShell();

    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
    expect(screen.queryByTestId("mobile-nav")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open sections" }));

    const drawer = screen.getByRole("dialog", { name: "Sections" });
    fireEvent.click(within(drawer).getByRole("option", { name: "Reports" }));

    expect(useUiStore.getState().view).toBe("reports");
    expect(screen.getByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Sections" })).toBeNull());
  });

  it("changes the view from the phone bar", () => {
    stubViewport(390);
    renderShell();

    fireEvent.click(within(screen.getByTestId("mobile-nav")).getByRole("button", { name: "Reports" }));

    expect(useUiStore.getState().view).toBe("reports");
    expect(screen.getByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
  });

  it("keeps schedules, payees and rules one tap away in the tools sheet", () => {
    stubViewport(390);
    renderShell();

    fireEvent.click(within(screen.getByTestId("mobile-nav")).getByRole("button", { name: "Tools" }));

    const sheet = screen.getByRole("dialog", { name: "Tools" });
    fireEvent.click(within(sheet).getByRole("button", { name: "Schedules" }));
    expect(useUiStore.getState().view).toBe("schedules");

    fireEvent.click(within(screen.getByTestId("mobile-nav")).getByRole("button", { name: "Tools" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Tools" })).getByRole("button", { name: "Payees" }),
    );
    expect(useUiStore.getState().view).toBe("payees");

    fireEvent.click(within(screen.getByTestId("mobile-nav")).getByRole("button", { name: "Tools" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Tools" })).getByRole("button", { name: "Rules" }),
    );
    expect(useUiStore.getState().view).toBe("rules");
  });
});
