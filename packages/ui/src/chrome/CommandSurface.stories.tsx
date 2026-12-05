import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { commandListing } from "../../.storybook/workbench/chromeFixtures.js";
import { CommandSurface, type CommandSurfaceSource } from "./CommandSurface.js";

/**
 * The superapp's answer, written as the shape a real superapp supplies.
 *
 * Ranking, consent and every provider call stay behind this object; the surface only draws
 * what it is handed and asks for the next view.
 */
const source: CommandSurfaceSource = {
  list: () => Promise.resolve(commandListing),
  search: () =>
    Promise.resolve({
      ok: true,
      message: null,
      hits: [
        {
          miniappId: "planner",
          miniappName: "Planner",
          id: "task-1",
          title: "Write the port",
          subtitle: "Today",
          open: "suite://planner/task-1",
        },
        {
          miniappId: "canvas",
          miniappName: "Canvas",
          id: "board-1",
          title: "Q3 board",
          subtitle: "Boards",
          open: "suite://canvas/board-1",
        },
      ],
    }),
  items: () =>
    Promise.resolve({
      ok: true,
      scopes: [],
      items: [
        { id: "task-1", title: "Write the port", detail: "Today", done: false },
        { id: "task-2", title: "Ship it", done: true },
      ],
      ageMs: null,
      stale: false,
      placeholder: false,
      message: null,
    }),
  invoke: () =>
    Promise.resolve({ outcome: { ok: true, message: "Opened Quick task." }, clearQuery: false }),
  capture: () => Promise.resolve({ ok: true, message: "Captured the task." }),
  openItem: () => Promise.resolve({ ok: true, message: "Opened the task." }),
  openHit: () => Promise.resolve(),
  clearRecents: () => Promise.resolve({ ...commandListing, recent: [] }),
};

const meta = {
  title: "Chrome/CommandSurface",
  component: CommandSurface,
  tags: ["miniapp:suite", "layer:superapp", "status:experimental"],
  args: { open: true, activeMiniappId: null, source, onClose: () => {} },
} satisfies Meta<typeof CommandSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Command mode at the desktop width: the superapp's commands and the miniapp's own. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("option", { name: /Quick task/u })).toBeInTheDocument();
    await expect(canvas.getByRole("option", { name: /Open Settings/u })).toBeInTheDocument();
  },
};

/** Capture mode on a tablet: pick the app, load its scope and show the rows. */
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Capture" }));
    await userEvent.selectOptions(canvas.getByLabelText("App"), "planner");
    await expect(await canvas.findByText("Planner · today")).toBeInTheDocument();
    await expect(await canvas.findByText("Write the port")).toBeInTheDocument();
  },
};

/** Search mode on a phone: the open miniapps' providers, with the link each hit carries. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    await expect(await canvas.findByText("Write the port")).toBeInTheDocument();
    await expect(canvas.getByText("Q3 board")).toBeInTheDocument();
  },
};
