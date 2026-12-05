import { describe, expect, it } from "vitest";
import { dataUrl } from "./data-url";
import { BASE_DATA_FILES, type DataFetch, loadBaseData } from "./explorer-data";
import { docsPageUrl, readExplorerUrl } from "./explorer-routes";

const tree = {
  type: "folder" as const,
  name: "",
  path: "",
  children: [],
};

const mockFetch: DataFetch = async (url) => {
  const body = url.endsWith("tree.json")
    ? tree
    : url.endsWith("modules.json") || url.endsWith("search.json")
      ? []
      : url.endsWith("tours.json")
        ? []
        : {};
  return { ok: true, status: 200, json: async () => body };
};

describe("loadBaseData", () => {
  it("loads the six generated files into one explorer state", async () => {
    const seen: string[] = [];
    const data = await loadBaseData(async (url) => {
      seen.push(url);
      return mockFetch(url);
    });
    expect(seen).toEqual(BASE_DATA_FILES.map((file) => dataUrl(file)));
    expect(data.tree).toEqual(tree);
    expect(data.modules).toEqual([]);
    expect(data.membership).toEqual({});
    expect(data.docs).toEqual([]);
  });

  it("names the file that failed rather than rendering an empty explorer", async () => {
    await expect(
      loadBaseData(async (url) =>
        url.endsWith("search.json")
          ? { ok: false, status: 404, json: async () => ({}) }
          : mockFetch(url),
      ),
    ).rejects.toThrow("/data/search.json returned 404");
  });
});

describe("readExplorerUrl", () => {
  it("accepts the current route names and the old walkthrough alias", () => {
    expect(readExplorerUrl("?view=tours&tour=start&step=2")).toEqual({
      view: "tours",
      node: undefined,
      module: undefined,
      tour: "start",
      step: 2,
      level: undefined,
    });
    expect(readExplorerUrl("?view=walkthroughs&walk=start").view).toBe("tours");
    expect(readExplorerUrl("?view=unknown").view).toBeUndefined();
  });

  it("keeps the file-level view and ignores a non-numeric step", () => {
    expect(readExplorerUrl("?view=browser&node=a.ts&level=file")).toMatchObject({
      view: "browser",
      node: "a.ts",
      level: "file",
    });
    expect(readExplorerUrl("?view=tours&step=two").step).toBeUndefined();
  });
});

describe("docsPageUrl", () => {
  const docs = [
    { path: "docs/README.md", slug: "", audience: "developer" as const },
    {
      path: "docs/developer/how-to/manage-signing-keys.md",
      slug: "developer/how-to/manage-signing-keys",
      audience: "developer" as const,
    },
    {
      path: "docs/handbook/install.md",
      slug: "handbook/install",
      audience: "user" as const,
    },
  ];

  it("opens each page in the section its frontmatter names", () => {
    expect(docsPageUrl(docs, "docs/README.md")).toBe("/developer");
    expect(docsPageUrl(docs, "docs/developer/how-to/manage-signing-keys.md")).toBe(
      "/developer/developer/how-to/manage-signing-keys",
    );
    expect(docsPageUrl(docs, "docs/handbook/install.md")).toBe("/handbook/handbook/install");
  });

  it("does not invent a route for a page outside the index", () => {
    expect(docsPageUrl(docs, "docs/spec/missing.md")).toBeUndefined();
  });
});
