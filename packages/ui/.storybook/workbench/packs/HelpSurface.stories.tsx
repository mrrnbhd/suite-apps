import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { useViewport } from "@suite/ui";
import { useState } from "react";

import "../../../../../packs/help/pack/src/renderer/styles.css";
import { ExplorerSidebar } from "../../../../../packs/help/pack/src/renderer/explorer/sidebar";
import { Note } from "../../../../../packs/help/pack/src/renderer/explorer/note";
import type {
  FolderNode,
  ModuleSummary,
  SearchEntry,
  View,
} from "../../../../../packs/help/pack/src/renderer/lib/explorer-types";

/**
 * Help's explorer sidebar and handbook note, mounted from the pack's own components.
 *
 * `ExplorerSidebar` owns the view switch, search and tree; `Note` renders the page
 * body. The tree and search entries are a slice of the generated handbook index.
 * Help declares no capabilities and has no document layer, so unlike the other
 * pack stories this one cannot cross the in-memory pack bridge. The two-pane
 * frame and the page header are story markup; the sidebar and the note are the
 * pack's own.
 */
const DEFAULT_PAGE = "packages/ui/src/AppShell.tsx#AppShell";

interface Page {
  readonly title: string;
  readonly summary: string;
  readonly body: string;
}

const PAGES: Record<string, Page> = {
  "packages/ui/src/AppShell.tsx#AppShell": {
    title: "AppShell",
    summary: "The shared frame every pack draws its screen inside.",
    body: `## Keep the file

Suite stores this plan in a file you choose. It is not uploaded to an account, and the app does
not need a connection to open it.

- **Local first.** The file is the source of truth.
- **Share on purpose.** A relay only carries sealed frames between devices you invite.
- **Export any time.** A portable copy stays readable without Suite.

\`Suite\` keeps the whole workspace in one file.`,
  },
  "packages/ui/src/ListView.tsx": {
    title: "ListView",
    summary: "One listbox pattern for views, accounts and tools.",
    body: `## One listbox

The rail and the drawer are the same component. It is one tab stop; arrows move the
selection, Home and End jump to the ends, and Enter activates the row.

The pattern exists so a list on a phone and a list on the desktop behave the same way.`,
  },
  "packs/help/pack/src/renderer/explorer/explorer.tsx": {
    title: "explorer.tsx",
    summary: "The pack route that places the sidebar beside the detail pane.",
    body: `## The explorer route

The route reads the generated index, then hands the tree and the search entries to
\`ExplorerSidebar\`. Choosing a node opens its page in the detail pane.

The pack never reads the repository checkout, a docs server or the network. The archive
carries the index and the compiled pages.`,
  },
  "packages/ui/src/Button.tsx": {
    title: "Button",
    summary: "The shared pressable primitive, painted from the host's roles.",
    body: `## A button is a button

The primitive uses a native \`<button>\` and the one focus ring. Its variant chooses the
paint; it never invents a local palette.

A pack imports it from \`@suite/ui\` so the host's theme reaches every control.`,
  },
};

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
            {
              type: "file",
              name: "Button.tsx",
              id: "packages/ui/src/Button.tsx",
              path: "packages/ui/src/Button.tsx",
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
    id: DEFAULT_PAGE,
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
  {
    id: "packages/ui/src/Button.tsx",
    label: "Button",
    kind: "file",
    moduleId: "packages/ui",
    path: "packages/ui/src/Button.tsx",
  },
];

const modules: ModuleSummary[] = [
  {
    id: "packages/ui",
    title: "UI",
    kind: "package",
    virtual: false,
    parentId: null,
    slug: "packages-ui",
    fileCount: 3,
    symbolCount: 4,
    testCount: 1,
    noteCount: 1,
    summary: "The shared primitives and shells every pack composes.",
    tourCount: 0,
    reviewed: true,
  },
];

const EXPANDED = new Set(["", "packages", "packages/ui", "packs", "packs/help"]);

function HelpSurface() {
  const compact = useViewport() === "phone";
  const [view, setView] = useState<View>("browser");
  const [query, setQuery] = useState("");
  const [selectedNode, setSelectedNode] = useState<string | null>(DEFAULT_PAGE);
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [tourId, setTourId] = useState<string | null>(null);
  const [tourIndex, setTourIndex] = useState(-1);
  const [expanded, setExpanded] = useState(EXPANDED);
  const [internalOpen, setInternalOpen] = useState<Set<string>>(new Set());

  const searchById = new Map(search.map((entry) => [entry.id, entry]));
  const moduleById = new Map(modules.map((module) => [module.id, module]));
  const page = selectedNode === null ? null : (PAGES[selectedNode] ?? null);

  function selectNode(id: string): void {
    setSelectedNode(id);
    setQuery("");
    setView("browser");
  }

  function toggle(path: string): void {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function toggleInternal(fileId: string): void {
    setInternalOpen((current) => {
      const next = new Set(current);
      if (next.has(fileId)) next.delete(fileId);
      else next.add(fileId);
      return next;
    });
  }

  return (
    <div className="mx-auto flex h-[680px] w-full max-w-[980px] overflow-hidden rounded-lg border border-[var(--fd-border)] bg-[var(--fd-background)]">
      <nav
        aria-label="Help explorer"
        className="flex w-[220px] shrink-0 flex-col border-r border-[var(--fd-border)] bg-[var(--fd-background)] sm:w-[300px]"
      >
        <ExplorerSidebar
          view={view}
          onChangeView={setView}
          query={query}
          onChangeQuery={setQuery}
          search={search}
          searchById={searchById}
          moduleById={moduleById}
          modules={modules}
          tree={tree}
          tours={[]}
          tourNodes={new Set()}
          selectedNode={selectedNode}
          selectedModule={selectedModule}
          tourId={tourId}
          tourIndex={tourIndex}
          expanded={expanded}
          internalOpen={internalOpen}
          onSelectNode={selectNode}
          onSelectModule={setSelectedModule}
          onToggle={toggle}
          onToggleInternal={toggleInternal}
          onSelectTour={setTourId}
          onSelectTourStep={setTourIndex}
          onSearchSelect={(entry) => selectNode(entry.id)}
          compact={compact}
        />
      </nav>
      <main
        aria-label="Handbook page"
        tabIndex={0}
        className="min-w-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8"
      >
        {page === null ? (
          <p className="text-[length:var(--text-body,13px)] text-[var(--fd-muted-foreground)]">
            Choose a page in the explorer.
          </p>
        ) : (
          <>
            <p className="text-[length:var(--text-caption,11px)] uppercase tracking-wide text-[var(--fd-muted-foreground)]">
              Handbook · Getting started
            </p>
            <h1 className="mt-1 text-[length:var(--text-title,15px)] font-semibold text-[var(--fd-foreground)]">
              {page.title}
            </h1>
            <p className="mt-1 text-[length:var(--text-label,12px)] text-[var(--fd-muted-foreground)]">
              {page.summary}
            </p>
            <article className="mt-5">
              <Note>{page.body}</Note>
            </article>
          </>
        )}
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
    canvas.getByRole("heading", { name: "AppShell", level: 1 }),
  ).toBeInTheDocument();
  await expect(canvas.getByRole("navigation", { name: "Help explorer" })).toBeInTheDocument();
  const searchbox = canvas.getByPlaceholderText(/Search/u);
  await userEvent.type(searchbox, "Button");
  await userEvent.click(canvas.getByRole("option", { name: /Button/u }));
  await expect(canvas.getByRole("heading", { name: "Button", level: 1 })).toBeInTheDocument();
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
