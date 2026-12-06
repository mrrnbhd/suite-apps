import type { Node } from "fumadocs-core/page-tree";
import { ExternalLink } from "lucide-react";
import {
  type ComponentPropsWithoutRef,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useViewport } from "@suite/ui";
import {
  type Audience,
  type DocsPage,
  filterPageTree,
  otherAudience,
  SECTION_BASES,
  SECTION_FOLDERS,
  SECTION_INTROS,
  SECTION_TITLES,
  sectionRouteForUrl,
  sectionUrl,
  urlsForAudience,
  withSectionRoutes,
} from "@/lib/handbook-pages";
import { dataUrl } from "@/lib/data-url";
import { filterHandbookSearch, type HandbookSearchEntry } from "@/lib/handbook-search";
import { sources } from "@/lib/source";
import { useHostedMenuBar } from "../hosted";
import { type HelpSlots, ReaderSurface, type ReaderMenuItem } from "./reader-surface";

const GITHUB_URL = "https://github.com/mrrnbhd/suite-apps";

/**
 * One section of the docs, rendered from the one tree.
 *
 * The route a page opens at comes from its frontmatter audience: `/handbook` for
 * the User Handbook, `/developer` for the Developer Documentation. The generated
 * `/data/docs.json` is the list of pages and their sections, so the sidebar and
 * the search only show the readers of one section their own pages. A link that
 * arrives in the wrong section follows the page to its own one instead of showing
 * a missing page.
 */
export function DocsSection({ audience }: { audience: Audience }) {
  const location = useLocation();
  const navigate = useNavigate();
  const hosted = useHostedMenuBar();
  const viewport = useViewport();
  const phone = viewport === "phone";
  const base = SECTION_BASES[audience];
  const folder = SECTION_FOLDERS[audience];
  const source = sources[audience];
  const slugs = location.pathname
    .slice(base.length)
    .split("/")
    .filter((segment) => segment.length > 0);
  // The generated tree lives under `docs/`, so a handbook page is stored under
  // `handbook/` before the section's own folder is dropped from its route.
  //
  // A section root is the exception: `/developer` is `docs/README.md`, whose slug
  // is empty, so `[folder, ...slugs]` would find `docs/developer/README.md`
  // first and make the real root unreachable. At the root the unprefixed lookup
  // is the page; below it the folder is stripped, so the prefixed one is.
  const page =
    slugs.length === 0
      ? (source.getPage([]) ?? source.getPage([folder]))
      : (source.getPage([folder, ...slugs]) ?? source.getPage(slugs));
  const docs = useDocsPages();
  const searchIndex = useHandbookSearch();
  const [query, setQuery] = useState("");
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const allowed = useMemo(
    () => (docs.pages === null ? null : urlsForAudience(docs.pages, audience)),
    [docs.pages, audience],
  );
  const tree = useMemo(
    () =>
      allowed === null
        ? []
        : filterPageTree(withSectionRoutes(source.getPageTree().children, audience), allowed),
    [source, allowed, audience],
  );
  const results = useMemo(
    () =>
      filterHandbookSearch(searchIndex, query).filter(
        (entry) => allowed === null || allowed.has(entry.url),
      ),
    [query, searchIndex, allowed],
  );
  const isSectionRoot = slugs.length === 0;
  const belongsHere =
    page !== undefined && allowed?.has(sectionRouteForUrl(audience, page.url)) === true;

  const pageTitle =
    isSectionRoot
      ? SECTION_TITLES[audience]
      : (page?.data.title ?? SECTION_TITLES[audience]);
  const slots: HelpSlots =
    hosted === null
      ? null
      : {
          format: "suite.menu-slots",
          title: pageTitle,
          navigation: [
            ...(phone
              ? [
                  {
                    kind: "toggle" as const,
                    id: "help.contents",
                    label: "Contents",
                    pressed: navigatorOpen,
                    glyph: "\u2630",
                    help: {
                      title: "Contents",
                      body: "Shows this section's pages beside the document.",
                    },
                  },
                ]
              : []),
            {
              kind: "menu" as const,
              id: "help.sections",
              label: "Help sections",
              items: [
                {
                  id: "help.sections.other",
                  label: SECTION_TITLES[otherAudience(audience)],
                  separatorBefore: true,
                },
                {
                  id: "help.sections.github",
                  label: "GitHub",
                  description: "Opens the suite-apps repository.",
                },
              ],
              help: {
                title: "Help sections",
                body: "Moves between the handbook, the developer documentation and the source.",
              },
            },
          ],
          actions: [],
        };
  const onMenuAction = (action: ReaderMenuItem) => {
    if (action.id === "help.contents") {
      setNavigatorOpen((open) => !open);
      return;
    }
    if (action.id !== "help.sections") return;
    if (action.item === "help.sections.other") {
      navigate(SECTION_BASES[otherAudience(audience)]);
    } else if (action.item === "help.sections.github") {
      window.open(GITHUB_URL, "_blank", "noreferrer");
    }
  };

  // A page from the other section keeps its old link: send the reader to where it
  // lives now, at the same slug.
  if (!isSectionRoot && page !== undefined && allowed !== null && !belongsHere) {
    const target = otherAudience(audience);
    const targetUrl = `${SECTION_BASES[target]}${page.url.slice(base.length)}`;
    return <Navigate to={sectionRouteForUrl(target, targetUrl)} replace />;
  }

  // A section route that only exists in the other section never reached a page
  // in this loader, so the audience index is what tells the reader where it went.
  if (!isSectionRoot && page === undefined && docs.pages !== null) {
    const target = otherAudience(audience);
    const route = slugs.join("/");
    const known = docs.pages.find(
      (candidate) => candidate.audience === target && candidate.slug === route,
    );
    if (known !== undefined) {
      return <Navigate to={sectionUrl(target, known.slug)} replace />;
    }
  }

  const toc =
    page !== undefined && belongsHere
      ? page.data.toc
      : [];

  return (
    <ReaderSurface
      audience={audience}
      pageTitle={pageTitle}
      tree={tree}
      pathname={location.pathname}
      query={query}
      onQueryChange={setQuery}
      results={results}
      toc={toc}
      hosted={hosted}
      slots={slots}
      onMenuAction={onMenuAction}
      viewport={viewport}
      navigatorOpen={navigatorOpen}
      onNavigatorOpenChange={setNavigatorOpen}
    >
      {docs.error !== null ? (
        <DocsError message={docs.error} />
      ) : docs.pages === null ? (
        <p className="p-10 text-sm text-fd-muted-foreground">Loading the handbook…</p>
      ) : belongsHere && page !== undefined ? (
        <DocsArticle page={page} audience={audience} />
      ) : isSectionRoot ? (
        <SectionLanding audience={audience} nodes={tree} />
      ) : (
        <MissingPage audience={audience} />
      )}
    </ReaderSurface>
  );
}

/** The generated audience index: which page opens in which section. */
function useDocsPages(): { pages: readonly DocsPage[] | null; error: string | null } {
  const [pages, setPages] = useState<readonly DocsPage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const url = dataUrl("docs.json");
    fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${url} returned ${response.status}`);
        return response.json() as Promise<{ pages?: DocsPage[] }>;
      })
      .then((body) => {
        if (cancelled) return;
        setPages(body.pages ?? []);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return { pages, error };
}

function useHandbookSearch(): readonly HandbookSearchEntry[] {
  const [index, setIndex] = useState<readonly HandbookSearchEntry[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch(dataUrl("handbook-search.json"))
      .then((response) => (response.ok ? (response.json() as Promise<HandbookSearchEntry[]>) : []))
      .then((entries) => {
        if (!cancelled) setIndex(entries);
      })
      .catch(() => {
        if (!cancelled) setIndex([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return index;
}

/**
 * The section's entry page, when the docs tree root belongs to the other one.
 *
 * The developer documentation opens on `docs/README.md`; the user handbook has no
 * root page, so it opens on a list of the sections it does have. Nothing here is
 * new prose: every title and description comes from the page tree.
 */
function SectionLanding({ audience, nodes }: { audience: Audience; nodes: readonly Node[] }) {
  const entries: { url: string; name: ReactNode; description?: ReactNode }[] = [];
  for (const node of nodes) {
    if (node.type === "page") {
      entries.push({ url: node.url, name: node.name, description: node.description });
      continue;
    }
    if (node.type !== "folder") continue;
    if (node.index) {
      entries.push({
        url: node.index.url,
        name: node.index.name,
        description: node.index.description,
      });
      continue;
    }
    const first = node.children.find((child) => child.type === "page");
    if (first !== undefined && first.type === "page") {
      entries.push({ url: first.url, name: node.name });
    }
  }

  return (
    <article className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-3 border-b border-fd-border pb-6">
        <p className="text-xs uppercase tracking-widest text-fd-muted-foreground">
          {SECTION_TITLES[audience]}
        </p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{SECTION_TITLES[audience]}</h1>
        <p className="text-sm leading-6 text-fd-muted-foreground">{SECTION_INTROS[audience]}</p>
      </header>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {entries.map((entry) => (
          <li key={entry.url}>
            <Link
              to={entry.url}
              className="block h-full rounded-lg border border-fd-border p-4 hover:bg-fd-accent"
            >
              <span className="text-sm font-semibold">{entry.name}</span>
              {entry.description ? (
                <span className="mt-1 block text-xs leading-5 text-fd-muted-foreground">
                  {entry.description}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}

function DocsArticle({
  page,
  audience,
}: {
  page: NonNullable<ReturnType<(typeof sources)[Audience]["getPage"]>>;
  audience: Audience;
}) {
  const Body = page.data.body;
  return (
    <article className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="space-y-3 border-b border-fd-border pb-6">
        <p className="text-xs uppercase tracking-widest text-fd-muted-foreground">
          {SECTION_TITLES[audience]}
        </p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{page.data.title}</h1>
        {page.data.description ? (
          <p className="text-sm leading-6 text-fd-muted-foreground">{page.data.description}</p>
        ) : null}
        <a
          href={`https://github.com/mrrnbhd/suite-apps/blob/main/${sourcePathFor(page.path)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-fd-border px-2.5 py-1 text-xs text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"
        >
          <ExternalLink className="size-3.5" />
          Edit on GitHub
        </a>
      </header>
      <div className="handbook-prose mt-6">
        <Body components={mdxComponents} />
      </div>
    </article>
  );
}

/** Map a generated page path back to the Markdown file that owns it. */
function sourcePathFor(path: string): string {
  if (path === "index.mdx") return "docs/README.md";
  if (path.endsWith("/index.mdx")) {
    return `docs/${path.replace(/\/index\.mdx$/u, "/README.md")}`;
  }
  return `docs/${path.replace(/\.mdx$/u, ".md")}`;
}

function MdxLink({ href = "", children, ...props }: ComponentPropsWithoutRef<"a">) {
  if (href.startsWith("/")) {
    return (
      <Link to={href} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <a
      href={href}
      {...props}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel={href.startsWith("http") ? "noreferrer" : undefined}
    >
      {children}
    </a>
  );
}

/** A wide table scrolls inside its own frame, so a long row never widens the article. */
function MdxTable({ children, ...props }: ComponentPropsWithoutRef<"table">) {
  return (
    <div className="handbook-table">
      <table {...props}>{children}</table>
    </div>
  );
}

const mdxComponents = {
  a: MdxLink,
  table: MdxTable,
};

function DocsError({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-2xl space-y-3 p-4 sm:p-10">
      <h1 className="text-2xl font-semibold">The documentation index could not be loaded</h1>
      <p className="text-sm text-fd-muted-foreground">
        {message}. Run <code className="rounded bg-fd-muted px-1 py-0.5">pnpm docs:build</code> to
        regenerate the handbook from <code>docs/</code>.
      </p>
    </div>
  );
}

function MissingPage({ audience }: { audience: Audience }) {
  const other = otherAudience(audience);
  return (
    <div className="mx-auto max-w-2xl space-y-3 p-4 sm:p-10">
      <h1 className="text-2xl font-semibold">This handbook page does not exist</h1>
      <p className="text-sm text-fd-muted-foreground">
        Run <code className="rounded bg-fd-muted px-1 py-0.5">pnpm docs:build</code> to regenerate
        the handbook from <code>docs/</code>.
      </p>
      <p className="text-sm">
        <Link to={SECTION_BASES[audience]} className="underline underline-offset-2">
          {SECTION_TITLES[audience]}
        </Link>
        {" · "}
        <Link to={SECTION_BASES[other]} className="underline underline-offset-2">
          {SECTION_TITLES[other]}
        </Link>
      </p>
    </div>
  );
}
