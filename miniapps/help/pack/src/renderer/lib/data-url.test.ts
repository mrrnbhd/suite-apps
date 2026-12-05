import { afterEach, describe, expect, it } from "vitest";
import { dataUrl } from "./data-url";

const GO_PACK =
  "https://localhost/_capacitor_file_/data/user/0/run.suite.go/files/packs/help/0.1.10/";

function baseAt(href: string): void {
  const base = document.createElement("base");
  base.href = href;
  base.dataset.test = "data-url";
  document.head.prepend(base);
}

afterEach(() => {
  document.querySelector("base[data-test='data-url']")?.remove();
});

describe("a pack data file", () => {
  it("resolves beside the pack entry rather than the host root", () => {
    baseAt(`${GO_PACK}__suite-host.html`);

    expect(dataUrl("docs.json")).toBe(`${GO_PACK}data/docs.json`);
    expect(dataUrl("/data/handbook-search.json")).toBe(`${GO_PACK}data/handbook-search.json`);
    expect(dataUrl("modules/help.json")).toBe(`${GO_PACK}data/modules/help.json`);
    // The old absolute URL asked https://localhost/data/docs.json, which is the
    // host root and 404s on Go.
    expect(new URL(dataUrl("docs.json")).pathname.startsWith("/data/")).toBe(false);
  });

  it("follows Desk's pack origin the same way", () => {
    baseAt("suite-miniapp://container.help/index.html");
    expect(dataUrl("docs.json")).toBe("suite-miniapp://container.help/data/docs.json");
  });
});
