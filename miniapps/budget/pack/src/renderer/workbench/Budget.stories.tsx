import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { useLayoutEffect, useMemo, type ReactNode } from "react";

import { AccountsView } from "../accounts/AccountsView";
import { TransactionDialog } from "../accounts/TransactionDialog";
import { ImportWizard } from "../import/ImportWizard";
import { BudgetLauncher } from "../launcher/BudgetLauncher";
import { PayeesView } from "../payees/PayeesView";
import { PlanView } from "../plan/PlanView";
import { ReportsView } from "../reports/ReportsView";
import { RulesView } from "../rules/RulesView";
import { SchedulesView } from "../schedules/SchedulesView";
import { Sidebar } from "../app/Sidebar";
import { UiAtomsProvider } from "../state/atoms";
import { WorkspaceContext } from "../store/snapshotStore";
import { createFixture, defaultUi, seedUi, stubBridge, type BudgetFixture } from "./fixtures";
import "../theme/styles.css";

const PLAN_UI = { ...defaultUi, view: "plan" as const };
const ACCOUNTS_UI = {
  ...defaultUi,
  view: "accounts" as const,
  selectedAccountId: null,
};
const REPORTS_UI = { ...defaultUi, view: "reports" as const };
const RULES_UI = { ...defaultUi, view: "rules" as const };
const SCHEDULES_UI = { ...defaultUi, view: "schedules" as const };
const PAYEES_UI = { ...defaultUi, view: "payees" as const };
const TRANSACTION_UI = {
  ...defaultUi,
  newTransactionOpen: true,
  selectedAccountId: null,
};
const IMPORT_UI = { ...defaultUi, importOpen: true };

function BudgetSurface({
  seed,
  children,
}: {
  readonly seed: typeof defaultUi;
  readonly children: (fixture: BudgetFixture) => ReactNode;
}) {
  const fixture = useMemo(() => {
    stubBridge();
    return createFixture();
  }, []);
  useLayoutEffect(() => {
    seedUi(seed);
  }, [seed]);
  return (
    <UiAtomsProvider>
      <WorkspaceContext.Provider value={fixture.replica}>
        <div className="h-dvh overflow-auto bg-canvas text-ink">{children(fixture)}</div>
      </WorkspaceContext.Provider>
    </UiAtomsProvider>
  );
}

function LibrarySurface({
  entries,
}: {
  readonly entries: "loading" | "empty" | "ready" | "error";
}) {
  useLayoutEffect(() => {
    if (entries === "loading") {
      stubBridge({ listBudgets: () => new Promise(() => undefined) });
    } else if (entries === "error") {
      stubBridge({
        listBudgets: async () => {
          throw new Error("The document service did not answer.");
        },
      });
    } else if (entries === "empty") {
      stubBridge({ listBudgets: async () => [] });
    } else {
      stubBridge({
        listBudgets: async () => [
          {
            id: "household.budget",
            name: "Household",
            path: "household.budget",
            currency: "USD",
            createdAt: "2026-01-01T12:00:00.000Z",
            lastOpenedAt: "2026-03-15T12:00:00.000Z",
          },
          {
            id: "travel.budget",
            name: "Travel fund",
            path: "travel.budget",
            currency: "EUR",
            createdAt: "2026-02-01T12:00:00.000Z",
            lastOpenedAt: "2026-03-01T09:00:00.000Z",
          },
        ],
      });
    }
  }, [entries]);
  return (
    <div className="h-dvh overflow-auto bg-canvas text-ink">
      <BudgetLauncher
        busy={false}
        onOpen={() => undefined}
        onCreate={() => undefined}
        onImport={() => undefined}
      />
    </div>
  );
}

const meta = {
  title: "Miniapps/Budget/Screens",
  component: PlanView,
  tags: ["miniapp:budget", "layer:surface", "status:ready"],
  parameters: { layout: "fullscreen", ownFrame: true },
} satisfies Meta<typeof PlanView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Library: Story = {
  render: () => <LibrarySurface entries="ready" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /Household/ }));
  },
};

export const LibraryEmpty: Story = { render: () => <LibrarySurface entries="empty" /> };

export const LibraryLoading: Story = {
  render: () => <LibrarySurface entries="loading" />,
};

export const LibraryError: Story = { render: () => <LibrarySurface entries="error" /> };

export const Month: Story = {
  render: () => (
    <BudgetSurface seed={PLAN_UI}>
      {() => <PlanView />}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Everyday" }));
    await expect(canvas.queryByLabelText("Assigned to Food")).not.toBeInTheDocument();
  },
};

export const Accounts: Story = {
  render: () => (
    <BudgetSurface seed={ACCOUNTS_UI}>
      {() => <AccountsView />}
    </BudgetSurface>
  ),
};

export const TransactionEntry: Story = {
  render: () => (
    <BudgetSurface seed={TRANSACTION_UI}>
      {() => <TransactionDialog />}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(document.body).getByRole("dialog", { name: "New transaction" })).toBeInTheDocument();
  },
};

export const Import: Story = {
  render: () => (
    <BudgetSurface seed={IMPORT_UI}>
      {() => <ImportWizard />}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(document.body).getByRole("dialog", { name: "Import transactions" })).toBeInTheDocument();
  },
};

export const Export: Story = {
  render: () => (
    <BudgetSurface seed={PLAN_UI}>
      {() => (
        <div className="h-dvh w-72">
          <Sidebar
            onCloseBudget={() => undefined}
            onExportBudget={() => undefined}
            onExportRecords={() => undefined}
          />
        </div>
      )}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Export" }));
    await expect(within(document.body).getByText("Records (JSON)")).toBeInTheDocument();
  },
};

export const Reports: Story = {
  render: () => (
    <BudgetSurface seed={REPORTS_UI}>
      {() => <ReportsView />}
    </BudgetSurface>
  ),
};

export const Rules: Story = {
  render: () => (
    <BudgetSurface seed={RULES_UI}>
      {() => <RulesView />}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add rule" }));
    await expect(within(document.body).getByRole("dialog", { name: "Add rule" })).toBeInTheDocument();
  },
};

export const Schedules: Story = {
  render: () => (
    <BudgetSurface seed={SCHEDULES_UI}>
      {() => <SchedulesView />}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add schedule" }));
    await expect(within(document.body).getByRole("dialog", { name: "Add schedule" })).toBeInTheDocument();
  },
};

export const Payees: Story = {
  render: () => (
    <BudgetSurface seed={PAYEES_UI}>
      {() => <PayeesView />}
    </BudgetSurface>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add payee" }));
    await expect(within(document.body).getByRole("dialog", { name: "Add payee" })).toBeInTheDocument();
  },
};
