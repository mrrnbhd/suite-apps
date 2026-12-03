import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { discoverLibrarySuites } from "./lib/librarySuites.mjs";

const roots = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "suite-library-suites-"));
  roots.push(root);
  return root;
}

function packageAt(root, name, scripts) {
  const dir = join(root, "packages", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    `${JSON.stringify({ name: `@suite/${name}`, scripts }, null, 2)}\n`,
  );
}

describe("the prelude's library suites", () => {
  it("names every shared package with a test script and skips a gate row", () => {
    const root = workspace();
    packageAt(root, "alpha", { test: "vitest run" });
    packageAt(root, "beta", { build: "tsc" });
    packageAt(root, "ui", { test: "vitest run" });

    assert.deepEqual(discoverLibrarySuites(root, { skipDirs: ["packages/ui"] }), [
      { dir: "packages/alpha", package: "@suite/alpha" },
    ]);
  });

  it("sorts by package name so the gate's report is stable", () => {
    const root = workspace();
    packageAt(root, "zeta", { test: "vitest run" });
    packageAt(root, "alpha", { test: "vitest run" });

    assert.deepEqual(
      discoverLibrarySuites(root).map((suite) => suite.package),
      ["@suite/alpha", "@suite/zeta"],
    );
  });

  it("returns none when there is no packages directory", () => {
    assert.deepEqual(discoverLibrarySuites(workspace()), []);
  });
});
