import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { NoticeBar } from "./NoticeBar.js";

const meta = {
  title: "Workbench/NoticeBar",
  component: NoticeBar,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: { id: "notice", message: "The pack was refused." },
} satisfies Meta<typeof NoticeBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A host sentence is announced, not merely painted. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("The pack was refused.");
  },
};

/** The same bar at a tablet width. */
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
};

/** The quiet state keeps the role and the space, so a later sentence does not shift the page. */
export const Phone: Story = {
  args: { message: null },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("#notice")).toHaveAttribute("hidden");
  },
};
