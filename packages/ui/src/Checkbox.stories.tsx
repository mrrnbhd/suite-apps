import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Checkbox } from "./Checkbox.js";

/**
 * A checkbox someone can press, with its state held here so a press is visible.
 *
 * The axe pass and the keyboard play test run against this story: Space toggles a
 * focused box, and the role/state pair a screen reader hears changes with it.
 */
function StatefulCheckbox({
  initial = false,
  disabled = false,
  label = "Write the plan",
}: {
  readonly initial?: boolean;
  readonly disabled?: boolean;
  readonly label?: string;
}) {
  const [checked, setChecked] = useState(initial);
  return (
    <div className="flex items-center gap-3">
      <Checkbox checked={checked} onCheckedChange={setChecked} label={label} disabled={disabled} />
      <span className="text-[length:var(--text-body,13px)] text-[var(--ink)]">{label}</span>
    </div>
  );
}

const meta = {
  title: "Components/Checkbox",
  component: Checkbox,
  args: { checked: false, label: "Write the plan" },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unchecked: Story = {
  render: () => <StatefulCheckbox />,
};

export const Checked: Story = {
  render: () => <StatefulCheckbox initial />,
};

export const Disabled: Story = {
  render: () => <StatefulCheckbox disabled />,
};

export const Toggle: Story = {
  render: () => <StatefulCheckbox />,
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("checkbox", { name: "Write the plan" });
    expect(box).toHaveAttribute("aria-checked", "false");
    box.focus();
    return userEvent.keyboard(" ").then(() => {
      expect(box).toHaveAttribute("aria-checked", "true");
    });
  },
};
