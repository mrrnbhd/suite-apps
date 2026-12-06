import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ReactRouterProvider } from "fumadocs-core/framework/react-router";
import { StrictMode } from "react";
import { HashRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";
import { sources } from "@/lib/source";

/**
 * The handbook pages travel inside the pack, in two sections.
 *
 * `pnpm --dir miniapps/help sync` writes `.generated/docs`, and `fumadocs-mdx/vite`
 * compiles every page into the bundle; this is the test that the archive has
 * pages, not only a generated index. The generated audience index says
 * which page opens where, so the stub below is the smallest one that proves the
 * split: one developer page, one user page and the developer root.
 */
const docsIndex = {
  version: 1,
  pages: [
    { path: "docs/README.md", slug: "", audience: "developer" },
    { path: "docs/developer/README.md", slug: "developer", audience: "developer" },
    {
      path: "docs/developer/reference/miniapp-authoring.md",
      slug: "reference/miniapp-authoring",
      audience: "developer",
    },
    {
      path: "docs/handbook/install.md",
      slug: "install",
      audience: "user",
    },
  ],
};

function json(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

function stubFetch(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
      if (url.endsWith("/data/docs.json")) return json(docsIndex);
      if (url.endsWith("/data/handbook-search.json")) return json([]);
      return { ok: false, status: 404, json: async () => null } as Response;
    }),
  );
}

function stubViewport(width: number): void {
  vi.stubGlobal("matchMedia", (query: string) => {
    const minimum = Number(query.match(/min-width:\s*(\d+)px/u)?.[1] ?? 0);
    return {
      matches: width >= minimum,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    };
  });
}

function renderAt(hash: string) {
  window.history.replaceState(null, "", hash);
  stubFetch();
  render(
    <StrictMode>
      <HashRouter>
        <ReactRouterProvider>
          <App />
        </ReactRouterProvider>
      </HashRouter>
    </StrictMode>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "#/handbook");
});

describe("Help's bundled handbook", () => {
  it("keeps both sections over one generated tree", () => {
    expect(sources.developer.getPageTree().children.length).toBeGreaterThan(0);

    const developer = sources.developer.getPage(["developer", "reference", "miniapp-authoring"]);
    expect(developer?.data.title).toBe("Miniapp authoring");
    expect(developer?.data.body).toBeTruthy();

    const user = sources.user.getPage(["handbook", "install"]);
    expect(user?.data.title).toBe("Install, update and remove apps");
  });

  it("renders a developer page with the way back to the handbook", async () => {
    renderAt("#/developer/reference/miniapp-authoring");

    expect(
      await screen.findByRole("heading", { name: "Miniapp authoring", level: 1 }),
    ).toBeTruthy();
    // The reader's own navigator is present, so the page did not fall through to a missing route.
    expect(screen.getByRole("navigation", { name: "Handbook contents" })).toBeTruthy();

    fireEvent.click(screen.getByRole("link", { name: /View the user handbook/u }));
    await waitFor(() => expect(window.location.hash).toBe("#/handbook"));
  });

  it("opens the section root on the docs root page, not the section's own README", async () => {
    renderAt("#/developer");

    // `docs/README.md` is the root page for the developer section; `docs/developer/README.md`
    // is a different page at the same near-empty slug. Before the fix the section README won,
    // so the real root was unreachable and its title appeared here instead.
    expect(await screen.findByRole("heading", { name: "Documentation", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Developer documentation", level: 1 })).toBeNull();
  });

  it("opens a handbook page at its section route, without repeating the docs folder", async () => {
    renderAt("#/handbook/install");

    expect(
      await screen.findByRole("heading", { name: "Install, update and remove apps", level: 1 }),
    ).toBeTruthy();
    expect(window.location.hash).toBe("#/handbook/install");
  });

  it("opens the user handbook by default and offers the developer documentation", async () => {
    renderAt("#/handbook");

    expect(await screen.findByRole("heading", { name: "User handbook", level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: /Switch to the developer documentation/u }));
    await waitFor(() => expect(window.location.hash).toBe("#/developer"));
  });

  it("takes a handbook link to the section the page belongs to", async () => {
    renderAt("#/handbook/reference/miniapp-authoring");

    await waitFor(() =>
      expect(window.location.hash).toBe("#/developer/reference/miniapp-authoring"),
    );
    expect(
      await screen.findByRole("heading", { name: "Miniapp authoring", level: 1 }),
    ).toBeTruthy();
  });

  it("still follows a link that repeats the docs folder", async () => {
    renderAt("#/handbook/developer/reference/miniapp-authoring");

    await waitFor(() =>
      expect(window.location.hash).toBe("#/developer/reference/miniapp-authoring"),
    );
    expect(
      await screen.findByRole("heading", { name: "Miniapp authoring", level: 1 }),
    ).toBeTruthy();
  });
});

describe("the handbook's navigator across widths", () => {
  it("gives a tablet the shared drawer and closes it when a page is chosen", async () => {
    stubViewport(834);
    renderAt("#/developer/reference/miniapp-authoring");

    expect(
      await screen.findByRole("heading", { name: "Miniapp authoring", level: 1 }),
    ).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Handbook contents" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open handbook contents" }));

    const drawer = await screen.findByRole("dialog", { name: "Handbook contents" });
    expect(within(drawer).getByRole("textbox", { name: "Search the handbook" })).toBeTruthy();

    fireEvent.click(within(drawer).getByRole("link", { name: "Miniapp authoring" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Handbook contents" })).toBeNull(),
    );
  });

  it("keeps Help's own drawer at phone width", async () => {
    stubViewport(390);
    renderAt("#/developer/reference/miniapp-authoring");

    expect(
      await screen.findByRole("heading", { name: "Miniapp authoring", level: 1 }),
    ).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Handbook contents" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Toggle handbook navigator" }));

    const drawer = await screen.findByRole("dialog", { name: "Handbook contents" });
    fireEvent.click(within(drawer).getByRole("button", { name: "Close handbook navigator" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Handbook contents" })).toBeNull(),
    );
  });
});
