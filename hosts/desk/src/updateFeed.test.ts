import { describe, expect, it } from "vitest";
import {
  compareAppVersions,
  decideUpdate,
  newestSlopUpdate,
  parseChecksum,
  parseSlopReleases,
  type SlopUpdateCandidate,
} from "./updateFeed.js";

const HASH = "a".repeat(64);
const OTHER_HASH = "b".repeat(64);

function installer(version = "0.8.0", name = `Suite-Desk-Slop-Setup-${version}-slop.exe`) {
  return {
    name,
    url: `https://example.test/${name}`,
    browser_download_url: `https://example.test/${name}`,
    size: 42,
  };
}

function release(overrides: Record<string, unknown> = {}) {
  const name = installer().name;
  return {
    tag_name: "suite-slop-2026.12.04-abc1234",
    published_at: "2026-12-04T12:00:00Z",
    draft: false,
    assets: [
      installer(),
      { name: `${name}.sha256`, browser_download_url: `https://example.test/${name}.sha256` },
    ],
    ...overrides,
  };
}

function candidate(overrides: Partial<SlopUpdateCandidate> = {}): SlopUpdateCandidate {
  const installerAsset = installer();
  return {
    tag: "suite-slop-2026.12.04-abc1234",
    revision: "abc1234",
    publishedAt: "2026-12-04T12:00:00Z",
    version: "0.8.0",
    installer: { name: installerAsset.name, url: installerAsset.url, size: installerAsset.size },
    checksum: {
      name: `${installerAsset.name}.sha256`,
      url: "https://example.test/checksum",
      size: 100,
    },
    ...overrides,
  };
}

describe("parseSlopReleases", () => {
  it("keeps a slop release and its revision", () => {
    const releases = parseSlopReleases([release()]);
    expect(releases).toHaveLength(1);
    expect(releases[0]?.revision).toBe("abc1234");
    expect(releases[0]?.assets).toHaveLength(2);
  });

  it("ignores drafts, other channels, malformed dates and non-https assets", () => {
    const releases = parseSlopReleases([
      release({ draft: true }),
      release({ tag_name: "suite-nightly-2026.12.04-abc1234" }),
      release({ published_at: "not a date" }),
      release({
        assets: [{ ...installer(), browser_download_url: "http://example.test/a.exe" }],
      }),
    ]);
    expect(releases).toHaveLength(1);
    expect(releases[0]?.assets).toHaveLength(0);
  });

  it("ignores a non-array feed", () => {
    expect(parseSlopReleases({ message: "rate limited" })).toEqual([]);
  });
});

describe("newestSlopUpdate", () => {
  it("takes the complete installer pair from the newest version", () => {
    const old = release({
      tag_name: "suite-slop-2026.12.03-bbbbbbb",
      published_at: "2026-12-03T12:00:00Z",
      assets: [
        installer("0.7.0"),
        {
          name: "Suite-Desk-Slop-Setup-0.7.0-slop.exe.sha256",
          browser_download_url: "https://example.test/old.sha256",
        },
      ],
    });
    const next = release({
      tag_name: "suite-slop-2026.12.04-abc1234",
      assets: [
        installer("0.8.0"),
        {
          name: "Suite-Desk-Slop-Setup-0.8.0-slop.exe.sha256",
          browser_download_url: "https://example.test/new.sha256",
        },
      ],
    });
    const picked = newestSlopUpdate(parseSlopReleases([old, next]));
    expect(picked?.version).toBe("0.8.0");
    expect(picked?.revision).toBe("abc1234");
  });

  it("uses publication time to break a same-version tie", () => {
    const first = release({
      tag_name: "suite-slop-2026.12.04-aaaaaaa",
      published_at: "2026-12-04T08:00:00Z",
    });
    const second = release({
      tag_name: "suite-slop-2026.12.04-bbbbbbb",
      published_at: "2026-12-04T18:00:00Z",
    });
    expect(newestSlopUpdate(parseSlopReleases([first, second]))?.revision).toBe("bbbbbbb");
  });

  it("refuses a release with no checksum", () => {
    const onlyInstaller = release({ assets: [installer()] });
    expect(newestSlopUpdate(parseSlopReleases([onlyInstaller]))).toBeNull();
  });
});

describe("decideUpdate", () => {
  it("offers a newer version", () => {
    expect(decideUpdate(candidate({ version: "0.9.0" }), { version: "0.8.0" })).toMatchObject({
      available: true,
    });
  });

  it("refuses an older version", () => {
    expect(decideUpdate(candidate({ version: "0.7.0" }), { version: "0.8.0" })).toEqual({
      available: false,
      reason: "not-newer",
    });
  });

  it("offers a same-version build from a newer commit", () => {
    expect(
      decideUpdate(candidate(), {
        version: "0.8.0",
        revision: "feed123",
        builtAt: "2026-12-04T10:00:00Z",
      }),
    ).toMatchObject({ available: true });
  });

  it("refuses the same revision", () => {
    expect(
      decideUpdate(candidate(), {
        version: "0.8.0",
        revision: "abc1234",
        builtAt: "2026-12-04T10:00:00Z",
      }),
    ).toEqual({ available: false, reason: "same-revision" });
  });

  it("refuses a same-revision page even when it was republished", () => {
    expect(
      decideUpdate(candidate({ publishedAt: "2026-12-05T12:00:00Z" }), {
        version: "0.8.0",
        revision: "abc1234",
        builtAt: "2026-12-04T10:00:00Z",
      }),
    ).toEqual({ available: false, reason: "same-revision" });
  });

  it("refuses an older publication of a different revision", () => {
    expect(
      decideUpdate(candidate({ publishedAt: "2026-12-01T12:00:00Z" }), {
        version: "0.8.0",
        revision: "feed123",
        builtAt: "2026-12-04T10:00:00Z",
      }),
    ).toEqual({ available: false, reason: "not-newer" });
  });

  it("refuses an equal version when the build cannot say who it is", () => {
    expect(decideUpdate(candidate(), { version: "0.8.0" })).toEqual({
      available: false,
      reason: "unknown-build",
    });
    expect(decideUpdate(candidate(), { version: "0.8.0", revision: "feed123" })).toEqual({
      available: false,
      reason: "unknown-build",
    });
  });

  it("refuses when the feed has no slop pair", () => {
    expect(decideUpdate(null, { version: "0.8.0" })).toEqual({
      available: false,
      reason: "no-release",
    });
  });
});

describe("compareAppVersions", () => {
  it("orders releases, prereleases and build metadata", () => {
    expect(compareAppVersions("0.9.0", "0.8.9")).toBe(1);
    expect(compareAppVersions("0.8.0", "0.8.0")).toBe(0);
    expect(compareAppVersions("0.8.0-beta.2", "0.8.0-beta.10")).toBe(-1);
    expect(compareAppVersions("0.8.0-beta", "0.8.0")).toBe(-1);
    expect(compareAppVersions("0.8.0+build.9", "0.8.0")).toBe(0);
  });

  it("refuses a non-semver value", () => {
    expect(() => compareAppVersions("v0.8.0", "0.8.0")).toThrow(/Not an app version/u);
  });
});

describe("parseChecksum", () => {
  it("reads the sha256sum form", () => {
    expect(
      parseChecksum(
        `${HASH}  Suite-Desk-Slop-Setup-0.8.0-slop.exe\n`,
        "Suite-Desk-Slop-Setup-0.8.0-slop.exe",
      ),
    ).toEqual({
      ok: true,
      sha256: HASH,
    });
  });

  it("reads a bare hash and the BSD form", () => {
    expect(parseChecksum(HASH.toUpperCase(), "setup.exe")).toEqual({
      ok: true,
      sha256: HASH,
    });
    expect(parseChecksum(`SHA256 (setup.exe) = ${HASH}`, "setup.exe")).toEqual({
      ok: true,
      sha256: HASH,
    });
  });

  it("refuses a sidecar that names another installer", () => {
    expect(parseChecksum(`${HASH}  other.exe`, "setup.exe")).toEqual({
      ok: false,
      message: "The checksum names a different installer.",
    });
  });

  it("refuses an empty or malformed sidecar", () => {
    expect(parseChecksum("", "setup.exe").ok).toBe(false);
    expect(parseChecksum(OTHER_HASH.slice(0, 10), "setup.exe").ok).toBe(false);
  });
});
