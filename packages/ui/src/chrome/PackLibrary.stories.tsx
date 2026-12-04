import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { PackLibrary, type PackLibraryProps } from "./PackLibrary.js";
import { catalogue, libraryAppearance, packs } from "../../.storybook/workbench/chromeFixtures.js";

/**
 * The library both hosts draw: installed rows, catalogue rows, the search word and the
 * trust actions. The host resolves every row; the story owns only the query a person typed.
 */
function StatefulLibrary(args: PackLibraryProps) {
  const [query, setQuery] = useState(args.query);
  return <PackLibrary {...args} query={query} onQuery={setQuery} />;
}

const meta = {
  title: "Chrome/PackLibrary",
  component: PackLibrary,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: libraryAppearance,
  render: (args) => <StatefulLibrary {...args} />,
} satisfies Meta<typeof PackLibrary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The full library at the desktop width: installed, update, dev, refused and unavailable. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The card is painted by `@suite/ui/chrome.css`, not by whichever host happens to
    // open the story. A missing sheet leaves a UA div: no border, no padding, no radius.
    const card = canvasElement.querySelector(".card");
    expect(card).not.toBeNull();
    const painted = getComputedStyle(card as Element);
    expect(painted.borderTopWidth).toBe("1px");
    expect(painted.borderTopLeftRadius).not.toBe("0px");
    expect(painted.paddingTop).not.toBe("0px");
    const search = canvas.getByRole("searchbox", { name: "Search packs" });
    await userEvent.type(search, "plan");
    await expect(canvas.getByText("Planner")).toBeInTheDocument();
    await expect(canvas.queryByTitle("Open Canvas")).not.toBeInTheDocument();
    await userEvent.clear(search);
    await expect(canvas.getByTitle("Open Canvas")).toBeInTheDocument();
  },
};

/** The same rows at the tablet width, where the grid still has room for two columns. */
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
};

/** A phone width: one column, and the search still takes the first focus. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
};

/** An empty device: the library still says what to do instead of drawing a blank grid. */
export const Empty: Story = {
  args: {
    ...libraryAppearance,
    packs: [],
    catalogue: [],
    cataloguePresent: false,
    catalogueSource: "No catalogue source is configured.",
  },
  globals: { viewport: { value: "desktop" } },
};

/** A query that matches nothing keeps the sentence and the typed word. */
export const NoMatch: Story = {
  args: { ...libraryAppearance, packs, catalogue, query: "nothing here" },
  globals: { viewport: { value: "phone" } },
};

/** A catalogue card mid-install: the bar moves while the total is known. */
export const Installing: Story = {
  args: {
    ...libraryAppearance,
    packs,
    catalogue,
    installProgress: (id) =>
      id === "budget"
        ? { stage: "download", receivedBytes: 1_572_864, totalBytes: 4_194_304 }
        : null,
  },
  globals: { viewport: { value: "tablet" } },
};

/** A failed install names the stage and leaves the same card retryable. */
export const InstallFailed: Story = {
  args: {
    ...libraryAppearance,
    packs,
    catalogue,
    installProgress: (id) =>
      id === "budget"
        ? {
            stage: "failed",
            failedStage: "verify",
            detail: "The archive does not match the digest the catalogue displayed.",
          }
        : null,
  },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Verification failed.");
    expect(canvas.getByRole("button", { name: "Install v1.0.0" })).toBeEnabled();
  },
};
