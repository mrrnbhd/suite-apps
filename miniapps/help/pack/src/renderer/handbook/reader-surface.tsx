import type { Node } from "fumadocs-core/page-tree";
import { ChevronRight, GitBranch, Search, X } from "lucide-react";
import {
  type CSSProperties,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useEffect,
} from "react";
import { Link } from "react-router";
import {
  AppShell,
  Drawer,
  type MenuBarBridge,
  useMenuAction,
  useMenuSlots,
  type ViewportSize,
} from "@suite/ui";
import { type Audience, SECTION_TITLES } from "@/lib/handbook-pages";
import type { HandbookSearchEntry } from "@/lib/handbook-search";
import { SectionSwitch } from "@/sections";

const GITHUB_URL = "https://github.com/mrrnbhd/suite-apps";

export type HelpSlots = Parameters<MenuBarBridge["setSlots"]>[0] | null;

export type ReaderMenuItem = {
  readonly id: string;
  readonly item?: string | undefined;
};

/**
 * The reader's frame, with its data already resolved.
 *
 * `DocsSection` owns the route, the generated index and the two source loaders;
 * this surface owns only what a reader sees. Keeping the frame free of the
 * fumadocs macro is what lets the workbench mount the real reader surface: the
 * story supplies a page tree and an article, and the shared `AppShell` paints
 * the same header, rail, on-this-page list and phone drawer as the app.
 */
export function ReaderSurface({
  audience,
  pageTitle,
  tree,
  pathname,
  query,
  onQueryChange,
  results,
  toc,
  children,
  hosted,
  slots,
  onMenuAction,
  viewport,
  navigatorOpen,
  onNavigatorOpenChange,
}: {
  audience: Audience;
  pageTitle: string;
  tree: readonly Node[];
  pathname: string;
  query: string;
  onQueryChange: (value: string) => void;
  results: readonly HandbookSearchEntry[];
  toc: readonly { readonly url: string; readonly title: ReactNode; readonly depth: number }[];
  children: ReactNode;
  hosted: MenuBarBridge | null;
  slots: HelpSlots;
  onMenuAction: (action: ReaderMenuItem) => void;
  viewport: ViewportSize;
  navigatorOpen: boolean;
  onNavigatorOpenChange: Dispatch<SetStateAction<boolean>>;
}) {
  const phone = viewport === "phone";
  const setNavigatorOpen = onNavigatorOpenChange;
  useMenuSlots(hosted, slots);
  useMenuAction(hosted, (action) => onMenuAction(action));

  useEffect(() => {
    setNavigatorOpen(false);
  }, [setNavigatorOpen]);

  const contents = (
    <>
      <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-widest text-fd-muted-foreground">
        {SECTION_TITLES[audience]}
      </p>
      <label className="flex items-center gap-2 rounded-lg border border-fd-border px-2 py-1.5">
        <Search className="size-3.5 shrink-0 text-fd-muted-foreground" />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search the handbook…"
          className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-fd-muted-foreground"
          spellCheck={false}
          aria-label="Search the handbook"
        />
        {query ? (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="Clear search"
            className="text-fd-muted-foreground hover:text-fd-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </label>

      {query ? (
        <SearchResults
          entries={results}
          onNavigate={() => {
            onQueryChange("");
            setNavigatorOpen(false);
          }}
        />
      ) : (
        <nav className="mt-3 text-[13px]">
          <TreeChildren nodes={tree} pathname={pathname} onNavigate={() => setNavigatorOpen(false)} />
        </nav>
      )}
    </>
  );

  return (
    <>
      <a
        href="#handbook-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded focus:bg-fd-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Skip to content
      </a>
      <AppShell
        {...(hosted === null
          ? {
              title: "Suite Help",
              ...(phone
                ? {
                    leading: (
                      <button
                        type="button"
                        onClick={() => setNavigatorOpen((open) => !open)}
                        className="rounded-lg p-1.5 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"
                        aria-label="Toggle handbook navigator"
                        aria-expanded={navigatorOpen}
                      >
                        {navigatorOpen ? <X className="size-4" /> : <MenuIcon />}
                      </button>
                    ),
                  }
                : {}),
              actions: (
                <nav
                  aria-label="Help sections"
                  className="flex items-center gap-1 text-xs text-fd-muted-foreground"
                >
                  <SectionSwitch audience={audience} />
                  <a
                    href={GITHUB_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="hidden rounded-lg p-1.5 hover:bg-fd-accent sm:inline-flex"
                    aria-label="GitHub"
                  >
                    <GitBranch className="size-4" />
                  </a>
                </nav>
              ),
            }
          : { header: null })}
        navigationLabel="Handbook contents"
        navigation={phone ? undefined : contents}
        navigationOpen={navigatorOpen}
        onNavigationOpenChange={setNavigatorOpen}
        navigationClassName="bg-fd-background"
        style={{ "--shell-nav-width": "18rem" } as CSSProperties}
        className="h-dvh"
      >
        {hosted === null ? null : <h1 className="sr-only">{pageTitle}</h1>}
        <div className="flex min-h-0">
          <div id="handbook-main" className="min-w-0 flex-1 overflow-x-hidden">
            {children}
          </div>

          {viewport === "desktop" ? (
            <aside className="sticky top-0 max-h-dvh w-56 shrink-0 overflow-y-auto border-l border-fd-border p-4">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-fd-muted-foreground">
                On this page
              </p>
              {toc.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {toc
                    .filter((item) => item.depth <= 3)
                    .map((item) => (
                      <li
                        key={`${item.url}-${item.title}`}
                        style={{ paddingLeft: (item.depth - 2) * 10 }}
                      >
                        <a
                          href={item.url}
                          className="block text-fd-muted-foreground hover:text-fd-foreground"
                        >
                          {item.title}
                        </a>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-fd-muted-foreground">No sections on this page.</p>
              )}
            </aside>
          ) : null}
        </div>
      </AppShell>

      {phone ? (
        <Drawer
          open={navigatorOpen}
          onClose={() => setNavigatorOpen(false)}
          label="Handbook contents"
          header={
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Contents</span>
              <button
                type="button"
                aria-label="Close handbook navigator"
                onClick={() => setNavigatorOpen(false)}
                className="rounded-lg p-1.5 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
          }
        >
          <div className="p-3">{contents}</div>
        </Drawer>
      ) : null}
    </>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true" fill="none">
      <path
        d="M4 7h16M4 12h16M4 17h16"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SearchResults({
  entries,
  onNavigate,
}: {
  entries: readonly HandbookSearchEntry[];
  onNavigate: () => void;
}) {
  if (entries.length === 0) {
    return <p className="p-3 text-xs text-fd-muted-foreground">No matching pages.</p>;
  }
  return (
    <ul className="mt-2 py-1">
      {entries.map((entry) => (
        <li key={entry.url}>
          <Link
            to={entry.url}
            onClick={onNavigate}
            className="block rounded px-2 py-1.5 hover:bg-fd-accent"
          >
            <span className="block truncate text-xs font-medium">{entry.title}</span>
            <span className="block truncate font-mono text-[10px] text-fd-muted-foreground">
              {entry.url}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TreeChildren({
  nodes,
  pathname,
  onNavigate,
  depth = 0,
}: {
  nodes: readonly Node[];
  pathname: string;
  /** Called after a page is chosen, so a drawer gets out of the way. */
  onNavigate: (() => void) | undefined;
  depth?: number;
}) {
  return (
    <ul
      className={depth === 0 ? "space-y-0.5" : "mt-0.5 space-y-0.5 border-l border-fd-border pl-2"}
    >
      {nodes.map((node, index) => {
        const key = `${node.type}-${index}-${"url" in node ? node.url : (node.name?.toString() ?? "")}`;
        if (node.type === "separator") {
          return (
            <li
              key={key}
              className="px-2 pb-1 pt-3 text-[10px] uppercase tracking-widest text-fd-muted-foreground"
            >
              {node.name}
            </li>
          );
        }
        if (node.type === "folder") {
          return (
            <li key={key}>
              {node.index ? (
                <PageLink item={node.index} pathname={pathname} onNavigate={onNavigate} />
              ) : (
                <span className="block px-2 py-1 text-xs font-semibold">{node.name}</span>
              )}
              {node.children.length > 0 ? (
                <TreeChildren
                  nodes={node.children}
                  pathname={pathname}
                  onNavigate={onNavigate}
                  depth={depth + 1}
                />
              ) : null}
            </li>
          );
        }
        return (
          <li key={key}>
            <PageLink item={node} pathname={pathname} onNavigate={onNavigate} />
          </li>
        );
      })}
    </ul>
  );
}

function PageLink({
  item,
  pathname,
  onNavigate,
}: {
  item: Extract<Node, { type: "page" }>;
  pathname: string;
  onNavigate: (() => void) | undefined;
}) {
  const active = pathname === item.url || pathname === `${item.url}/`;
  return (
    <Link
      to={item.url}
      onClick={onNavigate}
      className={`flex items-center gap-1 rounded px-2 py-1 text-xs ${
        active
          ? "bg-fd-accent font-medium text-fd-accent-foreground"
          : "text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"
      }`}
    >
      <ChevronRight className={`size-3 shrink-0 ${active ? "opacity-100" : "opacity-0"}`} />
      <span className="truncate">{item.name}</span>
    </Link>
  );
}
