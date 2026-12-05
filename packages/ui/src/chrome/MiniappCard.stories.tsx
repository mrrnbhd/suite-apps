import type { Meta, StoryObj } from "@storybook/react-vite";
import { MiniappCard } from "./MiniappCard.js";

const icon =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect x='3' y='3' width='8' height='8' rx='1.5' fill='%237c9eff'/%3E%3Crect x='13' y='13' width='8' height='8' rx='1.5' fill='%237c9eff'/%3E%3C/svg%3E";

const meta = {
  title: "Chrome/MiniappCard",
  component: MiniappCard,
  tags: ["miniapp:suite", "layer:superapp", "status:experimental"],
  args: {
    name: "Canvas",
    description: "Boards, cards and the book reader",
    status: "installed",
    onSelect: () => {},
  },
  parameters: { layout: "centered" },
} satisfies Meta<typeof MiniappCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Installed: Story = { args: { icon, version: "0.4.3" } };

export const UpdateAvailable: Story = {
  args: {
    name: "Planner",
    description: "Plans, tasks and reminders",
    status: "update",
    icon,
    version: "0.4.2",
  },
};

export const Available: Story = {
  args: {
    name: "Budget",
    description: "Envelopes, accounts and reports",
    status: "available",
    icon,
    version: "0.4.4",
  },
};

export const Unavailable: Story = {
  args: {
    name: "Help",
    description: "The handbook, on this machine",
    status: "unavailable",
  },
};

export const Selected: Story = {
  args: { selected: true, icon, version: "0.4.3" },
};

export const NoIcon: Story = {
  args: { name: "Notes", description: "A miniapp with no artwork yet" },
};

/**
 * Two cards in one row with different description lengths.
 *
 * The grid stretches both cards to the tallest, so the state line has to sit on the card's
 * bottom edge rather than trailing the last line of copy. Otherwise "Installed" floats at a
 * different height on every card and the shelf reads as ragged.
 */
export const UnevenDescriptions: Story = {
  render: () => (
    <div className="grid w-[560px] grid-cols-2 items-stretch gap-3">
      <MiniappCard
        name="Budget"
        description="A local-first envelope budget."
        status="installed"
        version="0.4.5"
        icon={icon}
        onSelect={() => {}}
      />
      <MiniappCard
        name="Canvas"
        description="A local-first canvas of boards, cards and links, where every change stays on this machine."
        status="installed"
        version="0.1.16"
        icon={icon}
        onSelect={() => {}}
      />
    </div>
  ),
};
