import type { Meta, StoryObj } from "@storybook/react-vite";
import { SuiteMark } from "./SuiteMark.js";

const meta = {
  title: "Chrome/SuiteMark",
  component: SuiteMark,
  tags: ["miniapp:suite", "layer:superapp", "status:ready"],
} satisfies Meta<typeof SuiteMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Medium: Story = {};

export const Small: Story = {
  args: { size: "sm" },
};

export const Large: Story = {
  args: { size: "lg" },
};

export const Named: Story = {
  args: { label: "Suite" },
};
