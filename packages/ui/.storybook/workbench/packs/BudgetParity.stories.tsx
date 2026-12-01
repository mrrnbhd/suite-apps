import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { BudgetDocument, type MonthState, monthState } from "@suite/budget-core";
import { createMemoryPackHost, memoryDocuments } from "@suite/pack-runtime/testing";
import { MonthHeader } from "../../../../../packs/budget/pack/src/renderer/plan/MonthHeader";
import "../../../../../packs/budget/pack/src/renderer/theme/styles.css";
import type { HostFrameParameters } from "../../hostFrame.js";
import { PackDocument } from "./packDocument.js";

/**
 * A real Budget month, opened through the in-memory pack bridge.
 *
 * The document is built by Budget's own document layer with the starter template
 * and a starting balance, stored as a Budget snapshot, then read back through
 * the mock's documents service. The header's numbers come from `monthState`, the
 * same function the plan view uses, so the fixture is a document and not a shape
 * of props written for the story.
 */
const DOCUMENT_ID = "household";
const MONTH = "2026-11";
const NOW = new Date("2026-11-01T00:00:00.000Z");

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

interface BudgetFixture {
  readonly name: string;
  readonly state: MonthState;
}

/** Read the stored snapshot with Budget's own document layer, then state its month. */
function decodeBudget(bytes: Uint8Array): BudgetFixture {
  const document = BudgetDocument.fromSnapshot(bytes);
  const snapshot = document.getSnapshot();
  return { name: snapshot.meta.name, state: monthState(snapshot, MONTH) };
}

const host = createMemoryPackHost({
  packId: "budget",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

const noop = () => {};

function BudgetParity() {
  return (
    <PackDocument host={host} documentId={DOCUMENT_ID} decode={decodeBudget}>
      {(fixture) => (
        <section aria-label="Budget month" className="mx-auto w-full max-w-[720px]">
          <p
            data-testid="budget-fixture"
            className="px-4 pt-4 text-[length:var(--text-label,12px)] text-[var(--ink-muted)] md:px-6"
          >
            {fixture.name} · {fixture.state.groups.length} groups
          </p>
          <MonthHeader
            state={fixture.state}
            currency="USD"
            scale={2}
            onPrevious={noop}
            onNext={noop}
            onToday={noop}
            onAutoAssign={noop}
            onMoveMoney={noop}
            onAddGroup={noop}
          />
        </section>
      )}
    </PackDocument>
  );
}

const hostFrame: HostFrameParameters = { app: "budget", document: "Household budget" };

const meta = {
  title: "Packs/Budget/Host parity",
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
  await expect(canvas.getByTestId("budget-fixture")).toHaveTextContent(
    /Household budget · \d+ groups/u,
  );
};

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
