import type { Meta, StoryObj } from "@storybook/react-vite";

import "../../../../../miniapps/help/pack/src/renderer/styles.css";
import { Note } from "../../../../../miniapps/help/pack/src/renderer/explorer/note";

/**
 * Help's handbook note in the workbench theme matrix.
 *
 * `Note` is the miniapp's Markdown reader. It is the page body the explorer opens,
 * so it carries the Help aliases (`fd-*`) and the superapp's text tokens under every
 * preset and density step. The explorer's own shell is covered by the viewport
 * stories; this is the page surface alone.
 */
const note = `## Keep the file

Suite stores this plan in a file you choose. It is not uploaded to an account, and the app does
not need a connection to open it.

- **Local first.** The file is the source of truth.
- **Share on purpose.** A relay only carries sealed frames between devices you invite.
- **Export any time.** A portable copy stays readable without Suite.

\`Suite\` keeps the whole workspace in one file.`;

const meta = {
  title: "Miniapps/Help/Handbook note",
  component: Note,
  tags: ["miniapp:help", "layer:surface", "status:experimental"],
  args: { children: note },
  decorators: [
    (Story) => (
      <div className="w-[560px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Note>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// Storybook's globals are the matrix: the preview paints the tokens on `:root`, which is what
// the superapp does and what a miniapp's `@theme` aliases resolve against.
export const SuiteLight: Story = { globals: { theme: "suite", mode: "light" } };
export const SuiteDark: Story = { globals: { theme: "suite", mode: "dark" } };
export const CatppuccinLight: Story = { globals: { theme: "catppuccin", mode: "light" } };
export const CatppuccinDark: Story = { globals: { theme: "catppuccin", mode: "dark" } };
export const SolarizedLight: Story = { globals: { theme: "solarized", mode: "light" } };
export const SolarizedDark: Story = { globals: { theme: "solarized", mode: "dark" } };
export const WarmLight: Story = { globals: { theme: "warm", mode: "light" } };
export const WarmDark: Story = { globals: { theme: "warm", mode: "dark" } };

// Density is the second axis: the surface reads the same tokens, with more or less room.
export const Compact: Story = { globals: { density: "compact" } };
export const Cozy: Story = { globals: { density: "cozy" } };
export const Comfortable: Story = { globals: { density: "comfortable" } };
