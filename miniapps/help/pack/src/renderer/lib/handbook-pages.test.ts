import type { Node } from "fumadocs-core/page-tree";
import { describe, expect, it } from "vitest";
import {
  docsPageUrl,
  sectionRouteForUrl,
  withSectionRoutes,
  type DocsPage,
} from "./handbook-pages";

/**
 * The reader's route form.
 *
 * The generated page tree lives under `docs/`, so its URLs repeat the section's
 * own folder. The reader links to the section route instead; this is the one
 * place that decides where the folder is dropped.
 */
describe("sectionRouteForUrl", () => {
  it("drops the repeated section folder from a page route", () => {
    expect(sectionRouteForUrl("user", "/handbook/handbook/install")).toBe("/handbook/install");
    expect(sectionRouteForUrl("developer", "/developer/developer/reference/help-reader")).toBe(
      "/developer/reference/help-reader",
    );
  });

  it("leaves the folder index and the other docs folders alone", () => {
    expect(sectionRouteForUrl("user", "/handbook/handbook")).toBe("/handbook/handbook");
    expect(sectionRouteForUrl("developer", "/developer/spec/README")).toBe(
      "/developer/spec/README",
    );
  });
});

describe("withSectionRoutes", () => {
  it("rewrites the pages and folder indexes in a tree", () => {
    const tree: Node[] = [
      {
        type: "folder",
        name: "Start here",
        index: { type: "page", name: "Handbook", url: "/handbook/handbook" },
        children: [
          { type: "page", name: "Install", url: "/handbook/handbook/install" },
        ],
      },
    ];
    const routes = withSectionRoutes(tree, "user");
    expect(routes).toEqual([
      {
        type: "folder",
        name: "Start here",
        index: { type: "page", name: "Handbook", url: "/handbook/handbook" },
        children: [{ type: "page", name: "Install", url: "/handbook/install" }],
      },
    ]);
  });
});

describe("docsPageUrl", () => {
  it("resolves a handbook page to one section prefix, not two", () => {
    const docs: DocsPage[] = [
      { path: "docs/handbook/install.md", slug: "install", audience: "user" },
    ];
    expect(docsPageUrl(docs, "docs/handbook/install.md")).toBe("/handbook/install");
  });
});
