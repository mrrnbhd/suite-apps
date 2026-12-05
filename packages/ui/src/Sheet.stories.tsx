import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";
import { Button } from "./Button.js";
import { Sheet } from "./Sheet.js";

function SheetPanel() {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <Button variant="primary" onClick={() => setOpen(true)}>
        Open sheet
      </Button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        label="Filters"
        header={
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[length:var(--text-title,15px)] font-semibold">Filters</h2>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm">
              Clear
            </Button>
            <Button variant="primary" size="sm">
              Apply
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-1 px-5 pb-4">
          <Button variant="ghost" size="sm" className="justify-start">
            All accounts
          </Button>
          <Button variant="ghost" size="sm" className="justify-start">
            This month
          </Button>
          <Button variant="ghost" size="sm" className="justify-start">
            Last month
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

const meta = {
  title: "Components/Sheet",
  component: Sheet,
  tags: ["miniapp:suite", "layer:primitive", "status:experimental"],
  args: {
    open: true,
    onClose: () => {},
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
    children: (
      <div className="flex flex-col gap-1 px-5 pb-4">
        <Button variant="ghost" size="sm" className="justify-start">
          All accounts
        </Button>
        <Button variant="ghost" size="sm" className="justify-start">
          This month
        </Button>
      </div>
    ),
  },
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Bottom: Story = {};

export const Bare: Story = {
  args: { header: undefined, footer: undefined },
};

export const Closed: Story = {
  args: { open: false },
};

/** The sheet shares the drawer's focus contract: focus in, Escape closes, focus returns. */
export const OpenAndEscape: Story = {
  render: () => <SheetPanel />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open sheet" }));

    const dialog = await screen.findByRole("dialog", { name: "Filters" });
    await expect(within(dialog).getByRole("button", { name: "Apply" })).toBeInTheDocument();
    await expect(within(dialog).getByRole("button", { name: "All accounts" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};
