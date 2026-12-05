import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";
import { Button } from "./Button.js";
import { Drawer } from "./Drawer.js";

const DESTINATIONS = (
  <div className="flex flex-col gap-1">
    <Button variant="ghost" size="sm" className="w-full justify-start">
      Accounts
    </Button>
    <Button variant="ghost" size="sm" className="w-full justify-start">
      Categories
    </Button>
    <Button variant="ghost" size="sm" className="w-full justify-start">
      Reports
    </Button>
  </div>
);

function DrawerPanel({ side }: { readonly side?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [lastAction, setLastAction] = useState("Nothing chosen yet");

  return (
    <div className="flex flex-col gap-3">
      <Button variant="primary" onClick={() => setOpen(true)}>
        Open drawer
      </Button>
      <p className="text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">{lastAction}</p>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        label="Navigation"
        {...(side === undefined ? {} : { side })}
        header={
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[length:var(--text-title,15px)] font-semibold">Navigation</h2>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        }
      >
        <div
          className="p-2"
          onClick={(event) => {
            const target = event.target;
            if (target instanceof HTMLButtonElement) setLastAction(target.textContent ?? "");
          }}
        >
          {DESTINATIONS}
        </div>
      </Drawer>
    </div>
  );
}

const meta = {
  title: "Components/Drawer",
  component: Drawer,
  tags: ["miniapp:suite", "layer:primitive", "status:experimental"],
  args: {
    open: true,
    onClose: () => {},
    label: "Navigation",
    header: (
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[length:var(--text-title,15px)] font-semibold">Navigation</h2>
        <Button variant="ghost" size="sm">
          Close
        </Button>
      </div>
    ),
    children: <div className="p-2">{DESTINATIONS}</div>,
  },
} satisfies Meta<typeof Drawer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Left: Story = {};

export const Right: Story = {
  args: { side: "right", label: "Inspector" },
};

export const WithFooter: Story = {
  args: {
    label: "Filters",
    header: <h2 className="text-[length:var(--text-title,15px)] font-semibold">Filters</h2>,
    footer: (
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm">
          Clear
        </Button>
        <Button variant="primary" size="sm">
          Apply
        </Button>
      </div>
    ),
  },
};

export const Closed: Story = {
  args: { open: false },
};

/** The drawer is a dialog: it opens from the trigger, traps focus and closes on Escape. */
export const OpenAndEscape: Story = {
  render: () => <DrawerPanel />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open drawer" }));

    const dialog = await screen.findByRole("dialog", { name: "Navigation" });
    await expect(within(dialog).getByRole("button", { name: "Accounts" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

/** A destination is a real control inside the trap, not a link hidden behind an overlay. */
export const ChooseDestination: Story = {
  render: () => <DrawerPanel />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open drawer" }));
    const dialog = await screen.findByRole("dialog", { name: "Navigation" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Reports" }));
    await expect(canvas.getByText("Reports")).toBeInTheDocument();
  },
};

/** The right edge is an inspector, and it shares the same focus contract. */
export const RightEdge: Story = {
  render: () => <DrawerPanel side="right" />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Open drawer" }));
    await expect(screen.findByRole("dialog", { name: "Navigation" })).resolves.toBeInTheDocument();
  },
};
