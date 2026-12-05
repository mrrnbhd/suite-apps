import { type BudgetBridge, BudgetDocument } from "../../core/index.js";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";

import { DocumentReplica, WorkspaceContext } from "../store/snapshotStore";
import { UiAtomsProvider, useUiStore } from "../state/atoms";
import { Register } from "./Register";

const NOW = new Date(2026, 2, 15, 12, 0, 0, 0);

function setup() {
  const doc = BudgetDocument.create({ name: "Register", currency: "USD", now: NOW });
  const account = doc.createAccount(
    {
      name: "Checking",
      type: "checking",
      startingBalanceMinor: 100_000,
      startingDate: "2026-01-01",
    },
    NOW,
  );
  const transaction = doc.createTransaction(
    {
      accountId: account.id,
      date: "2026-01-05",
      amountMinor: -25_000,
      categoryId: null,
      payeeName: "Market",
    },
    NOW,
  );
  return { doc, account, transaction, replica: new DocumentReplica(doc) };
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

describe("register row", () => {
  const commit = vi.fn(async () => undefined);
  let replica: DocumentReplica | null = null;

  beforeEach(() => {
    commit.mockClear();
    window.suiteBudget = { commit } as unknown as BudgetBridge;
    useUiStore.setState({ newTransactionOpen: false, selectedTransactionId: null });
  });

  afterEach(() => {
    replica?.dispose();
    replica = null;
    delete window.suiteBudget;
    vi.unstubAllGlobals();
  });

  it("should not open the editor when a key lands on the cleared control", () => {
    const fixture = setup();
    replica = fixture.replica;

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    fireEvent.keyDown(screen.getByTitle("Mark cleared"), { key: "Enter" });
    fireEvent.keyDown(screen.getByTitle("Mark cleared"), { key: " " });

    expect(useUiStore.getState().newTransactionOpen).toBe(false);
    expect(useUiStore.getState().selectedTransactionId).toBeNull();
  });

  it.each(["Enter", " "])("should open the editor from the row itself with %s", (key) => {
    const fixture = setup();
    replica = fixture.replica;

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    const row = screen.getByText("Market").closest<HTMLElement>('[role="button"]');
    if (!row) throw new Error("the register row is not a button");

    fireEvent.keyDown(row, { key });

    expect(useUiStore.getState().selectedTransactionId).toBe(fixture.transaction.id);
    expect(useUiStore.getState().newTransactionOpen).toBe(true);
  });

  it("should toggle cleared and report the state as pressed", () => {
    const fixture = setup();
    replica = fixture.replica;

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    const toggle = screen.getByTitle("Mark cleared");
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(fixture.doc.getTransaction(fixture.transaction.id)?.cleared).toBe("cleared");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  it("should name each cleared toggle after its own row", () => {
    const fixture = setup();
    replica = fixture.replica;
    fixture.doc.createTransaction(
      {
        accountId: fixture.account.id,
        date: "2026-01-06",
        amountMinor: -1_200,
        categoryId: null,
        payeeName: "Cafe",
      },
      NOW,
    );

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    const market = screen.getByRole("button", { name: /^Cleared: Market on/ });
    const cafe = screen.getByRole("button", { name: /^Cleared: Cafe on/ });
    expect(market).not.toBe(cafe);
    // The visible column is "Cleared"; the name says the same and adds which row it belongs to.
    expect(market).toHaveAttribute("title", "Mark cleared");
  });

  it("should keep focus on the cleared control after a row action", () => {
    const fixture = setup();
    replica = fixture.replica;

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    const toggle = screen.getByTitle("Mark cleared");
    toggle.focus();
    fireEvent.click(toggle);

    expect(toggle).toHaveFocus();
    expect(fixture.doc.getTransaction(fixture.transaction.id)?.cleared).toBe("cleared");
  });

  it("should label the amount and balance cells the phone card repeats without a header", () => {
    const fixture = setup();
    replica = fixture.replica;

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    // The four-column header is hidden below `md`; the card carries its own labels.
    expect(screen.getAllByText("Out")[0]).toHaveClass("md:hidden");
    expect(screen.getAllByText("Bal")[0]).toHaveClass("md:hidden");
    expect(screen.getByText("Outflow").parentElement).toHaveClass("hidden", "md:grid");
  });

  it("should tighten the eight columns at tablet width without dropping one", () => {
    stubViewport(834);
    const fixture = setup();
    replica = fixture.replica;

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    const header = screen.getByText("Outflow").parentElement;
    if (header === null) throw new Error("the register header is not there");
    // The tablet set is narrower than the desktop one but still names all eight columns.
    expect(header).toHaveClass("md:grid-cols-[76px_minmax(120px,1.4fr)_minmax(96px,1fr)_minmax(64px,0.8fr)_92px_92px_92px_56px]");
    expect(header).not.toHaveClass(
      "md:grid-cols-[96px_minmax(150px,1.4fr)_minmax(120px,1fr)_minmax(100px,1fr)_110px_110px_110px_64px]",
    );
    const row = screen.getByText("Market").closest<HTMLElement>('[role="button"]');
    expect(row).toHaveClass("md:grid-cols-[76px_minmax(120px,1.4fr)_minmax(96px,1fr)_minmax(64px,0.8fr)_92px_92px_92px_56px]");
  });

  it("should keep focus on the expand control after a row action", () => {
    const fixture = setup();
    replica = fixture.replica;
    fixture.doc.createSplit(
      {
        accountId: fixture.account.id,
        date: "2026-01-07",
        payeeName: "Supermarket",
        splits: [
          { categoryId: null, amountMinor: -1_000 },
          { categoryId: null, amountMinor: -2_000 },
        ],
      },
      NOW,
    );

    render(
      <UiAtomsProvider>
        <WorkspaceContext.Provider value={fixture.replica}>
          <Register account={fixture.account} />
        </WorkspaceContext.Provider>
      </UiAtomsProvider>,
    );

    const expand = screen.getByRole("button", { name: "Expand split" });
    expand.focus();
    fireEvent.click(expand);

    const collapse = screen.getByRole("button", { name: "Collapse split" });
    expect(collapse).toHaveFocus();
  });
});
