import type { Meta, StoryObj } from "@storybook/react-vite";
import { useViewport } from "@suite/ui";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import "../../../../../miniapps/help/pack/src/renderer/styles.css";
import { Note } from "../../../../../miniapps/help/pack/src/renderer/explorer/note";
import { ExplorerSidebar } from "../../../../../miniapps/help/pack/src/renderer/explorer/sidebar";
import type {
  FolderNode,
  ModuleSummary,
  SearchEntry,
  View,
} from "../../../../../miniapps/help/pack/src/renderer/lib/explorer-types";

/**
 * Help's explorer sidebar and handbook note, mounted from the miniapp's own components.
 *
 * `ExplorerSidebar` owns the view switch, search and tree; `Note` renders the page
 * body. The tree and search entries are fixture data shaped like the generated
 * handbook index; that index is gitignored and is not imported here. Help
 * declares no capabilities and has no document layer, so unlike the other miniapp
 * stories this one cannot cross the in-memory miniapp bridge. The two-pane frame
 * and the page header are story markup; the sidebar and the note are the miniapp's
 * own.
 */
const DEFAULT_PAGE = "packages/ui/src/AppShell.tsx#AppShell";

interface Page {
  readonly title: string;
  readonly summary: string;
  readonly body: string;
}

const APP_SHELL_BODY = `## The shared frame

Every miniapp draws its screen inside the same shell. The shell owns the frame, the rail
column and the content region; the miniapp owns the views that fill it.

- The rail is the shared navigation column.
- The content region takes the rest of the window.
- The miniapp's views read the superapp's tokens, so a preset reaches them without a copy.`;

const PAGES: Record<string, Page> = {
  "packages/ui/src/AppShell.tsx#AppShell": {
    title: "AppShell",
    summary: "The shared frame every miniapp draws its screen inside.",
    body: APP_SHELL_BODY,
  },
  "packages/ui/src/AppShell.tsx": {
    title: "AppShell.tsx",
    summary: "The file that composes the shared frame.",
    body: APP_SHELL_BODY,
  },
  "packages/ui/src/ListView.tsx": {
    title: "ListView",
    summary: "One listbox pattern for views, accounts and tools.",
    body: `## One listbox

The rail and the drawer are the same component. It is one tab stop; arrows move the
selection, Home and End jump to the ends, and Enter activates the row.

The pattern exists so a list on a phone and a list on the desktop behave the same way.`,
  },
  "miniapps/help/pack/src/renderer/explorer/explorer.tsx": {
    title: "explorer.tsx",
    summary: "The miniapp route that places the sidebar beside the detail pane.",
    body: `## The explorer route

The route reads the generated index, then hands the tree and the search entries to
\`ExplorerSidebar\`. Choosing a node opens its page in the detail pane.

The miniapp never reads the repository checkout, a docs server or the network. The archive
carries the index and the compiled pages.`,
  },
  "packages/ui/src/Button.tsx": {
    title: "Button",
    summary: "The shared pressable primitive, painted from the superapp's roles.",
    body: `## A button is a button

The primitive uses a native \`<button>\` and the one focus ring. Its variant chooses the
paint; it never invents a local palette.

A miniapp imports it from \`@suite/ui\` so the superapp's theme reaches every control.`,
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
      name: "miniapps",
      path: "miniapps",
      children: [
        {
          type: "folder",
          name: "help",
          path: "miniapps/help",
          children: [
            {
              type: "file",
              name: "explorer.tsx",
              id: "miniapps/help/pack/src/renderer/explorer/explorer.tsx",
              path: "miniapps/help/pack/src/renderer/explorer/explorer.tsx",
              moduleId: "miniapps/help",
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
    id: "miniapps/help/pack/src/renderer/explorer/explorer.tsx",
    label: "explorer.tsx",
    kind: "file",
    moduleId: "miniapps/help",
    path: "miniapps/help/pack/src/renderer/explorer/explorer.tsx",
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
    summary: "The shared primitives and shells every miniapp composes.",
    tourCount: 0,
    reviewed: true,
  },
];

const EXPANDED = new Set(["", "packages", "packages/ui", "miniapps", "miniapps/help"]);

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
            <h1 className="text-[length:var(--text-title,15px)] font-semibold text-[var(--fd-foreground)]">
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
  title: "Miniapps/Help/Explorer and handbook",
  component: HelpSurface,
  tags: ["miniapp:help", "layer:surface", "status:experimental"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof HelpSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

const play: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvas.getByRole("heading", { name: "AppShell", level: 1 })).toBeInTheDocument();
  await expect(canvas.getByRole("navigation", { name: "Help explorer" })).toBeInTheDocument();
  const searchbox = canvas.getByRole("textbox", { name: "Search the handbook" });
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
