import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import {
  FirstRun,
  type FirstRunInstall,
  type FirstRunPack,
  type FirstRunTheme,
} from "./FirstRun.js";

/**
 * The host's shared first-run surface at the three sizes it ships at.
 *
 * The story supplies what a host supplies — a verified catalogue, the profile's theme
 * and a mock installer — and swaps in Home on completion, so the play test covers the
 * whole path a person takes. The real catalogue and installer stay in the host.
 */
const PACKS: readonly FirstRunPack[] = [
  {
    id: "canvas",
    name: "Canvas",
    description: "Boards, cards and the book reader",
    version: "0.1.13",
    publisher: "suite.run",
    capabilities: ["documents", "files", "network", "identity.pack"],
  },
  {
    id: "planner",
    name: "Planner",
    description: "Plans, tasks and reminders",
    version: "0.5.2",
    publisher: "suite.run",
    capabilities: ["documents", "network", "notifications"],
  },
];

const THEME: FirstRunTheme = { preset: "suite", mode: "system", density: "cozy" };

function StoryFirstRun() {
  const [theme, setTheme] = useState<FirstRunTheme>(THEME);
  const [done, setDone] = useState(false);

  async function install(id: string): Promise<FirstRunInstall> {
    await Promise.resolve();
    return { id, ok: true, detail: "Installed" };
  }

  return done ? (
    <div className="mx-auto max-w-[760px] p-8">
      <p className="text-[length:var(--text-caption,11px)] uppercase tracking-wide text-[var(--ink-faint)]">
        Home
      </p>
      <h1 className="mt-2 text-[length:var(--text-display,34px)] text-[var(--ink)]">
        A clean start.
      </h1>
    </div>
  ) : (
    <FirstRun
      packs={PACKS}
      theme={theme}
      onThemeChange={setTheme}
      onInstall={install}
      onComplete={() => setDone(true)}
    />
  );
}

const meta = {
  title: "Chrome/FirstRun",
  component: StoryFirstRun,
  tags: ["pack:suite", "layer:host", "status:ready"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof StoryFirstRun>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Phone: one column, the header wraps, and every control clears the touch floor. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Planner/u }));
    await expect(canvas.getByText("1 selected")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(canvas.getByRole("heading", { name: "Make it yours." })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Install 1 app" }));
    await expect(await canvas.findByText(/You.re set/u)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continue to Home" }));
    await expect(await canvas.findByRole("heading", { name: "A clean start." })).toBeVisible();
  },
};

/** Tablet: the appearance step keeps its review beside the choices. */
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
};

/** Desktop: the wizard at its full 1240px frame. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
};
