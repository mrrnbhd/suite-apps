import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkForSlopUpdate,
  DEFAULT_UPDATE_FEED_URL,
  DEFAULT_UPDATE_PREFERENCES,
  loadUpdatePreferences,
  MAX_UPDATE_INSTALLER_BYTES,
  prepareSlopUpdate,
  saveUpdatePreferences,
  silentInstallerArgs,
  UPDATE_PREFERENCES_FILE,
  updateFeedUrlFor,
  updatesEligible,
} from "./appUpdater.js";
import type { SlopUpdateCandidate } from "./updateFeed.js";

const NAME = "Suite-Desk-Slop-Setup-0.8.0-slop.exe";
const BYTES = new TextEncoder().encode("an unsigned installer");
const HASH = createHash("sha256").update(BYTES).digest("hex");

function candidate(overrides: Partial<SlopUpdateCandidate> = {}): SlopUpdateCandidate {
  return {
    tag: "suite-slop-2026.12.04-abc1234",
    revision: "abc1234",
    publishedAt: "2026-12-04T12:00:00Z",
    version: "0.8.0",
    installer: { name: NAME, url: "https://example.test/installer", size: BYTES.byteLength },
    checksum: { name: `${NAME}.sha256`, url: "https://example.test/checksum", size: 100 },
    ...overrides,
  };
}

function fakeFetch(routes: Record<string, () => Response>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const route = routes[url];
    if (route === undefined) throw new Error(`unexpected fetch ${url}`);
    return route();
  }) as typeof fetch;
}

const temporary: string[] = [];

async function dataRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-updates-"));
  temporary.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("update preferences", () => {
  it("defaults to on and reads back an explicit off", async () => {
    const root = await dataRoot();
    expect(await loadUpdatePreferences(root)).toEqual({
      preferences: DEFAULT_UPDATE_PREFERENCES,
      problem: null,
    });

    await saveUpdatePreferences(root, { version: 1, autoUpdate: false });
    expect(JSON.parse(await readFile(join(root, UPDATE_PREFERENCES_FILE), "utf8"))).toEqual({
      version: 1,
      autoUpdate: false,
    });
    expect(await loadUpdatePreferences(root)).toEqual({
      preferences: { version: 1, autoUpdate: false },
      problem: null,
    });
  });

  it("falls back with a sentence for a malformed file", async () => {
    const root = await dataRoot();
    await writeFile(join(root, UPDATE_PREFERENCES_FILE), "not json");
    const loaded = await loadUpdatePreferences(root);
    expect(loaded.preferences).toEqual(DEFAULT_UPDATE_PREFERENCES);
    expect(loaded.problem).toMatch(/not JSON/u);
  });
});

describe("updatesEligible", () => {
  const base = { platform: "win32" as const, isPackaged: true, channel: "slop" };
  it("admits only a packaged Windows slop build", () => {
    expect(updatesEligible(base)).toBe(true);
    expect(updatesEligible({ ...base, channel: "stable" })).toBe(false);
    expect(updatesEligible({ ...base, channel: "nightly" })).toBe(false);
    expect(updatesEligible({ ...base, isPackaged: false })).toBe(false);
    expect(updatesEligible({ ...base, platform: "linux" })).toBe(false);
  });
});

describe("updateFeedUrlFor", () => {
  it("uses the public release list, an override, or none", () => {
    expect(updateFeedUrlFor({})).toBe(DEFAULT_UPDATE_FEED_URL);
    expect(updateFeedUrlFor({ SUITE_DESK_UPDATE_FEED: "https://example.test/feed" })).toBe(
      "https://example.test/feed",
    );
    expect(updateFeedUrlFor({ SUITE_DESK_UPDATE: "off" })).toBeNull();
  });
});

describe("checkForSlopUpdate", () => {
  it("finds a newer slop release", async () => {
    const feed = [
      {
        tag_name: "suite-slop-2026.12.04-abc1234",
        published_at: "2026-12-04T12:00:00Z",
        assets: [
          { name: NAME, browser_download_url: "https://example.test/installer" },
          { name: `${NAME}.sha256`, browser_download_url: "https://example.test/checksum" },
        ],
      },
    ];
    const result = await checkForSlopUpdate({
      current: { version: "0.7.0" },
      feedUrl: "https://example.test/feed",
      fetchImpl: fakeFetch({ "https://example.test/feed": () => Response.json(feed) }),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.decision).toMatchObject({ available: true });
    }
  });

  it("reports a rate limit as a sentence", async () => {
    const result = await checkForSlopUpdate({
      current: { version: "0.8.0" },
      feedUrl: "https://example.test/feed",
      fetchImpl: fakeFetch({
        "https://example.test/feed": () => new Response("limited", { status: 403 }),
      }),
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toMatch(/request limit/u);
  });

  it("reports an unreachable feed without throwing", async () => {
    const result = await checkForSlopUpdate({
      current: { version: "0.8.0" },
      feedUrl: "https://example.test/feed",
      fetchImpl: (async () => {
        throw new Error("offline");
      }) as typeof fetch,
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toMatch(/could not reach GitHub/u);
  });
});

describe("prepareSlopUpdate", () => {
  it("verifies the checksum and writes the installer", async () => {
    const root = await dataRoot();
    const prepared = await prepareSlopUpdate({
      candidate: candidate(),
      dataRoot: root,
      fetchImpl: fakeFetch({
        "https://example.test/checksum": () => new Response(`${HASH}  ${NAME}\n`),
        "https://example.test/installer": () => new Response(BYTES),
      }),
    });
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.sha256).toBe(HASH);
      expect(new Uint8Array(await readFile(prepared.path))).toEqual(BYTES);
    }
  });

  it("refuses a checksum that names another file", async () => {
    const root = await dataRoot();
    const prepared = await prepareSlopUpdate({
      candidate: candidate(),
      dataRoot: root,
      fetchImpl: fakeFetch({
        "https://example.test/checksum": () => new Response(`${HASH}  other.exe`),
      }),
    });
    expect(prepared).toEqual({
      ok: false,
      message: "The checksum names a different installer.",
    });
  });

  it("refuses a download that does not match the checksum", async () => {
    const root = await dataRoot();
    const prepared = await prepareSlopUpdate({
      candidate: candidate(),
      dataRoot: root,
      fetchImpl: fakeFetch({
        "https://example.test/checksum": () => new Response(`${HASH}  ${NAME}`),
        "https://example.test/installer": () => new Response("tampered"),
      }),
    });
    expect(prepared).toMatchObject({ ok: false });
    if (!prepared.ok) expect(prepared.message).toMatch(/does not match/u);
  });

  it("refuses an installer over the superapp cap", async () => {
    const root = await dataRoot();
    const prepared = await prepareSlopUpdate({
      candidate: candidate(),
      dataRoot: root,
      fetchImpl: fakeFetch({
        "https://example.test/checksum": () => new Response(`${HASH}  ${NAME}`),
        "https://example.test/installer": () =>
          new Response(BYTES, {
            headers: { "content-length": String(MAX_UPDATE_INSTALLER_BYTES + 1) },
          }),
      }),
    });
    expect(prepared).toMatchObject({ ok: false });
    if (!prepared.ok) expect(prepared.message).toMatch(/larger/u);
  });
});

describe("silentInstallerArgs", () => {
  it("runs silently and asks the installer to relaunch", () => {
    expect(silentInstallerArgs()).toEqual(["/S", "--updated", "--force-run"]);
  });
});
