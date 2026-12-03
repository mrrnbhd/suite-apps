import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import {
  FirstRun,
  type FirstRunCatalogueState,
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
    publisherFingerprint: "9f2c 41a0 77be 5d18 3ac6 0f92 6e41 b7d5",
    capabilities: ["documents", "files", "network", "identity.pack"],
  },
  {
    id: "planner",
    name: "Planner",
    description: "Plans, tasks and reminders",
    version: "0.5.2",
    publisher: "suite.run",
    publisherFingerprint: "9f2c 41a0 77be 5d18 3ac6 0f92 6e41 b7d5",
    capabilities: ["documents", "network", "notifications"],
  },
];

const THEME: FirstRunTheme = { preset: "suite", mode: "system", density: "comfortable" };

function StoryFirstRun({
  catalogueState = "ready",
  catalogueError = null,
}: {
  readonly catalogueState?: FirstRunCatalogueState;
  readonly catalogueError?: string | null;
}) {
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
      catalogueState={catalogueState}
      catalogueError={catalogueError}
      onRefreshCatalogue={() => undefined}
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

/** Phone: one column, the header wraps, and the controls follow Go's comfortable density. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Planner/u }));
    await expect(canvas.getByText("1 selected")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(canvas.getByRole("heading", { name: "Make it yours." })).toBeVisible();
    await expect(canvas.getAllByText(/Signed by suite\.run\./u)).toHaveLength(1);
    await expect(canvas.getAllByText(/Key fingerprint/u)).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "Install 1 app" }));
    await expect(await canvas.findByText(/You.re set/u)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continue to Home" }));
    await expect(await canvas.findByRole("heading", { name: "A clean start." })).toBeVisible();
  },
};

/** Tablet: Go's tablet legibility layer and comfortable density, with the review beside the choices. */
export const Tablet: Story = {
  globals: {
    viewport: { value: "tablet" },
    legibility: "tablet",
    density: "comfortable",
  },
};

/** Desktop: the wizard at its full 1240px frame and Go's comfortable density. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" }, density: "comfortable" },
};

/** Offline: the real catalogue sentence and a Refresh, with completion held. */
export const Offline: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  args: {
    catalogueState: "error",
    catalogueError: "The published catalogue could not be fetched: this phone is offline.",
  },
};
