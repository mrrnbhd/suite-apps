import http from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * `frame-ancestors` is a response-header directive.
 *
 * Suite Go mounts a pack in a same-origin iframe, so the directive has to allow `'self'` there.
 * This proves the browser behavior the pack shape check relies on: the same origin is refused
 * when the header says `'none'`, and loaded when it says `'self'`. It also records the measured
 * caveat that makes a `<meta>` copy of the directive useless: Chromium ignores `frame-ancestors`
 * in a meta element, so a pack cannot deliver this rule from its own HTML.
 *
 * Playwright is `@suite/ui`'s browser dependency because the story suite already uses it. The
 * server is local and ephemeral; the browser is headless.
 */

const children = {
  blocked: {
    header: "frame-ancestors 'none'",
    body: "child-blocked",
  },
  allowed: {
    header: "frame-ancestors 'self'",
    body: "child-allowed",
  },
  meta: {
    header: null,
    body: "child-meta",
  },
} as const;

type Child = keyof typeof children;

let browser: Browser;
let server: http.Server;
let base: string;
const beacons: string[] = [];

beforeAll(async () => {
  server = http.createServer((request, reply) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/beacon") {
      beacons.push(url.searchParams.get("child") ?? "");
      reply.end("seen");
      return;
    }
    if (url.pathname === "/parent") {
      reply.setHeader("content-type", "text/html");
      reply.end(
        `<!doctype html><title>parent</title><iframe src="/${url.searchParams.get("child")}"></iframe>`,
      );
      return;
    }
    const child = (url.pathname.slice(1) || "blocked") as Child;
    const spec = children[child];
    reply.setHeader("content-type", "text/html");
    if (spec.header !== null) reply.setHeader("content-security-policy", spec.header);
    reply.end(
      `<!doctype html><title>${child}</title><p id="marker">${spec.body}</p>` +
        `<script>fetch("/beacon?child=${child}")</script>`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch({ headless: true });
});

afterAll(async () => {
  await browser?.close();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
});

async function open(child: Child): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(`${base}/parent?child=${child}`);
  return page;
}

/** Wait for the frame's own document, or for the blocked frame to time out. */
async function frameAt(page: Page, child: Child) {
  await expect
    .poll(() => page.frames().find((frame) => frame.url().endsWith(`/${child}`)) !== undefined, {
      timeout: 2_000,
    })
    .toBe(true);
  return page.frames().find((frame) => frame.url().endsWith(`/${child}`));
}

describe("a same-origin iframe under frame-ancestors", () => {
  it("is blocked when the response header says 'none'", async () => {
    const page = await open("blocked");
    // The browser commits an error document instead of the child; its script never runs.
    await expect.poll(() => page.frames().length, { timeout: 2_000 }).toBe(2);
    await expect
      .poll(() => page.frames().some((frame) => frame.url().endsWith("/blocked")))
      .toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(beacons).not.toContain("blocked");
    await page.close();
  });

  it("is loaded when the response header says 'self'", async () => {
    const page = await open("allowed");
    const frame = await frameAt(page, "allowed");
    expect(frame).toBeDefined();
    expect(await frame?.locator("#marker").textContent()).toBe("child-allowed");
    await expect.poll(() => beacons).toContain("allowed");
    await page.close();
  });

  it("ignores the directive when the child carries it in a meta element", async () => {
    // Measured in Chromium, and in the Android WebView 133 on the ATD image: the child loads.
    // A pack cannot block its own iframe from its HTML, which is why the shape check refuses
    // the declaration instead of trusting it to run.
    const page = await open("meta");
    const frame = await frameAt(page, "meta");
    expect(frame).toBeDefined();
    expect(await frame?.locator("#marker").textContent()).toBe("child-meta");
    await page.close();
  });
});
