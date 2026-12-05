/// <reference path="../../../../../miniapps/planner/pack/src/renderer/platform/window.d.ts" />
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { WorkspaceDocument } from "../../../../../miniapps/planner/pack/src/core/index.js";
import { createMemoryPackHost, memoryDocuments } from "@suite/miniapp-runtime/testing";
import { useEffect, useMemo } from "react";
import { DayView } from "../../../../../miniapps/planner/pack/src/renderer/day/DayView";
import { DocumentReplica, WorkspaceContext } from "../../../../../miniapps/planner/pack/src/renderer/store/snapshotStore";
import { useUiStore } from "../../../../../miniapps/planner/pack/src/renderer/store/uiStore";
import "../../../../../miniapps/planner/pack/src/renderer/theme/styles.css";
import type { HostFrameParameters } from "../../hostFrame.js";
import { PackDocument } from "./packDocument.js";

/**
 * A real Planner day, opened through the in-memory pack bridge.
 *
 * Three tasks are written by Planner's own document layer and stored as a
 * snapshot; the story reads them back through the mock's documents service and
 * renders the pack's own `DayView` over a replica of that document. The header,
 * capacity meter and task rows are the same screen a person uses, so the axe run
 * covers the surface rather than a hand-built shape of props. This is a render
 * and axe surface: it does not exercise a row menu or a checkbox.
 */
const DOCUMENT_ID = "week-48";
const DAY = "2026-11-26";
const NOW = new Date("2026-11-26T08:00:00.000Z");

// The row menu and checkbox save through the host bridge. A story has no host
// process, so the fixture accepts a commit and changes the local replica only.
Object.assign(window, {
  suitePlanner: { commit: async () => undefined },
});

function fixtureBytes(): Uint8Array {
  const document = WorkspaceDocument.create({ now: NOW });
  document.updateDay(DAY, { intention: "Finish the accessibility evidence" });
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

/** Read the stored snapshot with Planner's own document layer. */
function decodePlanner(bytes: Uint8Array): WorkspaceDocument {
  return WorkspaceDocument.fromSnapshot(bytes);
}

const host = createMemoryPackHost({
  packId: "planner",
  documents: memoryDocuments({ [DOCUMENT_ID]: fixtureBytes() }),
});

function PlannerDay({ document }: { document: WorkspaceDocument }) {
  const replica = useMemo(() => new DocumentReplica(document), [document]);

  useEffect(() => {
    useUiStore.setState({
      view: "today",
      selectedDate: DAY,
      selectedTaskId: null,
      notice: null,
    });
    return () => replica.dispose();
  }, [replica]);

  return (
    <WorkspaceContext.Provider value={replica}>
      <div className="mx-auto h-[680px] w-full max-w-[620px] overflow-hidden rounded-lg border border-[var(--hairline)] bg-[var(--canvas)]">
        <DayView />
      </div>
    </WorkspaceContext.Provider>
  );
}

function PlannerParity() {
  return (
    <PackDocument host={host} documentId={DOCUMENT_ID} decode={decodePlanner}>
      {(document) => <PlannerDay document={document} />}
    </PackDocument>
  );
}

const hostFrame: HostFrameParameters = { app: "planner", document: "Week 48" };

const meta = {
  title: "Packs/Planner/Day",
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
    canvas.getByRole("meter", { name: "Planned time against daily capacity" }),
  ).toHaveAttribute("aria-valuenow", "195");
  await expect(
    canvas.getByRole("checkbox", { name: "Complete Shape the host frames" }),
  ).toBeInTheDocument();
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
