import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isSafeMiniappPath } from "@suite/miniapp/manifest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  discoverMiniapps,
  externalLinkFor,
  miniappAllows,
  miniappOrigin,
  miniappPartition,
  miniappsRootFor,
  miniappUrl,
  resolveMiniappRequest,
  SUPERAPP_CAPABILITIES,
  superappRingsFor,
  tabViewTarget,
} from "./miniapps.js";

const roots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-desk-miniapps-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function writeMiniapp(
  root: string,
  id: string,
  overrides: Record<string, unknown> = {},
): Promise<void> {
  const directory = join(root, id);
  await mkdir(directory, { recursive: true });
  const manifest = {
    format: "suite.miniapp",
    id,
    name: id,
    version: "0.1.0",
    entry: "index.html",
    contractVersion: 1,
    capabilities: ["documents"],
    ...overrides,
  };
  await writeFile(join(directory, "miniapp.json"), JSON.stringify(manifest));
  await writeFile(join(directory, "index.html"), `<!doctype html><title>${id}</title>`);
}

describe("miniapp discovery", () => {
  it("finds valid miniapps and sorts them by name", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "welcome", { name: "Welcome" });
    await writeMiniapp(root, "scratch", { name: "Scratch" });

    const miniapps = discoverMiniapps(root);
    expect(miniapps.map((miniapp) => miniapp.id)).toEqual(["scratch", "welcome"]);
    expect(miniapps[0]?.capabilities).toEqual(["documents"]);
    expect(miniapps[0]?.root).toBe(join(root, "scratch"));
    expect(miniapps[0]?.source).toBe("development");
  });

  // spec: S4.1
  it("keeps an optional capability in the summary so a served service can be used", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "planner", {
      capabilities: ["documents"],
      optionalCapabilities: ["relay"],
    });

    const [miniapp] = discoverMiniapps(root);
    expect(miniapp?.capabilities).toEqual(["documents", "relay"]);
    expect(miniapp === undefined ? false : miniappAllows(miniapp, "relay")).toBe(true);
  });

  it("skips a manifest whose entry does not exist", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "broken", { entry: "missing.html" });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  it("skips an unknown capability instead of widening the grant", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "sneaky", { capabilities: ["documents", "root"] });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  it("does not treat an id with a slash as a miniapp", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "escape", { id: "../escape" });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  it("refuses a miniapp built for a newer contract", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "future", { contractVersion: 99 });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  it("refuses a miniapp that needs a newer superapp", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "future", { minimumSuperappVersion: 99 });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  // spec: S3.11
  it("reads minSuperapp and minimumSuperappVersion as the same effective floor", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "modern", { minSuperapp: 2 });
    await writeMiniapp(root, "legacy", { minimumSuperappVersion: 2 });

    // Both spellings are above superapp 1, and both load at superapp 2.
    expect(discoverMiniapps(root, { superappVersion: 1 })).toEqual([]);
    expect(
      discoverMiniapps(root, { superappVersion: 2 })
        .map((miniapp) => miniapp.id)
        .sort(),
    ).toEqual(["legacy", "modern"]);
  });

  // spec: S3.11
  it("refuses a manifest that carries both spellings of the floor", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "confused", { minSuperapp: 1, minimumSuperappVersion: 1 });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  // spec: S3.11
  it("refuses an unknown ring", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "nightly", { ring: "nightly" });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  // spec: S3.12
  it("refuses a ring the superapp does not offer, naming the miniapp, ring and superapp setting", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "preview", { ring: "preview" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      expect(discoverMiniapps(root)).toEqual([]);
      const messages = warn.mock.calls.map((call) => call.join(" "));
      expect(messages.some((message) => message.includes("preview"))).toBe(true);
      expect(messages.some((message) => message.includes("stable"))).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  // spec: S12.10
  it("keeps stable and adds preview only when the setting names it", () => {
    expect(superappRingsFor(undefined)).toEqual(["stable"]);
    expect(superappRingsFor("stable")).toEqual(["stable"]);
    expect(superappRingsFor("preview")).toEqual(["stable", "preview"]);
    expect(superappRingsFor("preview, beta")).toEqual(["stable", "preview"]);
  });

  // spec: S3.12
  it("offers a preview miniapp only when the superapp's ring setting includes preview", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "preview", { ring: "preview" });

    const miniapps = discoverMiniapps(root, { rings: ["stable", "preview"] });
    expect(miniapps.map((miniapp) => miniapp.id)).toEqual(["preview"]);
    expect(miniapps[0]?.ring).toBe("preview");
  });

  it("refuses a capability the superapp does not serve yet", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "storage", { capabilities: ["documents", "storage"] });
    expect(discoverMiniapps(root)).toEqual([]);
  });

  it("loads commands and keeps the provider declaration", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "commands", {
      capabilities: ["documents", "commands"],
      contributions: {
        commands: [{ id: "commands.run", title: "Run", provider: "commands" }],
        providers: [{ kind: "commands", entry: "commands", scopes: ["global"] }],
      },
    });
    const miniapps = discoverMiniapps(root);
    expect(miniapps).toHaveLength(1);
    expect(miniapps[0]?.contributions?.providers).toEqual([
      { kind: "commands", entry: "commands", scopes: ["global"] },
    ]);
    expect(SUPERAPP_CAPABILITIES).toContain("commands");
  });

  it("loads a miniapp that declares the relay capability", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "relay", { capabilities: ["documents", "relay"] });

    const miniapps = discoverMiniapps(root);
    expect(miniapps).toHaveLength(1);
    expect(miniapps[0]?.capabilities).toEqual(["documents", "relay"]);
    expect(SUPERAPP_CAPABILITIES).toContain("relay");
  });

  it("loads a miniapp that declares the files capability", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "conformance", { capabilities: ["documents", "files"] });

    const miniapps = discoverMiniapps(root);
    expect(miniapps).toHaveLength(1);
    expect(miniapps[0]?.capabilities).toEqual(["documents", "files"]);
  });

  it("loads one miniapp per id when two directories collide", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "first", { id: "duplicate", name: "First" });
    await writeMiniapp(root, "second", { id: "duplicate", name: "Second" });

    const miniapps = discoverMiniapps(root);
    expect(miniapps).toHaveLength(1);
    expect(miniapps[0]?.id).toBe("duplicate");
  });
});

describe("miniapp capabilities", () => {
  it("grants only what the manifest declares", () => {
    expect(miniappAllows({ capabilities: ["documents"] }, "documents")).toBe(true);
    expect(miniappAllows({ capabilities: ["documents"] }, "network")).toBe(false);
    expect(miniappAllows({ capabilities: [] }, "documents")).toBe(false);
  });

  it("hands a link to the OS browser only for a network miniapp", () => {
    expect(externalLinkFor({ capabilities: ["documents"] }, "https://example.com/x")).toBeNull();
    expect(externalLinkFor({ capabilities: ["network"] }, "https://example.com/x")).toBe(
      "https://example.com/x",
    );
    expect(externalLinkFor({ capabilities: ["network"] }, "http://example.com/")).toBe(
      "http://example.com/",
    );
  });

  it("refuses a scheme the OS browser should not be asked to open", () => {
    expect(externalLinkFor({ capabilities: ["network"] }, "javascript:alert(1)")).toBeNull();
    expect(externalLinkFor({ capabilities: ["network"] }, "file:///etc/passwd")).toBeNull();
    expect(externalLinkFor({ capabilities: ["network"] }, "not a url")).toBeNull();
  });
});

describe("tab view target", () => {
  it("loads the installed miniapp's current entry, not the tab's recorded one", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "welcome");
    const miniapps = discoverMiniapps(root);

    const target = tabViewTarget(miniapps, { miniappId: "welcome", entry: "old/index.html" });
    expect(target?.url).toBe("suite-miniapp://default.welcome/index.html");
    expect(target?.miniapp.entry).toBe("index.html");
  });

  it("has no target when the miniapp is no longer installed", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "welcome");
    const miniapps = discoverMiniapps(root);

    expect(tabViewTarget(miniapps, { miniappId: "scratch", entry: "index.html" })).toBeNull();
  });
});

describe("miniapp identity", () => {
  it("puts the default container in the origin, URL and partition", () => {
    expect(miniappOrigin("welcome")).toBe("suite-miniapp://default.welcome");
    expect(miniappUrl("welcome", "index.html")).toBe("suite-miniapp://default.welcome/index.html");
    expect(miniappPartition("welcome")).toBe("persist:default:welcome");
  });

  it("accepts another container id without changing the shape", () => {
    expect(miniappOrigin("welcome", "work")).toBe("suite-miniapp://work.welcome");
    expect(miniappPartition("welcome", "work")).toBe("persist:work:welcome");
  });
});

describe("miniapp request resolution", () => {
  it("serves a file from that miniapp's own root", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "welcome");
    const miniapps = discoverMiniapps(root);

    const request = resolveMiniappRequest("suite-miniapp://default.welcome/index.html", miniapps);
    expect(request?.miniapp.id).toBe("welcome");
    expect(request?.file).toBe(join(root, "welcome", "index.html"));
  });

  it("serves the Budget entry, its prelude and its assets from the miniapp root", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "budget", { capabilities: ["documents", "files"] });
    await mkdir(join(root, "budget", "assets"), { recursive: true });
    await writeFile(join(root, "budget", "prelude.js"), "globalThis.suiteBudget = {};\n");
    await writeFile(join(root, "budget", "assets", "app.js"), "console.log('budget');\n");
    const miniapps = discoverMiniapps(root);

    for (const path of ["index.html", "prelude.js", "assets/app.js"]) {
      const request = resolveMiniappRequest(miniappUrl("budget", path), miniapps);
      expect(request?.miniapp.id).toBe("budget");
      expect(request?.file).toBe(join(root, "budget", ...path.split("/")));
    }

    // The prelude is the miniapp's own script; a request that climbs out of the
    // root never reaches it.
    expect(
      resolveMiniappRequest(miniappUrl("budget", "assets/../../prelude.js"), miniapps),
    ).toBeNull();
  });

  it("serves the Planner entry and its assets from the miniapp root", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "planner", { capabilities: ["documents", "files"] });
    await mkdir(join(root, "planner", "assets"), { recursive: true });
    await writeFile(join(root, "planner", "assets", "app-abc.js"), "console.log('planner');\n");
    const miniapps = discoverMiniapps(root);

    for (const path of ["index.html", "assets/app-abc.js"]) {
      const request = resolveMiniappRequest(miniappUrl("planner", path), miniapps);
      expect(request?.miniapp.id).toBe("planner");
      expect(request?.file).toBe(join(root, "planner", ...path.split("/")));
    }

    // The app bundle is the miniapp's own script; a request that climbs out of the
    // root never reaches it.
    expect(
      resolveMiniappRequest(miniappUrl("planner", "assets/../../index.html"), miniapps),
    ).toBeNull();
  });

  it("serves the Canvas entry and its assets from the miniapp root", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "canvas", { capabilities: ["documents", "files"] });
    await mkdir(join(root, "canvas", "assets"), { recursive: true });
    await writeFile(join(root, "canvas", "assets", "app-abc.js"), "console.log('canvas');\n");
    const miniapps = discoverMiniapps(root);

    for (const path of ["index.html", "assets/app-abc.js"]) {
      const request = resolveMiniappRequest(miniappUrl("canvas", path), miniapps);
      expect(request?.miniapp.id).toBe("canvas");
      expect(request?.file).toBe(join(root, "canvas", ...path.split("/")));
    }

    // The app bundle is the miniapp's own script; a request that climbs out of the
    // root never reaches it.
    expect(
      resolveMiniappRequest(miniappUrl("canvas", "assets/../../index.html"), miniapps),
    ).toBeNull();
  });

  it("refuses a climb before the URL parser can normalise it", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "welcome");
    const miniapps = discoverMiniapps(root);

    expect(resolveMiniappRequest("suite-miniapp://default.welcome/../secret", miniapps)).toBeNull();
    expect(
      resolveMiniappRequest("suite-miniapp://default.welcome/%2e%2e/secret", miniapps),
    ).toBeNull();
  });

  it("refuses an unknown superapp", async () => {
    const root = await temporaryRoot();
    await writeMiniapp(root, "welcome");
    const miniapps = discoverMiniapps(root);

    expect(
      resolveMiniappRequest("suite-miniapp://default.scratch/index.html", miniapps),
    ).toBeNull();
  });
});

describe("miniapp paths", () => {
  it("accepts relative paths with normal segments", () => {
    expect(isSafeMiniappPath("index.html")).toBe(true);
    expect(isSafeMiniappPath("assets/app.js")).toBe(true);
  });

  it("refuses absolute, climbing and control-character paths", () => {
    expect(isSafeMiniappPath("/index.html")).toBe(false);
    expect(isSafeMiniappPath("../index.html")).toBe(false);
    expect(isSafeMiniappPath("a/../../b")).toBe(false);
    expect(isSafeMiniappPath("a\\b")).toBe(false);
    expect(isSafeMiniappPath("a\u0000b")).toBe(false);
  });
});

describe("miniapp root", () => {
  it("keeps development miniapps beside the checkout", () => {
    expect(miniappsRootFor("/repo/superapps/desk")).toBe("/repo/superapps/desk/builtin-miniapps");
  });
});
