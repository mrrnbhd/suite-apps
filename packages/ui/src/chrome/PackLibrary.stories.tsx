import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";
import {
  catalogue as fixtureCatalogue,
  packs as fixturePacks,
  libraryAppearance,
} from "../../.storybook/workbench/chromeFixtures.js";
import { PackLibrary, type PackLibraryProps } from "./PackLibrary.js";
import type { CataloguePackRow, PackRow } from "./types.js";

/**
 * The Ledger both hosts draw: one row per app and the selected app's record beside it.
 * The host resolves every row; the story owns only the search word and the selection.
 */
function StatefulLibrary(args: PackLibraryProps) {
  const [query, setQuery] = useState(args.query);
  return (
    <div
      style={{
        height: "min(800px, calc(100vh - 64px))",
        maxWidth: 1120,
        margin: "0 auto",
      }}
    >
      <PackLibrary {...args} query={query} onQuery={setQuery} />
    </div>
  );
}

const extraRows: readonly PackRow[] = [
  {
    id: "notes",
    name: "Notes",
    version: "2.1.0",
    description: "A notebook that stays on this machine.",
    capabilities: ["documents"],
    color: "hsl(45 60% 60%)",
    source: "installed",
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    update: null,
    olderVersions: [],
    denials: [],
  },
  {
    id: "journal",
    name: "Journal",
    version: "1.4.0",
    description: "Daily entries, kept locally.",
    capabilities: ["documents"],
    color: "hsl(320 50% 60%)",
    source: "installed",
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    update: null,
    olderVersions: [],
    denials: [],
  },
];

const extraCatalogue: readonly CataloguePackRow[] = [
  "travel",
  "recipes",
  "photos",
  "music",
  "reader",
  "studio",
].map((id, index) => ({
  id,
  name: id.charAt(0).toUpperCase() + id.slice(1),
  version: "0.8.0",
  description: "A signed pack for this device.",
  color: `hsl(${index * 46} 56% 60%)`,
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
  capabilities: ["documents"],
  platform: { state: "available" as const, reason: null },
  sizeBytes: 4096,
}));

const denseAppearance = {
  ...libraryAppearance,
  packs: [...fixturePacks, ...extraRows],
  catalogue: [...fixtureCatalogue, ...extraCatalogue],
};

const meta = {
  title: "Chrome/PackLibrary",
  component: PackLibrary,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: libraryAppearance,
  render: (args) => <StatefulLibrary {...args} />,
} satisfies Meta<typeof PackLibrary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Four apps, one update: the same card as Home in a row, with the first record open. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Packs" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Update" })).toBeEnabled();
    await expect(canvas.getByLabelText("App record")).toHaveTextContent(
      "Canvas",
    );
    await userEvent.click(canvas.getByRole("button", { name: /^Planner/u }));
    await expect(canvas.getByLabelText("App record")).toHaveTextContent(
      "Planner",
    );
    const search = canvas.getByRole("searchbox", { name: "Search apps" });
    await userEvent.type(search, "wor");
    await expect(canvas.getByText("Workshop")).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: /^Planner/u }),
    ).not.toBeInTheDocument();
  },
};

/** The phone is the list; pressing a row opens the same record as a sheet. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Budget/u }));
    const sheet = await screen.findByRole("dialog", { name: "Budget details" });
    await expect(
      within(sheet).getByRole("button", { name: "Install v1.0.0" }),
    ).toBeEnabled();
  },
};

/** The dense list at phone width: the list scrolls, the row action stays touch-sized. */
export const DensePhone: Story = {
  args: denseAppearance,
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("13 apps")).toBeInTheDocument();
  },
};

/** An empty device: the list teaches the one install path instead of drawing a blank. */
export const Empty: Story = {
  args: {
    ...libraryAppearance,
    packs: [],
    catalogue: [],
    cataloguePresent: false,
    catalogueSource: "No catalogue source is configured.",
  },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No apps yet")).toBeInTheDocument();
    await expect(
      canvas.getAllByRole("button", { name: "Add from a file…" })[0],
    ).toBeEnabled();
  },
};

/** The empty state at phone width: the same sentence and the one install action. */
export const EmptyPhone: Story = {
  args: {
    ...libraryAppearance,
    packs: [],
    catalogue: [],
    cataloguePresent: false,
    catalogueSource: "No catalogue source is configured.",
  },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("No apps yet"),
    ).toBeInTheDocument();
  },
};

/** Many apps: the list is the only scroll area and the record stays put. */
export const Dense: Story = {
  args: denseAppearance,
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("13 apps")).toBeInTheDocument();
    await expect(canvas.getByLabelText("App record")).toHaveTextContent(
      "Canvas",
    );
  },
};

/** A failed install stays on its row as an alert with Retry, never a toast. */
export const Failed: Story = {
  args: {
    ...libraryAppearance,
    installProgress: (id) =>
      id === "budget"
        ? {
            stage: "failed",
            failedStage: "verify",
            detail:
              "The archive does not match the digest the catalogue displayed.",
          }
        : null,
  },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Verification failed.",
    );
    await expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled();
  },
};

/** A failed install at phone width stays on its row with Retry. */
export const FailedPhone: Story = {
  args: {
    ...libraryAppearance,
    installProgress: (id) =>
      id === "budget"
        ? {
            stage: "failed",
            failedStage: "verify",
            detail:
              "The archive does not match the digest the catalogue displayed.",
          }
        : null,
  },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Verification failed.",
    );
    await expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled();
  },
};

/** A remembered denial is a fact about the app, so it stays on the row and the record. */
export const Denied: Story = {
  args: {
    ...libraryAppearance,
    packs: [
      {
        ...(fixturePacks[0] as PackRow),
        update: null,
        denials: [{ capability: "recents", label: "recent files" }],
      },
    ],
    catalogue: [],
  },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Canvas/u }));
    const sheet = await screen.findByRole("dialog", { name: "Canvas details" });
    await expect(
      within(sheet).getByRole("button", { name: "Ask about recent files" }),
    ).toBeEnabled();
  },
};
