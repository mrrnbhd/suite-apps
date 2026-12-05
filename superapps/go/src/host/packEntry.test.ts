import { describe, expect, it } from "vitest";
import { PACK_BOOTSTRAP_ENTRY, packEntryDocument } from "./packEntry.js";

const entry = `<!doctype html>
<html>
  <head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'" />
    <title>Suite Planner</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./assets/main-abc.js"></script>
  </body>
</html>`;

describe("the Go pack wrapper", () => {
  it("puts the bootstrap before the pack's own script", () => {
    const doc = packEntryDocument(entry, "https://localhost/pack-bootstrap.js", "ctx");
    const bootstrap = doc.indexOf("data-suite-bootstrap");
    const packScript = doc.indexOf("assets/main-abc.js");
    expect(bootstrap).toBeGreaterThan(-1);
    expect(bootstrap).toBeLessThan(packScript);
    expect(doc).toContain('data-suite-context="ctx"');
  });

  it("leaves the pack's own policy and markup alone", () => {
    const doc = packEntryDocument(entry, "https://localhost/pack-bootstrap.js", "ctx");
    expect(doc).toContain(`content="default-src 'self'; script-src 'self'"`);
    expect(doc).toContain('<div id="root"></div>');
  });

  it("is idempotent, so a second mount does not add a second bootstrap", () => {
    const once = packEntryDocument(entry, "https://localhost/pack-bootstrap.js", "ctx");
    expect(packEntryDocument(once, "https://localhost/pack-bootstrap.js", "ctx")).toBe(once);
  });

  it("escapes the URL rather than breaking out of the attribute", () => {
    const doc = packEntryDocument(entry, 'https://localhost/x.js?a="b"&c=<d>', "ctx");
    expect(doc).toContain("&quot;b&quot;");
    expect(doc).toContain("&amp;c=&lt;d&gt;");
  });

  it("falls back to the head, the body, or the end when there is no script", () => {
    const head = packEntryDocument("<html><head></head><body></body></html>", "x.js", "ctx");
    expect(head.indexOf("data-suite-bootstrap")).toBeLessThan(head.indexOf("</head>"));
    const body = packEntryDocument("<html><body></body></html>", "x.js", "ctx");
    expect(body.indexOf("data-suite-bootstrap")).toBeLessThan(body.indexOf("</body>"));
    const loose = packEntryDocument("<div></div>", "x.js", "ctx");
    expect(loose).toContain('src="x.js"');
    expect(loose.endsWith("</script>")).toBe(true);
  });

  it("names a sibling a manifest entry cannot silently occupy", () => {
    expect(PACK_BOOTSTRAP_ENTRY.startsWith("__suite-")).toBe(true);
  });
});
