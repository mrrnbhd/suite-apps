import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkMiniappShape } from "./miniapp-shape.mjs";

const SCHEMA = join(
  dirname(dirname(fileURLToPath(import.meta.url))),
  "docs",
  "spec",
  "manifest.schema.json",
);
const roots = [];

function write(path, contents) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** A minimal workspace: one app that declares a miniapp and one that does not. */
function workspace({ miniapp = true, manifest = {}, packageJson = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "suite-miniapp-shape-"));
  roots.push(root);

  write(
    join(root, "miniapps", "budget", "package.json"),
    json({
      name: "@suite/budget",
      version: "0.4.1",
      ...(miniapp ? { suite: { miniapp: true } } : {}),
      ...packageJson,
    }),
  );
  const miniappDir = join(root, "miniapps", "budget", "pack");
  write(
    join(miniappDir, "miniapp.json"),
    json({
      id: "budget",
      name: "Suite Budget",
      version: "0.4.1",
      entry: "index.html",
      contractVersion: 1,
      capabilities: ["documents", "files"],
      ...manifest,
    }),
  );
  write(join(miniappDir, "README.md"), "# Miniapp\n");
  write(join(miniappDir, "vite.config.ts"), "export default {};\n");
  write(join(miniappDir, "src", "prelude.ts"), "export {};\n");
  write(join(miniappDir, "src", "prelude.test.ts"), "// test\n");
  write(
    join(miniappDir, "index.html"),
    '<!doctype html><meta http-equiv="Content-Security-Policy" ' +
      "content=\"default-src 'self'; connect-src 'self'; frame-ancestors 'self'\" />",
  );
  return { root, miniappDir };
}

function check(root) {
  return checkMiniappShape({ root, schemaPath: SCHEMA });
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("the miniapp shape check", () => {
  it("accepts the required minimum and permits extra files", () => {
    const { root, miniappDir } = workspace();
    write(join(miniappDir, "src", "bridge.ts"), "export {};\n");
    write(join(miniappDir, "vitest.config.mts"), "export default {};\n");

    const result = check(root);
    assert.deepEqual(result.problems, []);
    assert.equal(result.ok, true);
    assert.deepEqual(result.miniapps, [{ app: "budget", dir: join("miniapps", "budget", "pack") }]);
  });

  it("refuses a missing required file or directory", () => {
    const { root } = workspace();
    rmSync(join(root, "miniapps", "budget", "pack", "README.md"));
    rmSync(join(root, "miniapps", "budget", "pack", "src"), { recursive: true, force: true });

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some((problem) =>
        problem.endsWith("README.md: missing required miniapp file"),
      ),
    );
    assert.ok(
      result.problems.some((problem) =>
        problem.endsWith("/src: missing required miniapp directory"),
      ),
    );
  });

  it("refuses a manifest version that is not the app version", () => {
    const { root } = workspace({ manifest: { version: "0.1.0" } });

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some((problem) =>
        problem.includes('version "0.1.0" does not match the app version "0.4.1"'),
      ),
    );
  });

  it("reads the version from the miniapp package", () => {
    const { root } = workspace();

    const result = check(root);
    assert.deepEqual(result.problems, []);
    assert.equal(result.ok, true);
  });

  it("refuses a hand-written file list or signature in the source manifest", () => {
    const { root } = workspace({
      manifest: {
        files: [{ path: "index.html", sha256: "a".repeat(64), bytes: 1 }],
        signature: "not-the-build's",
      },
    });

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some((problem) => problem.includes("miniapp.json: files is generated")),
    );
    assert.ok(
      result.problems.some((problem) => problem.includes("miniapp.json: signature is generated")),
    );
  });

  it("refuses a generated directory in the miniapp source", () => {
    for (const generated of ["dist", "node_modules", ".vite"]) {
      const { root, miniappDir } = workspace();
      mkdirSync(join(miniappDir, generated), { recursive: true });

      const result = check(root);
      assert.equal(result.ok, false, generated);
      assert.ok(
        result.problems.some((problem) => problem.includes(`${generated}: generated directory`)),
        generated,
      );
    }
  });

  it("refuses a miniapp without a test", () => {
    const { root, miniappDir } = workspace();
    rmSync(join(miniappDir, "src", "prelude.test.ts"));

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(result.problems.some((problem) => problem.includes(": no miniapp test;")));
  });

  it("refuses a field the schema does not declare, and names it", () => {
    const { root } = workspace({ manifest: { aspirational: true } });

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some((problem) =>
        problem.includes("miniapp.json.aspirational: manifest.schema.json declares no such field"),
      ),
    );
  });

  it("refuses a capability the schema does not define", () => {
    const { root } = workspace({ manifest: { capabilities: ["documents", "telepathy"] } });

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some((problem) =>
        problem.includes('miniapp.json.capabilities[1]: "telepathy" is not a value'),
      ),
    );
  });

  it("refuses a platform whose superapp does not serve the miniapp's capabilities", () => {
    const { root } = workspace({
      manifest: { platforms: ["desktop", "mobile"], capabilities: ["documents", "relay"] },
    });

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some(
        (problem) =>
          problem.includes('platforms "mobile" cannot run') && problem.includes("needs `relay`"),
      ),
      result.problems.join("\n"),
    );
  });

  it("accepts all four miniapp capabilities on the phone now that files is served", () => {
    const { root } = workspace({
      manifest: {
        platforms: ["desktop", "mobile"],
        capabilities: ["documents", "files", "recents", "notifications"],
      },
    });

    const result = check(root);
    assert.deepEqual(result.problems, []);
    assert.equal(result.ok, true);
  });

  it("accepts a kind this tree has no superapp for, and a desktop miniapp that fits", () => {
    const { root } = workspace({
      manifest: { platforms: ["desktop", "tv"], capabilities: ["documents", "files"] },
    });

    const result = check(root);
    assert.deepEqual(result.problems, []);
    assert.equal(result.ok, true);
  });

  it("refuses a mobile miniapp whose entry forbids every ancestor, naming the miniapp and directive", () => {
    const { root, miniappDir } = workspace({ manifest: { platforms: ["mobile"] } });
    write(
      join(miniappDir, "index.html"),
      '<meta http-equiv="Content-Security-Policy" ' +
        "content=\"default-src 'self'; connect-src 'self'; frame-ancestors 'none'\" />",
    );

    const result = check(root);
    assert.equal(result.ok, false);
    assert.ok(
      result.problems.some(
        (problem) =>
          problem.includes("budget declares mobile") &&
          problem.includes("frame-ancestors") &&
          problem.includes("'none'"),
      ),
      result.problems.join("\n"),
    );
  });

  it("accepts a mobile miniapp that allows its own origin or omits the directive", () => {
    const self = workspace({ manifest: { platforms: ["mobile"] } });
    assert.deepEqual(check(self.root).problems, []);

    const absent = workspace({ manifest: { platforms: ["mobile"] } });
    write(
      join(absent.miniappDir, "index.html"),
      '<meta http-equiv="Content-Security-Policy" ' +
        "content=\"default-src 'self'; connect-src 'self'\" />",
    );
    assert.deepEqual(check(absent.root).problems, []);
  });

  it("leaves a desktop miniapp's ancestors alone, because no iframe mounts it", () => {
    const { root, miniappDir } = workspace({ manifest: { platforms: ["desktop"] } });
    write(
      join(miniappDir, "index.html"),
      '<meta http-equiv="Content-Security-Policy" ' +
        "content=\"default-src 'self'; connect-src 'self'; frame-ancestors 'none'\" />",
    );

    assert.deepEqual(check(root).problems, []);
  });

  it("reports an undeclared miniapp instead of enforcing it", () => {
    const { root } = workspace({ miniapp: false });

    const result = check(root);
    assert.equal(result.ok, true);
    assert.deepEqual(result.miniapps, []);
    assert.equal(result.skipped.length, 1);
    assert.equal(result.skipped[0].app, "budget");
    assert.match(result.skipped[0].reason, /not declared packable/u);
  });
});
