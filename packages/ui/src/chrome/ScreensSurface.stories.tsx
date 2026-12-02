import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { PackHomeGrid } from "./PackHomeGrid.js";
import { ScreensSurface, type ScreensSurfaceView } from "./ScreensSurface.js";
import {
  homeGridAppearance,
  screensActions,
  screensView,
} from "../../.storybook/workbench/chromeFixtures.js";

const renderHostWidget = (widget: { readonly registryId: string }) =>
  widget.registryId === "desk.apps" ? <PackHomeGrid {...homeGridAppearance} /> : null;

const narrowView: ScreensSurfaceView = {
  ...screensView,
  screens: screensView.screens.map((screen) => ({ ...screen, narrow: true })),
};

const meta = {
  title: "Workbench/ScreensSurface",
  component: ScreensSurface,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: { view: screensView, actions: screensActions, hostLabel: "Suite Desk", renderHostWidget },
} satisfies Meta<typeof ScreensSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Home at the desktop width, with the four-cell grid and every widget source. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await expect(canvas.getByLabelText("Add widget")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Move Apps" })).toBeInTheDocument();
  },
};

/** The same Screen on a tablet, with the manager open instead of the editor. */
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Screens" }));
    await expect(canvas.getByRole("button", { name: "Create Screen" })).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-screen-id="week-49"]')).not.toBeNull();
  },
};

/** A phone: the grid flows instead of placing tiles, and the same actions remain. */
export const Phone: Story = {
  args: { view: narrowView },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = canvasElement.querySelector("#widgets");
    await expect(grid).toHaveAttribute("data-narrow", "true");
    await expect(canvas.getByText("Today")).toBeInTheDocument();
  },
};

/** A non-Home Screen with no widgets: the edit affordance is the only way in. */
export const EmptyScreen: Story = {
  args: {
    view: {
      ...screensView,
      tabs: [{ kind: "screen", id: "tab-week", screenId: "week-49", title: "Week 49" }],
      activeTabId: "tab-week",
      screens: screensView.screens.map((screen) => ({
        ...screen,
        id: "week-49",
        name: "Week 49",
        widgets: [],
      })),
    },
  },
  globals: { viewport: { value: "desktop" } },
};
