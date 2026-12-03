import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ListView, useViewport } from "@suite/ui";
import { useState } from "react";

import "../../../../../packs/help/pack/src/renderer/styles.css";
import { Note } from "../../../../../packs/help/pack/src/renderer/explorer/note";
import { BrowserTree } from "../../../../../packs/help/pack/src/renderer/explorer/tree";
import type {
  FolderNode,
  SearchEntry,
} from "../../../../../packs/help/pack/src/renderer/lib/explorer-types";

/**
 * Help's explorer and handbook page, drawn by the pack's own components.
 *
 * The tree is rendered by Help's `BrowserTree` and the page by its `Note`, the
 * same pair the pack mounts. The data is a small slice of this repository's
 * handbook index, and the search field filters that slice, so the surface is
 * interactive rather than a screenshot of props.
 */
const PAGE = `## Keep the file

Suite stores this plan in a file you choose. It is not uploaded to an account, and the app does
not need a connection to open it.

- **Local first.** The file is the source of truth.
- **Share on purpose.** A relay only carries sealed frames between devices you invite.
- **Export any time.** A portable copy stays readable without Suite.

\`Suite\` keeps the whole workspace in one file.`;

const tree: FolderNode = {
  type: "folder",
  name: "suite-apps",
  path: "",
  children: [
    {
      type: "folder",
      name: "packages",
      path: "packages",
      children: [
        {
          type: "folder",
          name: "ui",
          path: "packages/ui",
          children: [
            {
              type: "file",
              name: "AppShell.tsx",
              id: "packages/ui/src/AppShell.tsx",
              path: "packages/ui/src/AppShell.tsx",
              moduleId: "packages/ui",
              symbols: [
                {
                  id: "packages/ui/src/AppShell.tsx#AppShell",
                  name: "AppShell",
                  kind: "function",
                  visibility: "export",
                },
              ],
            },
            {
              type: "file",
              name: "ListView.tsx",
              id: "packages/ui/src/ListView.tsx",
              path: "packages/ui/src/ListView.tsx",
              moduleId: "packages/ui",
              symbols: [],
            },
          ],
        },
      ],
    },
    {
      type: "folder",
      name: "packs",
      path: "packs",
      children: [
        {
          type: "folder",
          name: "help",
          path: "packs/help",
          children: [
            {
              type: "file",
              name: "explorer.tsx",
              id: "packs/help/pack/src/renderer/explorer/explorer.tsx",
              path: "packs/help/pack/src/renderer/explorer/explorer.tsx",
              moduleId: "packs/help",
              symbols: [],
            },
          ],
        },
      ],
    },
  ],
};

const search: SearchEntry[] = [
  {
    id: "packages/ui/src/AppShell.tsx#AppShell",
    label: "AppShell",
    kind: "function",
    moduleId: "packages/ui",
    path: "packages/ui/src/AppShell.tsx",
  },
  {
    id: "packages/ui/src/ListView.tsx",
    label: "ListView",
    kind: "file",
    moduleId: "packages/ui",
    path: "packages/ui/src/ListView.tsx",
  },
  {
    id: "packs/help/pack/src/renderer/explorer/explorer.tsx",
    label: "explorer.tsx",
    kind: "file",
    moduleId: "packs/help",
    path: "packs/help/pack/src/renderer/explorer/explorer.tsx",
  },
];

const EXPANDED = new Set(["", "packages", "packages/ui", "packs", "packs/help"]);

function HelpSurface() {
  const compact = useViewport() === "phone";
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(
    "packages/ui/src/AppShell.tsx#AppShell",
  );
  const [expanded, setExpanded] = useState(EXPANDED);
  const results = query
    ? search.filter((entry) => entry.label.toLowerCase().includes(query.toLowerCase()))
    : [];

  function toggle(path: string): void {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  return (
    <div className="mx-auto flex h-[680px] w-full max-w-[980px] overflow-hidden rounded-lg border border-[var(--fd-border)] bg-[var(--fd-background)]">
      <nav
        aria-label="Help explorer"
        className="flex w-[220px] shrink-0 flex-col border-r border-[var(--fd-border)] bg-[var(--fd-background)] sm:w-[300px]"
      >
        <div className="shrink-0 space-y-2 border-b border-[var(--fd-border)] p-2.5">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--fd-muted)] p-1">
            {(["browser", "modules", "tours"] as const).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={view === "browser"}
                className={`rounded-md px-1.5 py-1.5 text-[length:var(--text-caption,11px)] font-medium capitalize ${
                  view === "browser"
                    ? "bg-[var(--fd-background)] text-[var(--fd-foreground)]"
                    : "text-[var(--fd-muted-foreground)]"
                }`}
              >
                {compact ? view.slice(0, 1) : view}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--fd-border)] px-2 py-1.5">
            <span className="sr-only">Search files, symbols and tours</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search files, symbols and tours…"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[length:var(--text-label,12px)] outline-none placeholder:text-[var(--fd-muted-foreground)]"
            />
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {query ? (
            results.length === 0 ? (
              <p className="p-4 text-[length:var(--text-label,12px)] text-[var(--fd-muted-foreground)]">
                No matches.
              </p>
            ) : (
              <ListView
                label="Search results"
                items={results.map((entry) => ({
                  id: entry.id,
                  content: (
                    <span className="block min-w-0">
                      <span className="block truncate text-[length:var(--text-label,12px)]">
                        {entry.label}
                      </span>
                      <span className="block truncate font-mono text-[length:var(--text-caption,11px)] text-[var(--fd-muted-foreground)]">
                        {entry.path}
                      </span>
                    </span>
                  ),
                }))}
                selectedId={selected}
                onSelect={setSelected}
              />
            )
          ) : (
            <BrowserTree
              tree={tree}
              selectedId={selected}
              expanded={expanded}
              internalOpen={new Set()}
              tourNodes={new Set()}
              onSelect={setSelected}
              onToggle={toggle}
              onToggleInternal={() => {}}
            />
          )}
        </div>
      </nav>
      <main
        aria-label="Handbook page"
        tabIndex={0}
        className="min-w-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8"
      >
        <p className="text-[length:var(--text-caption,11px)] uppercase tracking-wide text-[var(--fd-muted-foreground)]">
          Handbook · Getting started
        </p>
        <h1 className="mt-1 text-[length:var(--text-title,15px)] font-semibold text-[var(--fd-foreground)]">
          Keep the file
        </h1>
        <p className="mt-1 text-[length:var(--text-label,12px)] text-[var(--fd-muted-foreground)]">
          Why the document stays on this machine, and what moving it means.
        </p>
        <article className="mt-5">
          <Note>{PAGE}</Note>
        </article>
      </main>
    </div>
  );
}

const meta = {
  title: "Packs/Help/Explorer and handbook",
  component: HelpSurface,
  tags: ["pack:help", "layer:surface", "status:experimental"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof HelpSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(
    canvas.getByRole("heading", { name: "Keep the file", level: 1 }),
  ).toBeInTheDocument();
  await expect(canvas.getByRole("navigation", { name: "Help explorer" })).toBeInTheDocument();
  await expect(canvas.getByRole("searchbox", { name: "Search files, symbols and tours" })).toBeInTheDocument();
};

export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play,
};
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
  play,
};
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play,
};
