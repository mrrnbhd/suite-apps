import type { Meta, StoryObj } from "@storybook/react-vite";
import { deriveFriendCode, formatFriendLink } from "@suite/sync";
import { useLayoutEffect, useMemo, type ReactNode } from "react";
import { expect, userEvent, within } from "storybook/test";

import { DayView } from "../day/DayView";
import { FocusView } from "../focus/FocusView";
import { InboxView } from "../inbox/InboxView";
import { ProjectsView } from "../projects/ProjectsView";
import { RitualsView } from "../rituals/RitualsView";
import { SyncControl } from "../sync/SyncControl";
import { TaskDetail } from "../task/TaskDetail";
import { TagsView } from "../tags/TagsView";
import { UpcomingView } from "../upcoming/UpcomingView";
import { WeekView } from "../week/WeekView";
import { WorkspaceContext } from "../store/snapshotStore";
import { UiAtomsProvider } from "../store/uiStore";
import { createFixture, seedUi, stubBridge, type PlannerFixture } from "./fixtures";
import "../theme/styles.css";

/**
 * Planner's screens on the workbench, over the real document layer.
 *
 * Each story writes a week with Planner's own `WorkspaceDocument`, renders the same
 * component the pack ships, and seeds the atom graph. The axe pass and the play
 * tests run against the surface a person uses, not a hand-built prop shape.
 */
function Surface({
  selectTask = false,
  empty = false,
  children,
}: {
  readonly selectTask?: boolean;
  readonly empty?: boolean;
  readonly children: (fixture: PlannerFixture) => ReactNode;
}) {
  const fixture = useMemo(() => {
    stubBridge();
    return createFixture({ empty });
  }, [empty]);
  useLayoutEffect(() => {
    seedUi(selectTask ? { selectedTaskId: fixture.taskId } : {});
  }, [fixture, selectTask]);
  return (
    <UiAtomsProvider>
      <WorkspaceContext.Provider value={fixture.replica}>
        <div className="h-dvh overflow-auto bg-canvas text-ink">{children(fixture)}</div>
      </WorkspaceContext.Provider>
    </UiAtomsProvider>
  );
}

const meta = {
  title: "Miniapps/Planner/Screens",
  component: DayView,
  tags: ["miniapp:planner", "layer:surface", "status:ready"],
  parameters: { layout: "fullscreen", ownFrame: true, mockingDate: new Date(2026, 11, 5, 9) },
} satisfies Meta<typeof DayView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Today: the day plan, the capacity meter and the rows a person acts on. */
export const Day: Story = {
  render: () => (
    <Surface>{() => <DayView />}</Surface>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: "Day plan" })).toBeInTheDocument();
    // Completing a row moves it into the completed list, so the assertion is the
    // section that now holds it rather than the element that was clicked.
    return userEvent
      .click(canvas.getByRole("checkbox", { name: "Complete Review the checkbox primitive" }))
      .then(() => canvas.findByText("Completed · 2"))
      .then((section) => {
        expect(section).toBeInTheDocument();
      });
  },
};

/** A day with nothing planned: the empty state is a real screen, not a missing one. */
export const DayEmpty: Story = {
  render: () => <Surface empty>{() => <DayView />}</Surface>,
};

/** The week: seven day plans, carry-over and the per-day capacity bars. */
export const Week: Story = {
  render: () => <Surface>{() => <WeekView />}</Surface>,
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: "Week plan" })).toBeInTheDocument();
    expect(canvas.getByText("Plan the week")).toBeInTheDocument();
  },
};

/** The inbox: captured work before it is given a day. */
export const Inbox: Story = {
  render: () => <Surface>{() => <InboxView />}</Surface>,
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: "Inbox" })).toBeInTheDocument();
    expect(canvas.getByText("Capture the next idea")).toBeInTheDocument();
  },
};

export const InboxEmpty: Story = {
  render: () => <Surface empty>{() => <InboxView />}</Surface>,
};

/** Upcoming: the schedule after today, grouped by day. */
export const Upcoming: Story = {
  render: () => <Surface>{() => <UpcomingView />}</Surface>,
};

/** Task detail: the dialog that opens from a day row or the inbox. */
export const TaskDetailScreen: Story = {
  render: () => (
    <Surface selectTask>
      {() => <TaskDetail />}
    </Surface>
  ),
  play: () => {
    expect(within(document.body).getByRole("dialog")).toBeInTheDocument();
  },
};

/** Projects: active and archived outcomes, with an inline add. */
export const Projects: Story = {
  render: () => <Surface>{() => <ProjectsView />}</Surface>,
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent
      .type(canvas.getByLabelText("New project name"), "Garden")
      .then(() => userEvent.click(canvas.getByRole("button", { name: "Add project" })))
      .then(() => canvas.findByText("Garden"))
      .then((added) => {
        expect(added).toBeInTheDocument();
      });
  },
};

/** Tags: the labels that cut across projects. */
export const Tags: Story = {
  render: () => <Surface>{() => <TagsView />}</Surface>,
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return userEvent
      .type(canvas.getByLabelText("New tag name"), "errand")
      .then(() => userEvent.click(canvas.getByRole("button", { name: "Add tag" })))
      .then(() => canvas.findByText("#errand"))
      .then((added) => {
        expect(added).toBeInTheDocument();
      });
  },
};

/** Rituals: intention, plan and shutdown for one day. */
export const Rituals: Story = {
  render: () => <Surface>{() => <RitualsView />}</Surface>,
};

/** Focus: one running session and the finished ones, with a start form. */
export const Focus: Story = {
  render: () => <Surface>{() => <FocusView />}</Surface>,
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("region", { name: "Focus" })).toBeInTheDocument();
    expect(canvas.getByRole("region", { name: "Today's focus sessions" })).toBeInTheDocument();
  },
};

const key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const code = deriveFriendCode(key);

/** Offline: the sync pill and the dialog, on a host that only has the file. */
export const Offline: Story = {
  render: () => {
    stubBridge({
      syncStatus: () =>
        Promise.resolve({
          workspaceId: null,
          deviceId: "",
          status: { state: "off" },
          members: [],
          friendCode: code,
          friendLink: formatFriendLink({ code, publicKey: key }),
          contacts: [],
        }),
      onSyncChanged: () => () => undefined,
    });
    return (
      <UiAtomsProvider>
        <div className="flex h-24 items-center gap-2 bg-canvas px-4 text-ink">
          <SyncControl />
        </div>
      </UiAtomsProvider>
    );
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    return canvas.findByTestId("sync-status").then((pill) => {
      expect(pill).toHaveTextContent("Local only");
    });
  },
};
