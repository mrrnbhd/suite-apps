import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { capacityFor, type Capacity, WorkspaceDocument } from "@suite/planner-core";
import { createMemoryPackHost, memoryDocuments } from "@suite/pack-runtime/testing";
import { CapacityMeter } from "../../../../../packs/planner/pack/src/renderer/day/CapacityMeter";
import "../../../../../packs/planner/pack/src/renderer/theme/styles.css";
import type { HostFrameParameters } from "../../hostFrame.js";
import { PackDocument } from "./packDocument.js";

/**
 * A real Planner day, opened through the in-memory pack bridge.
 *
 * Three tasks are written by Planner's own document layer and stored as a
 * snapshot; the story reads them back through the mock's documents service and
 * computes the meter with `capacityFor`, the function the day view uses. The
 * fixture's task titles and the planned time are therefore document facts, not
 * story constants.
 */
const DOCUMENT_ID = "week-48";
const DAY = "2026-11-26";
const AVAILABLE_MINUTES = 300;
const DEFAULT_ESTIMATE_MINUTES = 30;

function fixtureBytes(): Uint8Array {
  const document = WorkspaceDocument.create({ now: new Date("2026-11-26T08:00:00.000Z") });
  const tasks = [
    { title: "Shape the host frames", estimateMinutes: 90 },
    { title: "Review the pack bridge", estimateMinutes: 45 },
    { title: "Write the parity story", estimateMinutes: 60 },
  ];
  for (const task of tasks) {
    document.createTask(
      { title: task.title, estimateMinutes: task.estimateMinutes, scheduledFor: DAY },
      new Date("2026-11-26T08:05:00.000Z"),
    );
  }
  return document.snapshot();
}

interface PlannerFixture {
  readonly capacity: Capacity;
  readonly titles: readonly string[];
}

/** Read the stored snapshot with Planner's own document layer, then meter its day. */
function decodePlanner(bytes: Uint8Array): PlannerFixture {
  const document = WorkspaceDocument.fromSnapshot(bytes);
  const tasks = document.listTasks().filter((task) => task.scheduledFor === DAY);
  return {
    capacity: capacityFor(tasks, AVAILABLE_MINUTES, DEFAULT_ESTIMATE_MINUTES),
    titles: tasks.map((task) => task.title),
  };
}

const host = createMemoryPackHost({
  packId: "planner",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

function PlannerParity() {
  return (
    <PackDocument host={host} documentId={DOCUMENT_ID} decode={decodePlanner}>
      {(fixture) => (
        <section aria-label="Planner day" className="mx-auto w-full max-w-[560px]">
          <h2 className="text-[length:var(--text-title,15px)] font-semibold text-[var(--ink)]">
            26 November
          </h2>
          <ul className="mt-2 space-y-1 text-[length:var(--text-body,13px)] text-[var(--ink-muted)]">
            {fixture.titles.map((title) => (
              <li key={title}>{title}</li>
            ))}
          </ul>
          <div className="mt-4">
            <CapacityMeter
              capacity={fixture.capacity}
              label="Planned time for 26 November"
            />
          </div>
        </section>
      )}
    </PackDocument>
  );
}

const hostFrame: HostFrameParameters = { app: "planner", document: "Week 48" };

const meta = {
  title: "Packs/Planner/Host parity",
  component: PlannerParity,
  tags: ["pack:planner", "layer:surface", "status:experimental"],
  parameters: {
    layout: "fullscreen",
    hostFrame,
    mockingDate: new Date(2026, 10, 26),
  },
} satisfies Meta<typeof PlannerParity>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(await canvas.findByText("Shape the host frames")).toBeInTheDocument();
  await expect(
    canvas.getByRole("meter", { name: "Planned time for 26 November" }),
  ).toHaveAttribute("aria-valuenow", "195");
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
