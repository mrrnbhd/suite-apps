import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { accountFor } from "./library-account.mjs";

function fixture(packages) {
  const root = mkdtempSync(join(tmpdir(), "suite-library-account-"));
  for (const [dir, manifest] of Object.entries(packages)) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, "package.json"), JSON.stringify(manifest));
  }
  return root;
}

describe("shared package suite accounting", () => {
  it("names the prelude for a package it discovers", () => {
    const root = fixture({
      "packages/demo": { name: "@suite/demo", scripts: { test: "vitest run" } },
    });
    try {
      const account = accountFor(root);
      assert.equal(account.ok, true);
      assert.deepEqual(account.rows, [
        {
          dir: "packages/demo",
          package: "@suite/demo",
          runs: { kind: "prelude", where: "library tests" },
        },
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("names the gate row that already runs its own suite", () => {
    const root = fixture({
      "packages/ui": { name: "@suite/ui", scripts: { test: "vitest run --project unit" } },
    });
    try {
      const account = accountFor(root, {
        rowDirs: ["packages/ui"],
        rowPackages: new Map([["@suite/ui", "ui"]]),
      });
      assert.equal(account.ok, true);
      assert.equal(account.rows[0].runs.where, "ui row");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("fails a package with tests that no stage runs", () => {
    const root = fixture({
      "packages/silent": { name: "@suite/silent", scripts: { test: "vitest run" } },
    });
    try {
      const account = accountFor(root, { rowDirs: [], rowPackages: new Map(), discover: () => [] });
      assert.equal(account.ok, false);
      assert.deepEqual(account.unaccounted, ["packages/silent"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("ignores a package with no test script", () => {
    const root = fixture({ "packages/types": { name: "@suite/types", scripts: { build: "tsc" } } });
    try {
      const account = accountFor(root);
      assert.deepEqual(account.rows, []);
      assert.equal(account.ok, true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
