import type { PlannerBridge } from "../../core/index.js";
import { WorkspaceDocument } from "../../core/index.js";

import { DocumentReplica } from "../store/snapshotStore";
import { type UiValues, useUiStore } from "../store/uiStore";

export const NOW = new Date(2026, 11, 5, 9, 0, 0, 0);
export const DAY = "2026-12-05";
export const TOMORROW = "2026-12-06";

export type PlannerFixture = {
  readonly doc: WorkspaceDocument;
  readonly replica: DocumentReplica;
  readonly taskId: string;
  readonly inboxId: string;
};

/** A deterministic week for the workbench, written by Planner's real document layer. */
export function createFixture(options: { readonly empty?: boolean } = {}): PlannerFixture {
  const doc = WorkspaceDocument.create({ now: NOW });
  if (options.empty === true) {
    return { doc, replica: new DocumentReplica(doc), taskId: "", inboxId: "" };
  }

  doc.updateDay(DAY, {
    intention: "Finish the accessibility evidence",
  });
  doc.updateSettings({ dailyCapacityMinutes: 300, defaultEstimateMinutes: 30 });

  const planner = doc.createProject({ name: "Planner", color: "var(--accent)" }, NOW);
  const studio = doc.createProject({ name: "Studio", color: "var(--success)" }, NOW);
  const deep = doc.createTag({ name: "deep-work" }, NOW);
  const review = doc.createTag({ name: "review" }, NOW);

  const task = doc.createTask(
    {
      title: "Shape the planner surface",
      estimateMinutes: 90,
      scheduledFor: DAY,
      projectId: planner.id,
      tagIds: [deep.id],
      priority: 1,
      checklist: [
        { id: "check-1", title: "Day view", done: true },
        { id: "check-2", title: "Week view", done: false },
      ],
    },
    NOW,
  );
  doc.createTask(
    {
      title: "Review the checkbox primitive",
      estimateMinutes: 45,
      scheduledFor: DAY,
      projectId: planner.id,
      tagIds: [review.id],
    },
    NOW,
  );
  doc.createTask(
    {
      title: "Plan the week",
      estimateMinutes: 30,
      scheduledFor: TOMORROW,
      projectId: studio.id,
    },
    NOW,
  );
  const inbox = doc.createTask(
    { title: "Capture the next idea", projectId: studio.id, tagIds: [deep.id] },
    NOW,
  );
  const done = doc.createTask(
    { title: "Ship the previous slice", estimateMinutes: 60, scheduledFor: DAY },
    NOW,
  );
  doc.completeTask(done.id, null, NOW);
  doc.createTask(
    {
      title: "Write the handbook page",
      estimateMinutes: 40,
      scheduledFor: DAY,
      remindAt: "2026-12-05T15:00:00.000Z",
    },
    NOW,
  );

  doc.markDayPlanned(DAY, NOW);
  const session = doc.startFocusSession({ taskId: task.id, plannedMinutes: 25 }, NOW);
  doc.endFocusSession(session.id, new Date(2026, 11, 5, 9, 25, 0, 0));

  return { doc, replica: new DocumentReplica(doc), taskId: task.id, inboxId: inbox.id };
}

/** The bridge a screen reads; a story has no superapp process, so a commit is a no-op. */
export function stubBridge(overrides: Partial<PlannerBridge> = {}): void {
  const bridge = {
    commit: () => Promise.resolve(undefined),
    info: () => Promise.resolve({ path: "Planner.planner", schemaVersion: 3 }),
    loadSnapshot: () => Promise.resolve(null),
    onCommand: () => () => undefined,
    onReminder: () => () => undefined,
    onWorkspaceReplaced: () => () => undefined,
    platform: () => Promise.resolve("linux"),
    ...overrides,
  } as unknown as PlannerBridge;
  Object.assign(globalThis, { suitePlanner: bridge });
}

export const defaultUi: UiValues = {
  view: "today",
  selectedDate: DAY,
  selectedTaskId: null,
  captureSignal: 0,
  notice: null,
};

export function seedUi(patch: Partial<UiValues> = {}): void {
  useUiStore.setState({ ...defaultUi, ...patch });
}
