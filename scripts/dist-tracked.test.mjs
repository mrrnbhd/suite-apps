import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { checkTrackedDist, isDistPath, trackedDistFiles } from "./dist-tracked.mjs";

const roots = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function index(files) {
  const root = mkdtempSync(join(tmpdir(), "suite-dist-tracked-"));
  roots.push(root);
  spawnSync("git", ["init", "-q"], { cwd: root });
  for (const path of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), "");
  }
  spawnSync("git", ["add", "-A"], { cwd: root });
  return root;
}

describe("the tracked dist check", () => {
  // spec: C4.2 / #630 — no generated file is committed.
  it("recognises build output under any package or service dist directory", () => {
    assert.equal(isDistPath("packages/theme/dist/index.js"), true);
    assert.equal(isDistPath("packages/ui/dist/AppShell.d.ts"), true);
    assert.equal(isDistPath("services/relay/dist/cli.js"), true);
    assert.equal(isDistPath("superapps/desk/dist/main.js"), true);
  });

  it("does not mistake a source path for build output", () => {
    assert.equal(isDistPath("packages/theme/src/index.ts"), false);
    assert.equal(isDistPath("packages/ui/distribution.ts"), false);
    assert.equal(isDistPath("docs/dist/index.md"), true);
  });

  it("passes when the tracked set carries no dist path", () => {
    const result = checkTrackedDist([
      "packages/theme/src/index.ts",
      "services/relay/src/cli.ts",
    ]);
    assert.equal(result.ok, true);
    assert.deepEqual(result.files, []);
  });

  it("fails and names every tracked dist path", () => {
    const result = checkTrackedDist([
      "packages/theme/src/index.ts",
      "packages/theme/dist/index.js",
      "services/relay/dist/cli.js",
    ]);
    assert.equal(result.ok, false);
    assert.deepEqual(result.files, [
      "packages/theme/dist/index.js",
      "services/relay/dist/cli.js",
    ]);
  });

  it("reads the index through git rather than the working tree", () => {
    const root = index(["packages/demo/src/index.ts", "packages/demo/dist/index.js"]);
    assert.deepEqual(trackedDistFiles(root), ["packages/demo/dist/index.js"]);
  });
});
