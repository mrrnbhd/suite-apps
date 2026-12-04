import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { homeGridAppearance } from "../../.storybook/workbench/chromeFixtures.js";
import { AppShelf, type AppShelfProps } from "./AppShelf.js";

/**
 * The launcher shelf, in the two hosts that mount it.
 *
 * The frame is Home's own tile; the body is the installed apps and Add apps. The
 * catalogue and the install record are Settings surfaces, so they are deliberately
 * absent here.
 */

interface GridStoryProps extends AppShelfProps {
  readonly host: "desk" | "go";
}

function GridFrame({ host, ...grid }: GridStoryProps) {
  return (
    <div className="mx-auto flex w-[min(1120px,100%)] flex-col gap-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 text-[var(--ink)]">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="m-0 text-[length:var(--text-title,15px)]">Apps</h2>
        <span className="text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
          {host === "desk" ? "Suite Desk" : "Suite Go"}
        </span>
      </div>
      <AppShelf {...grid} />
    </div>
  );
}

const meta = {
  title: "Chrome/AppShelf",
  component: GridFrame,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: { ...homeGridAppearance, host: "desk" },
} satisfies Meta<typeof GridFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

function story(packs: AppShelfProps["packs"], host: "desk" | "go"): Story {
  return {
    args: { ...homeGridAppearance, packs, host },
    globals: {
      viewport: { value: host === "go" ? "phone" : "desktop" },
      density: host === "go" ? "comfortable" : "cozy",
    },
  };
}

/** Installed apps draw their official marks and open on press. */
export const InstalledDesktop: Story = {
  ...story(homeGridAppearance.packs, "desk"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("group", { name: "Apps shelf, 3 apps" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Open Canvas" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add apps" })).toBeInTheDocument();
  },
};

export const InstalledTablet: Story = {
  ...story(homeGridAppearance.packs, "desk"),
  globals: { viewport: { value: "tablet" } },
};

export const InstalledPhone: Story = {
  ...story(homeGridAppearance.packs, "go"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open Canvas" }));
  },
};

/** No apps: the launcher is the catalogue entry, not an empty card. */
export const EmptyDesktop: Story = {
  ...story([], "desk"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No apps yet")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add apps" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Install from a file…" })).toBeInTheDocument();
  },
};

export const EmptyPhone: Story = {
  ...story([], "go"),
  globals: { viewport: { value: "phone" } },
};
