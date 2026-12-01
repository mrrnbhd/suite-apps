import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { CommandSurface, type CommandSurfaceSource } from "./CommandSurface.js";
import { commandListing } from "../../.storybook/workbench/chromeFixtures.js";

/**
 * The host's answer, written as the shape a real host supplies.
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
          packId: "planner",
          packName: "Planner",
          id: "task-1",
          title: "Write the port",
          subtitle: "Today",
          open: "suite://planner/task-1",
        },
        {
          packId: "canvas",
          packName: "Canvas",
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
  title: "Workbench/CommandSurface",
  component: CommandSurface,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: { open: true, activePackId: null, source, onClose: () => {} },
} satisfies Meta<typeof CommandSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Command mode at the desktop width: the host's commands and the pack's own. */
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

/** Search mode on a phone: the open packs' providers, with the link each hit carries. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    await expect(await canvas.findByText("Write the port")).toBeInTheDocument();
    await expect(canvas.getByText("Q3 board")).toBeInTheDocument();
  },
};
