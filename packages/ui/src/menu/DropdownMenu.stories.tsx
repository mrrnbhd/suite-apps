import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { useState } from "react";
import { Button } from "../Button.js";
import {
  DropdownMenu,
  DropdownMenuCheckItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "./DropdownMenu.js";

function MenuDemo() {
  const [choice, setChoice] = useState("Nothing chosen");
  const [dense, setDense] = useState(false);

  return (
    <div className="flex flex-col items-start gap-4 p-6">
      <DropdownMenu
        trigger={<Button size="sm">Actions</Button>}
        align="start"
        className="min-w-56"
      >
        <DropdownMenuItem
          label="Rename"
          description="Keep the record, change its name"
          shortcut="R"
          onSelect={() => setChoice("Renamed")}
        />
        <DropdownMenuItem
          label="Dense rows"
          onSelect={() => setChoice("Dense rows")}
          shortcut="D"
        />
        <DropdownMenuSeparator />
        <DropdownMenuCheckItem
          label="Show this month"
          checked={dense}
          onSelect={() => setDense((on) => !on)}
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem label="Disabled" disabled onSelect={() => setChoice("Disabled")} />
        <DropdownMenuItem label="Delete" danger onSelect={() => setChoice("Deleted")} />
      </DropdownMenu>
      <p role="status">{choice}</p>
    </div>
  );
}

const meta = {
  title: "Components/DropdownMenu",
  component: MenuDemo,
  parameters: { layout: "centered" },
} satisfies Meta<typeof MenuDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Actions" });
    trigger.focus();
    return userEvent
      .keyboard("{Enter}")
      .then(() => expect(within(document.body).getByRole("menu")).toBeInTheDocument())
      .then(() => userEvent.keyboard("{ArrowDown}"))
      .then(() => userEvent.keyboard("{Enter}"))
      .then(() => {
        expect(canvas.getByRole("status")).toHaveTextContent("Dense rows");
      });
  },
};
