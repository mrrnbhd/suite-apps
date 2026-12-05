/// <reference path="../../../../../miniapps/budget/pack/src/renderer/platform/window.d.ts" />
import type { Meta, StoryObj } from "@storybook/react-vite";
import { createMemorySuperappServices, memoryDocuments } from "@suite/miniapp-runtime/testing";
import { useEffect, useMemo } from "react";
import { expect, within } from "storybook/test";
import { BudgetDocument } from "../../../../../miniapps/budget/pack/src/core/index.js";
import { PlanView } from "../../../../../miniapps/budget/pack/src/renderer/plan/PlanView";
import {
  DocumentReplica,
  WorkspaceContext,
} from "../../../../../miniapps/budget/pack/src/renderer/store/snapshotStore";
import {
  UiAtomsProvider,
  useUiStore,
} from "../../../../../miniapps/budget/pack/src/renderer/state/atoms";
import "../../../../../miniapps/budget/pack/src/renderer/theme/styles.css";
import type { SuperappFrameParameters } from "../../superappFrame.js";
import { MiniappDocument } from "./miniappDocument.js";

/**
 * A real Budget month, opened through the in-memory miniapp bridge.
 *
 * The document is built by Budget's own document layer with the starter template
 * and a starting balance, stored as a Budget snapshot, then read back through
 * the mock's documents service. The plan view renders that replica: the month
 * header and every envelope row. The numbers come from `monthState`, the same
 * function the plan view uses, so the fixture is a document rather than a shape
 * of props written for the story. This is a render and axe surface: it does not
 * exercise an assignment input or a dialog.
 */
const DOCUMENT_ID = "household";
const MONTH = "2026-11";
const NOW = new Date("2026-11-01T00:00:00.000Z");

// The plan view saves assignments through the superapp bridge. A story has no superapp
// process, so the fixture accepts a commit and keeps the change in the replica.
Object.assign(window, {
  suiteBudget: { commit: async () => undefined },
});

function fixtureBytes(): Uint8Array {
  const document = BudgetDocument.create({
    name: "Household budget",
    currency: "USD",
    now: NOW,
  });
  document.applyStarterTemplate("essentials", NOW);
  document.createAccount(
    {
      name: "Checking",
      type: "checking",
      onBudget: true,
      startingBalanceMinor: 412_000,
      startingDate: "2026-11-01",
    },
    NOW,
  );
  return document.snapshot();
}

/** Read the stored snapshot with Budget's own document layer. */
function decodeBudget(bytes: Uint8Array): BudgetDocument {
  return BudgetDocument.fromSnapshot(bytes);
}

const superapp = createMemorySuperappServices({
  miniappId: "budget",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

function BudgetPlan({ document }: { document: BudgetDocument }) {
  const replica = useMemo(() => new DocumentReplica(document), [document]);

  useEffect(() => {
    useUiStore.setState({
      month: MONTH,
      notice: null,
      targetCategoryId: null,
      moveMoneyOpen: false,
    });
    return () => replica.dispose();
  }, [replica]);

  return (
    <UiAtomsProvider>
      <WorkspaceContext.Provider value={replica}>
        <div className="mx-auto h-[680px] w-full max-w-[960px] overflow-y-auto rounded-lg border border-[var(--hairline)] bg-[var(--canvas)]">
          <PlanView />
        </div>
      </WorkspaceContext.Provider>
    </UiAtomsProvider>
  );
}

const superappFrame: SuperappFrameParameters = { app: "budget", document: "Household budget" };

const meta = {
  title: "Miniapps/Budget/Plan",
  component: BudgetParity,
  tags: ["miniapp:budget", "layer:surface", "status:experimental"],
  parameters: {
    layout: "fullscreen",
    superappFrame,
    mockingDate: new Date(2026, 10, 26),
  },
} satisfies Meta<typeof BudgetParity>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByRole("heading", { name: "November 2026" })).toBeInTheDocument();
  await expect(canvas.getByText("Ready to Assign")).toBeInTheDocument();
  await expect(canvas.getByLabelText("Assigned to Groceries")).toBeInTheDocument();
};

function BudgetParity() {
  return (
    <MiniappDocument superapp={superapp} documentId={DOCUMENT_ID} decode={decodeBudget}>
      {(document) => <BudgetPlan document={document} />}
    </MiniappDocument>
  );
}

export const DeskPhone: Story = {
  globals: { superapp: "desk", viewport: { value: "phone" } },
  play,
};
export const DeskTablet: Story = {
  globals: { superapp: "desk", viewport: { value: "tablet" } },
  play,
};
export const DeskDesktop: Story = {
  globals: { superapp: "desk", viewport: { value: "desktop" } },
  play,
};
export const GoPhone: Story = {
  globals: { superapp: "go", viewport: { value: "phone" } },
  play,
};
export const GoTablet: Story = {
  globals: { superapp: "go", viewport: { value: "tablet" } },
  play,
};
export const GoDesktop: Story = {
  globals: { superapp: "go", viewport: { value: "desktop" } },
  play,
};
