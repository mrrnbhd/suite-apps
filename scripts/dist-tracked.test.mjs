import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { checkDist, localSpecifiers, resolveLocalFile } from "./dist-tracked.mjs";

const roots = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "suite-dist-tracked-"));
  roots.push(root);
  return root;
}

function moduleAt(root, path, source) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), source);
}

describe("the tracked dist check", () => {
  // spec: C4.2 — a tracked entry that names a local module must carry it.
  it("fails a tracked index whose local import is absent", () => {
    const root = workspace();
    moduleAt(
      root,
      "packages/demo/dist/index.js",
      'export { drawer } from "./Drawer.js";\n',
    );

    const result = checkDist({
      root,
      tracked: new Set(["packages/demo/dist/index.js"]),
    });

    assert.equal(result.ok, false);
    assert.deepEqual(result.issues, [
      {
        file: "packages/demo/dist/index.js",
        specifier: "./Drawer.js",
        reason: "missing import",
      },
    ]);
  });

  // spec: C4.2 — the whole set is what a fresh export contains.
  it("passes a tracked index whose local imports are all tracked", () => {
    const root = workspace();
    moduleAt(
      root,
      "packages/demo/dist/index.js",
      'export { drawer } from "./Drawer.js";\n',
    );
    moduleAt(root, "packages/demo/dist/Drawer.js", "export const drawer = 1;\n");

    const result = checkDist({
      root,
      tracked: new Set([
        "packages/demo/dist/index.js",
        "packages/demo/dist/Drawer.js",
      ]),
    });

    assert.equal(result.ok, true);
    assert.equal(result.checked, 2);
  });

  // spec: C4.2 — an ignored file on disk is still invisible to a clean checkout.
  it("fails when the import exists but the commit does not track it", () => {
    const root = workspace();
    moduleAt(
      root,
      "packages/demo/dist/index.js",
      'export { drawer } from "./Drawer.js";\n',
    );
    moduleAt(root, "packages/demo/dist/Drawer.js", "export const drawer = 1;\n");

    const result = checkDist({
      root,
      tracked: new Set(["packages/demo/dist/index.js"]),
    });

    assert.equal(result.ok, false);
    assert.equal(result.issues[0]?.reason, "untracked import");
  });

  it("reads static and dynamic local specifiers and skips bare ones", () => {
    const source =
      'import { a } from "./a.js";\n' +
      'export { b } from "../b.js";\n' +
      'import("./lazy.js");\n' +
      'import "react";\n';

    assert.deepEqual(localSpecifiers(source), ["./a.js", "../b.js", "./lazy.js"]);
  });

  it("resolves an extensionless local import to the built module", () => {
    const root = workspace();
    moduleAt(root, "packages/demo/dist/index.js", "");
    moduleAt(root, "packages/demo/dist/part.js", "");

    assert.equal(
      resolveLocalFile(join(root, "packages/demo/dist/index.js"), "./part"),
      join(root, "packages/demo/dist/part.js"),
    );
    assert.equal(
      resolveLocalFile(join(root, "packages/demo/dist/index.js"), "./gone"),
      null,
    );
  });
});
