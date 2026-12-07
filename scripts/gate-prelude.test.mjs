import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  copyPrelude,
  PRELUDE_KIND,
  preludeDirs,
  readPrelude,
  stagePrelude,
} from "./lib/prelude.mjs";

const roots = [];
const COMMIT = "a".repeat(40);
const OTHER = "b".repeat(40);

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "suite-prelude-"));
  roots.push(root);
  mkdirSync(root, { recursive: true });
  return root;
}

function builtPackage(root, name, file = "index.js") {
  const dist = join(root, "packages", name, "dist");
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, file), `export const ${name.replaceAll("-", "_")} = true;\n`);
  return `packages/${name}`;
}

describe("the prelude artifact", () => {
  it("stages every built dist with a manifest naming the commit", () => {
    const root = workspace();
    builtPackage(root, "alpha");
    builtPackage(root, "zeta");

    assert.deepEqual(preludeDirs(root), ["packages/alpha", "packages/zeta"]);
    mkdirSync(join(root, "packages", "unbuilt"));

    const target = join(root, ".dev", "prelude");
    const manifest = stagePrelude(root, target, { commit: COMMIT });

    assert.equal(manifest.kind, PRELUDE_KIND);
    assert.equal(manifest.commit, COMMIT);
    assert.deepEqual(manifest.dirs, ["packages/alpha", "packages/zeta"]);
    assert.deepEqual(readdirSync(target).sort(), ["packages", "prelude.json"]);
    assert.equal(
      readFileSync(join(target, "packages", "alpha", "dist", "index.js"), "utf8"),
      "export const alpha = true;\n",
    );
  });

  it("reads back a prelude that names the same commit", () => {
    const root = workspace();
    builtPackage(root, "alpha");
    const target = join(root, ".dev", "prelude");
    stagePrelude(root, target, { commit: COMMIT });

    const read = readPrelude(target, { commit: COMMIT });
    assert.equal(read.ok, true);
    assert.deepEqual(read.manifest.dirs, ["packages/alpha"]);
  });

  it("refuses another commit instead of proving the wrong tree", () => {
    const root = workspace();
    builtPackage(root, "alpha");
    const target = join(root, ".dev", "prelude");
    stagePrelude(root, target, { commit: COMMIT });

    const read = readPrelude(target, { commit: OTHER });
    assert.equal(read.ok, false);
    assert.match(read.reason, /proves aaaaaaa, not bbbbbbb/u);
  });

  it("refuses a missing manifest", () => {
    const read = readPrelude(join(workspace(), "nothing"), { commit: COMMIT });
    assert.equal(read.ok, false);
    assert.match(read.reason, /no prelude manifest/u);
  });

  it("refuses an artifact that lost a dist", () => {
    const root = workspace();
    builtPackage(root, "alpha");
    const target = join(root, ".dev", "prelude");
    stagePrelude(root, target, { commit: COMMIT });
    rmSync(join(target, "packages", "alpha", "dist"), { recursive: true, force: true });

    const read = readPrelude(target, { commit: COMMIT });
    assert.equal(read.ok, false);
    assert.match(read.reason, /is missing packages\/alpha/u);
  });

  it("copies the verified dist over the workdir's stale output", () => {
    const root = workspace();
    builtPackage(root, "alpha", "index.js");
    const target = join(root, ".dev", "prelude");
    const manifest = stagePrelude(root, target, { commit: COMMIT });

    const workdir = workspace();
    const stale = join(workdir, "packages", "alpha", "dist");
    mkdirSync(stale, { recursive: true });
    writeFileSync(join(stale, "stale.js"), "old\n");

    copyPrelude(workdir, target, manifest.dirs);

    assert.deepEqual(readdirSync(stale), ["index.js"]);
  });
});
