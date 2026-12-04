import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { PackToast } from "./PackToast.js";
import type { PackInstallNotice } from "./types.js";

const installed: PackInstallNotice = {
  kind: "install",
  id: "canvas",
  name: "Canvas",
  version: "0.2.1",
  opened: true,
  kept: false,
  at: 1,
};

const meta = {
  title: "Chrome/PackToast",
  component: PackToast,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: {
    notices: [installed],
    onDetails: fn(),
    onDismiss: fn(),
    placement: "host",
  },
  parameters: { layout: "centered" },
} satisfies Meta<typeof PackToast>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One install, one sentence, Details and Dismiss. */
export const Installed: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Canvas 0.2.1 installed.",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Details for Canvas" }));
    await expect(args.onDetails).toHaveBeenCalledWith(installed);
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await expect(args.onDismiss).toHaveBeenCalled();
  },
};

/** An update names the new version and nothing technical. */
export const Updated: Story = {
  args: { notices: [{ ...installed, kind: "update", version: "0.3.0" }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Canvas updated to 0.3.0.",
    );
  },
};

/** Two installs in one window are one toast, not two live regions. */
export const Batch: Story = {
  args: {
    notices: [
      installed,
      { ...installed, id: "budget", name: "Budget", version: "1.0.0", at: 2 },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "2 apps installed.",
    );
    await expect(canvas.getAllByRole("status")).toHaveLength(1);
  },
};

/** The same toast at phone width: full width, above the home indicator. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
};

/** Inside Settings the toast sits in the dialog's corner, above the record. */
export const InDialog: Story = {
  args: { placement: "dialog" },
};
