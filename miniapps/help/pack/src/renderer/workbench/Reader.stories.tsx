import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { MemoryRouter } from "react-router";
import { expect, within } from "storybook/test";

import type { Audience } from "../lib/handbook-pages";
import { ReaderSurface } from "../handbook/reader-surface";
import { developerTree, handbookTree } from "./fixtures";
import "../styles.css";

/**
 * Help's reader on the workbench.
 *
 * The surface is the same one `DocsSection` renders: the shared `AppShell`, the
 * section search, the page tree and the on-this-page list. Only the data is a
 * fixture, because the compiled handbook pages are generated and not committed.
 * The axe pass and the play test therefore run against the reader's real frame,
 * not a hand-built copy of it.
 */
function Surface({
  audience,
  children,
}: {
  readonly audience: Audience;
  readonly children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const tree = audience === "user" ? handbookTree : developerTree;
  return (
    <MemoryRouter>
      <ReaderSurface
        audience={audience}
        pageTitle={audience === "user" ? "Install, update and remove apps" : "Suite Help"}
        tree={tree}
        pathname={audience === "user" ? "/handbook/install" : "/developer/reference/help-reader"}
        query={query}
        onQueryChange={setQuery}
        results={[]}
        toc={[
          { url: "#keep-the-file", title: "Keep the file", depth: 2 },
          { url: "#share-on-purpose", title: "Share on purpose", depth: 2 },
        ]}
        hosted={null}
        slots={null}
        onMenuAction={() => undefined}
        viewport="desktop"
        navigatorOpen={navigatorOpen}
        onNavigatorOpenChange={setNavigatorOpen}
      >
        {children}
      </ReaderSurface>
    </MemoryRouter>
  );
}

const meta = {
  title: "Miniapps/Help/Reader",
  tags: ["miniapp:help", "layer:surface", "status:ready"],
  parameters: { layout: "fullscreen", ownFrame: true },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The user handbook: the install page with its page tree and search. */
export const Handbook: Story = {
  render: () => (
    <Surface audience="user">
      <article className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="space-y-3 border-b border-fd-border pb-6">
          <p className="text-xs uppercase tracking-widest text-fd-muted-foreground">User handbook</p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Install, update and remove apps
          </h1>
          <p className="text-sm leading-6 text-fd-muted-foreground">
            Suite Desk is the desktop superapp and the way in. Install it once, then add a miniapp
            from its catalogue.
          </p>
        </header>
        <div className="handbook-prose mt-6">
          <h2 id="keep-the-file">Keep the file</h2>
          <p>
            Every document a miniapp opens is a file you own. Nothing is uploaded to an account,
            and the app needs no connection to open it.
          </p>
          <h2 id="share-on-purpose">Share on purpose</h2>
          <p>
            A relay carries sealed frames between devices you invite. It never holds the document
            or its key.
          </p>
        </div>
      </article>
    </Surface>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      canvas.getByRole("heading", { name: "Install, update and remove apps", level: 1 }),
    ).toBeInTheDocument();
    expect(canvas.getByRole("navigation", { name: "Handbook contents" })).toBeInTheDocument();
    expect(canvas.getByRole("textbox", { name: "Search the handbook" })).toBeInTheDocument();
    expect(canvas.getByRole("link", { name: /Switch to the developer documentation/u })).toBeInTheDocument();
  },
};

/** The developer view: the same frame over the other section's pages. */
export const Developer: Story = {
  render: () => (
    <Surface audience="developer">
      <article className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="space-y-3 border-b border-fd-border pb-6">
          <p className="text-xs uppercase tracking-widest text-fd-muted-foreground">
            Developer documentation
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Suite Help</h1>
          <p className="text-sm leading-6 text-fd-muted-foreground">
            The documentation app: the handbook and the developer reference in one offline
            miniapp.
          </p>
        </header>
        <div className="handbook-prose mt-6">
          <h2 id="keep-the-file">What it is</h2>
          <p>
            Suite Help is one Vite and React renderer, built as a signed miniapp and opened by
            Suite Desk or Suite Go.
          </p>
          <h2 id="share-on-purpose">What it carries</h2>
          <p>
            The generated audience index, the search index and the compiled pages ship inside the
            archive, so a person needs no checkout.
          </p>
        </div>
      </article>
    </Surface>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The standalone shell puts the app name in its header and the page keeps its own `<h1>`.
    expect(canvas.getAllByRole("heading", { name: "Suite Help", level: 1 })).not.toHaveLength(0);
    expect(canvas.getByRole("link", { name: /View the user handbook/u })).toBeInTheDocument();
  },
};
