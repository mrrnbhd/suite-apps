import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, within } from "storybook/test";
import {
  catalogue as fixtureCatalogue,
  miniapps as fixtureMiniapps,
  homeGridAppearance,
} from "../../.storybook/workbench/chromeFixtures.js";
import { MiniappHomeGrid, type MiniappHomeGridProps } from "./MiniappHomeGrid.js";
import type { CatalogueMiniappRow, MiniappRow } from "./types.js";

/**
 * The Home widget body, in the two superapps that mount it.
 *
 * The frame is the Screen's own card: a title, the superapp's name and the grid. The
 * same component is what Desk's `desk.apps` and Go's `go.apps` render, so a
 * story that drifts from the props either superapp can supply is not proof.
 *
 * Every state is shown at the three responsive widths: the phone is Go's frame,
 * the tablet and desktop are Desk's.
 */

type Superapp = "desk" | "go";
type Viewport = "phone" | "tablet" | "desktop";

interface GridStoryProps extends MiniappHomeGridProps {
  readonly superapp: Superapp;
}

function GridFrame({ superapp, ...grid }: GridStoryProps) {
  return (
    <div className="mx-auto flex w-[min(1120px,100%)] flex-col gap-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface)] p-5 text-[var(--ink)]">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="m-0 text-[length:var(--text-title,15px)]">Apps</h2>
        <span className="text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
          {superapp === "desk" ? "Suite Desk" : "Suite Go"}
        </span>
      </div>
      <MiniappHomeGrid {...grid} />
    </div>
  );
}

const canvas: MiniappRow = {
  id: "canvas",
  name: "Canvas",
  version: "0.4.0",
  description: "Boards, cards and the book reader.",
  capabilities: ["documents"],
  source: "installed",
  publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
  update: null,
  olderVersions: [],
  denials: [],
};

const installed: readonly MiniappRow[] = [
  canvas,
  {
    id: "planner",
    name: "Planner",
    version: "1.2.0",
    description: "Plans, tasks and reminders.",
    capabilities: ["documents", "notifications"],
    source: "installed",
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    update: null,
    olderVersions: [],
    denials: [],
  },
];

const budget: CatalogueMiniappRow = {
  id: "budget",
  name: "Budget",
  version: "1.0.0",
  description: "Envelopes, accounts and reports.",
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
  capabilities: ["documents"],
  platform: { state: "available", reason: null },
  sizeBytes: 4096,
};

const refused: CatalogueMiniappRow = {
  ...budget,
  id: "help",
  name: "Help",
  description: "The handbook, on this machine.",
  trusted: false,
  refusal: "The publisher is not trusted on this superapp.",
  publisher: { id: "unknown", fingerprint: "12:34" },
};

const unavailable: CatalogueMiniappRow = {
  ...budget,
  id: "travel",
  name: "Travel",
  description: "Trips, bookings and receipts.",
  platform: { state: "unavailable", reason: "This app needs a newer Suite Desk." },
};

const scenarios = {
  installed: { miniapps: installed, catalogue: [] },
  update: {
    miniapps: [{ ...canvas, update: { id: "canvas", version: "0.5.0" } }],
    catalogue: [],
  },
  available: { miniapps: [], catalogue: [budget] },
  unavailable: { miniapps: [], catalogue: [refused, unavailable] },
  mixed: { miniapps: fixtureMiniapps, catalogue: fixtureCatalogue },
} as const;

function story(state: keyof typeof scenarios, viewport: Viewport): Story {
  return {
    args: {
      ...homeGridAppearance,
      ...scenarios[state],
      superapp: viewport === "phone" ? "go" : "desk",
    },
    globals: { viewport: { value: viewport } },
  };
}

const meta = {
  title: "Chrome/MiniappHomeGrid",
  component: GridFrame,
  tags: ["miniapp:suite", "layer:superapp", "status:experimental"],
  args: { ...homeGridAppearance, superapp: "desk" },
} satisfies Meta<typeof GridFrame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Installed apps open on press, at every width. */
export const InstalledPhone: Story = {
  ...story("installed", "phone"),
  play: async ({ canvasElement }) => {
    const action = canvasElement.querySelector(".miniapp-card-actions button");
    const menu = canvasElement.querySelector(".tile-menu-trigger");
    expect(action).not.toBeNull();
    expect(menu).not.toBeNull();
    expect(action?.getBoundingClientRect().height ?? 0).toBeGreaterThanOrEqual(44);
    expect(menu?.getBoundingClientRect().height ?? 0).toBeGreaterThanOrEqual(44);
  },
};
export const InstalledTablet: Story = story("installed", "tablet");
export const InstalledDesktop: Story = story("installed", "desktop");

/** One update action, at every width. */
export const UpdatePhone: Story = story("update", "phone");
export const UpdateTablet: Story = story("update", "tablet");
export const UpdateDesktop: Story = story("update", "desktop");

/** An app that is not installed opens its preview and Install, at every width. */
export const AvailablePhone: Story = {
  ...story("available", "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Budget/u }));
    const dialog = await screen.findByRole("dialog", { name: "Budget details" });
    await expect(
      within(dialog).getByRole("button", { name: "Install v1.0.0 for Budget" }),
    ).toBeEnabled();
  },
};
export const AvailableTablet: Story = story("available", "tablet");
export const AvailableDesktop: Story = story("available", "desktop");

function progressStory(
  viewport: Viewport,
  progress:
    | { readonly stage: "download"; readonly receivedBytes: number; readonly totalBytes: number }
    | { readonly stage: "failed"; readonly failedStage: "extract"; readonly detail: string },
): Story {
  return {
    args: {
      ...homeGridAppearance,
      ...scenarios.available,
      superapp: viewport === "phone" ? "go" : "desk",
      installProgress: (id) => (id === "budget" ? progress : null),
    },
    globals: { viewport: { value: viewport } },
  };
}

/** An install moving on the app's own tile, at the phone and tablet widths. */
export const InstallingPhone: Story = progressStory("phone", {
  stage: "download",
  receivedBytes: 2048,
  totalBytes: 4096,
});
export const InstallingTablet: Story = progressStory("tablet", {
  stage: "download",
  receivedBytes: 2048,
  totalBytes: 4096,
});

/** A failed stage names itself and the same tile still opens its retryable install. */
export const InstallFailedPhone: Story = {
  ...progressStory("phone", {
    stage: "failed",
    failedStage: "extract",
    detail: "The miniapp could not be written to this device.",
  }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Extraction failed.");
    await userEvent.click(canvas.getByRole("button", { name: /^Budget/u }));
    const dialog = await screen.findByRole("dialog", { name: "Budget details" });
    await expect(
      within(dialog).getByRole("button", { name: "Install v1.0.0 for Budget" }),
    ).toBeEnabled();
  },
};

/** A refused and an unavailable app both stay visible with their one reason. */
export const UnavailablePhone: Story = story("unavailable", "phone");
export const UnavailableTablet: Story = story("unavailable", "tablet");
export const UnavailableDesktop: Story = story("unavailable", "desktop");

/** The whole shelf in one grid: installed, update, dev, available, refused, unavailable. */
export const MixedDesktop: Story = {
  ...story("mixed", "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Actions for Canvas" }));
    await expect(screen.getByRole("menuitem", { name: "Details" })).toBeInTheDocument();
  },
};

/** A device with no catalogue and no install: the grid still says what to do. */
export const Empty: Story = {
  args: { ...homeGridAppearance, miniapps: [], catalogue: [], superapp: "go" },
  globals: { viewport: { value: "phone" } },
};

/** A query that matches nothing keeps the word a person typed. */
export const NoMatch: Story = {
  args: { ...homeGridAppearance, ...scenarios.installed, query: "nothing here", superapp: "desk" },
  globals: { viewport: { value: "desktop" } },
};
