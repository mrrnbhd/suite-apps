/// <reference path="../../../../../miniapps/budget/pack/src/renderer/platform/window.d.ts" />
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { BudgetDocument } from "../../../../../miniapps/budget/pack/src/core/index.js";
import { createMemoryPackHost, memoryDocuments } from "@suite/miniapp-runtime/testing";
import { useEffect, useMemo } from "react";
import { PlanView } from "../../../../../miniapps/budget/pack/src/renderer/plan/PlanView";
import { DocumentReplica, WorkspaceContext } from "../../../../../miniapps/budget/pack/src/renderer/store/snapshotStore";
import { useUiStore } from "../../../../../miniapps/budget/pack/src/renderer/store/uiStore";
import "../../../../../miniapps/budget/pack/src/renderer/theme/styles.css";
import type { HostFrameParameters } from "../../hostFrame.js";
import { PackDocument } from "./packDocument.js";

/**
 * A real Budget month, opened through the in-memory pack bridge.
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

// The plan view saves assignments through the host bridge. A story has no host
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

const host = createMemoryPackHost({
  packId: "budget",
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
    <WorkspaceContext.Provider value={replica}>
      <div className="mx-auto h-[680px] w-full max-w-[960px] overflow-y-auto rounded-lg border border-[var(--hairline)] bg-[var(--canvas)]">
        <PlanView />
      </div>
    </WorkspaceContext.Provider>
  );
}

const hostFrame: HostFrameParameters = { app: "budget", document: "Household budget" };

const meta = {
  title: "Packs/Budget/Plan",
  component: BudgetParity,
  tags: ["pack:budget", "layer:surface", "status:experimental"],
  parameters: {
    layout: "fullscreen",
    hostFrame,
    mockingDate: new Date(2026, 10, 26),
  },
} satisfies Meta<typeof BudgetParity>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(
    await canvas.findByRole("heading", { name: "November 2026" }),
  ).toBeInTheDocument();
  await expect(canvas.getByText("Ready to Assign")).toBeInTheDocument();
  await expect(canvas.getByLabelText("Assigned to Groceries")).toBeInTheDocument();
};

function BudgetParity() {
  return (
    <PackDocument host={host} documentId={DOCUMENT_ID} decode={decodeBudget}>
      {(document) => <BudgetPlan document={document} />}
    </PackDocument>
  );
}

export const DeskPhone: Story = {
  globals: { host: "desk", viewport: { value: "phone" } },
  play,
};
export const DeskTablet: Story = {
  globals: { host: "desk", viewport: { value: "tablet" } },
  play,
};
export const DeskDesktop: Story = {
  globals: { host: "desk", viewport: { value: "desktop" } },
  play,
};
export const GoPhone: Story = {
  globals: { host: "go", viewport: { value: "phone" } },
  play,
};
export const GoTablet: Story = {
  globals: { host: "go", viewport: { value: "tablet" } },
  play,
};
export const GoDesktop: Story = {
  globals: { host: "go", viewport: { value: "desktop" } },
  play,
};
