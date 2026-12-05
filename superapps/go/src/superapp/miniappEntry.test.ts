import { describe, expect, it } from "vitest";
import { MINIAPP_BOOTSTRAP_ENTRY, miniappEntryDocument } from "./miniappEntry.js";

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

describe("the Go miniapp wrapper", () => {
  it("puts the bootstrap before the miniapp's own script", () => {
    const doc = miniappEntryDocument(entry, "https://localhost/miniapp-bootstrap.js", "ctx");
    const bootstrap = doc.indexOf("data-suite-bootstrap");
    const miniappScript = doc.indexOf("assets/main-abc.js");
    expect(bootstrap).toBeGreaterThan(-1);
    expect(bootstrap).toBeLessThan(miniappScript);
    expect(doc).toContain('data-suite-context="ctx"');
  });

  it("leaves the miniapp's own policy and markup alone", () => {
    const doc = miniappEntryDocument(entry, "https://localhost/miniapp-bootstrap.js", "ctx");
    expect(doc).toContain(`content="default-src 'self'; script-src 'self'"`);
    expect(doc).toContain('<div id="root"></div>');
  });

  it("is idempotent, so a second mount does not add a second bootstrap", () => {
    const once = miniappEntryDocument(entry, "https://localhost/miniapp-bootstrap.js", "ctx");
    expect(miniappEntryDocument(once, "https://localhost/miniapp-bootstrap.js", "ctx")).toBe(once);
  });

  it("escapes the URL rather than breaking out of the attribute", () => {
    const doc = miniappEntryDocument(entry, 'https://localhost/x.js?a="b"&c=<d>', "ctx");
    expect(doc).toContain("&quot;b&quot;");
    expect(doc).toContain("&amp;c=&lt;d&gt;");
  });

  it("falls back to the head, the body, or the end when there is no script", () => {
    const head = miniappEntryDocument("<html><head></head><body></body></html>", "x.js", "ctx");
    expect(head.indexOf("data-suite-bootstrap")).toBeLessThan(head.indexOf("</head>"));
    const body = miniappEntryDocument("<html><body></body></html>", "x.js", "ctx");
    expect(body.indexOf("data-suite-bootstrap")).toBeLessThan(body.indexOf("</body>"));
    const loose = miniappEntryDocument("<div></div>", "x.js", "ctx");
    expect(loose).toContain('src="x.js"');
    expect(loose.endsWith("</script>")).toBe(true);
  });

  it("names a sibling a manifest entry cannot silently occupy", () => {
    expect(MINIAPP_BOOTSTRAP_ENTRY.startsWith("__suite-")).toBe(true);
  });
});
