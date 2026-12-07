/**
 * Affected selection: the map that lets a pull request skip a row must not be
 * able to skip the wrong one.
 *
 * The synthetic graph covers the rules; the last block reads this repository so
 * a new workspace package cannot join the gate and be invisible to CI.
 *
 * spec: C4.1 C4.2 C4.3
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  computeAffected,
  dependentClosure,
  expandPattern,
  isDocPath,
  isSpecPath,
  projectFor,
  readProjects,
  workspacePatterns,
} from "./affected.mjs";
import { PIPELINE } from "./lib/pipeline.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const PROJECTS = [
  { name: "@suite/ui", dir: "packages/ui", dependencies: [] },
  { name: "@suite/miniapp", dir: "packages/miniapp", dependencies: [] },
  { name: "@suite/canvas", dir: "miniapps/canvas", dependencies: ["@suite/ui", "@suite/miniapp"] },
  { name: "@suite/desk", dir: "superapps/desk", dependencies: ["@suite/ui"] },
  { name: "@suite/budget", dir: "miniapps/budget", dependencies: ["@suite/ui"] },
];

const ROWS = [
  { repo: "desk", package: "@suite/desk" },
  { repo: "canvas", package: "@suite/canvas" },
  { repo: "budget", package: "@suite/budget" },
];

function affected(paths) {
  return computeAffected({ paths, projects: PROJECTS, rows: ROWS });
}

function repos(result) {
  return result.rows.map((row) => row.repo);
}

describe("affected selection", () => {
  it("selects the app that owns the file and nobody else", () => {
    const result = affected(["miniapps/canvas/src/board.tsx"]);
    assert.deepEqual(repos(result), ["canvas"]);
    assert.equal(result.docsOnly, false);
    assert.equal(result.global, false);
    assert.equal(result.e2e, false);
  });

  it("walks a shared package to every consumer that depends on it", () => {
    const result = affected(["packages/ui/src/button.tsx"]);
    assert.deepEqual(repos(result), ["desk", "canvas", "budget"]);
    assert.equal(result.e2e, false, "no row carries an e2e suite");
  });

  it("includes a dependent reached through another dependent", () => {
    const closure = dependentClosure(PROJECTS, ["@suite/miniapp"]);
    assert.ok(closure.has("@suite/canvas"));
    assert.ok(
      !closure.has("@suite/budget"),
      "Budget's miniapp does not consume contracts in this graph",
    );
  });

  it("sends a docs-only change to no app row", () => {
    const result = affected(["docs/operate/status.md", "superapps/desk/docs/reference/foo.md"]);
    assert.deepEqual(repos(result), []);
    assert.equal(result.docsOnly, true);
    assert.equal(result.spec, false);
    assert.equal(result.e2e, false);
  });

  it("treats the spec corpus as docs plus the spec check", () => {
    const result = affected(["docs/spec/manifest.schema.json", "docs/spec/superapp.md"]);
    assert.deepEqual(repos(result), []);
    assert.equal(result.docsOnly, true);
    assert.equal(result.spec, true);
  });

  it("runs everything for a path outside every project", () => {
    const result = affected([".github/workflows/ci.yml"]);
    assert.deepEqual(repos(result), ["desk", "canvas", "budget"]);
    assert.equal(result.global, true);
    assert.equal(result.docsOnly, false);
    assert.equal(
      result.e2e,
      false,
      "a workflow change selects all rows but is not itself an app change",
    );
  });

  it("flags a workflow change for the actionlint step", () => {
    assert.equal(affected([".github/workflows/ci.yml"]).workflows, true);
    assert.equal(
      affected([".github/actions/setup/action.yml"]).workflows,
      true,
      "a local composite action carries the same uses: pins",
    );
    assert.equal(affected(["superapps/desk/src/main.ts"]).workflows, false);
    assert.equal(affected(["docs/operate/status.md"]).workflows, false);
  });

  it("maps a folded private package to its owning app", () => {
    const result = affected(["miniapps/budget/pack/src/core/a.ts"]);
    assert.deepEqual(repos(result), ["budget"]);
    assert.equal(result.global, false);
  });

  it("uses the longest matching project directory", () => {
    assert.equal(projectFor("miniapps/canvas/src/graph/a.ts", PROJECTS).name, "@suite/canvas");
    assert.equal(projectFor("miniapps/budget/src/a.ts", PROJECTS).name, "@suite/budget");
  });

  it("maps miniapp source to its own gate row", () => {
    const result = affected(["miniapps/budget/pack/src/bridge.ts"]);
    assert.deepEqual(repos(result), ["budget"]);
    assert.equal(result.global, false);
  });

  it("classifies paths", () => {
    assert.equal(isDocPath("docs/modules/canvas.mdx"), true);
    assert.equal(isDocPath("superapps/desk/docs/index.md"), true);
    assert.equal(isDocPath("RELEASES.md"), true);
    assert.equal(isDocPath("miniapps/canvas/src/index.ts"), false);
    assert.equal(isSpecPath("docs/spec/fixtures.json"), true);
    assert.equal(isSpecPath("scripts/spec.test.mjs"), true);
    assert.equal(isSpecPath("docs/operate/status.md"), false);
  });
});

describe("workspace reading", () => {
  it("reads the real workspace patterns", () => {
    const patterns = workspacePatterns(ROOT);
    assert.ok(patterns.includes("superapps/*"), "superapps/* is declared");
    assert.ok(patterns.includes("miniapps/*"), "miniapps/* is declared");
    assert.ok(patterns.includes("packages/*"), "packages/* is declared");
    assert.ok(!patterns.includes("miniapps/*/packages/*"), "no miniapp keeps a nested package");
    assert.ok(!patterns.includes("superapps/*/packages/*"), "no superapp keeps a nested package");
  });

  it("expands a pattern to project directories", () => {
    const dirs = expandPattern(ROOT, "superapps/*");
    assert.ok(dirs.includes("superapps/desk"));
    assert.ok(dirs.includes("superapps/go"));
  });

  it("keeps every gate row in the workspace graph", () => {
    const projects = readProjects(ROOT);
    const names = new Set(projects.map((project) => project.name));
    for (const row of PIPELINE) {
      assert.ok(names.has(row.package), `${row.package} is a workspace project`);
      assert.ok(existsSync(join(ROOT, row.dir, "package.json")), `${row.dir} exists`);
      if (row.miniapp !== undefined) {
        assert.ok(names.has(row.miniapp), `${row.miniapp} is a workspace project`);
      }
    }
  });

  it("maps a real app file to its gate row", () => {
    const projects = readProjects(ROOT);
    const result = computeAffected({
      paths: ["superapps/desk/src/main.ts"],
      projects,
      rows: PIPELINE,
    });
    assert.deepEqual(
      result.rows.map((row) => row.repo),
      ["desk"],
    );
    // Desk marks an e2e suite, so its change pulls the browser proof in.
    assert.equal(result.e2e, true);
  });

  it("leaves e2e off for a row that does not mark one", () => {
    const projects = readProjects(ROOT);
    const result = computeAffected({
      paths: ["miniapps/chat/pack/src/schema.ts"],
      projects,
      rows: PIPELINE,
    });
    assert.equal(result.e2e, false);
  });

  it("pulls e2e in when a shared package reaches a marked row", () => {
    const projects = readProjects(ROOT);
    const result = computeAffected({
      paths: ["packages/theme/src/index.ts"],
      projects,
      rows: PIPELINE,
    });
    assert.ok(result.rows.some((row) => row.repo === "desk"));
    assert.equal(result.e2e, true);
  });

  it("runs every marked e2e suite when the change is global", () => {
    const projects = readProjects(ROOT);
    const result = computeAffected({
      paths: ["scripts/gate.mjs"],
      projects,
      rows: PIPELINE,
    });
    assert.equal(result.e2e, true);
    assert.ok(result.rows.some((row) => row.repo === "desk"));
  });

  it("runs e2e only for a row that marks one", () => {
    const result = computeAffected({
      paths: ["superapps/desk/src/main.ts"],
      projects: PROJECTS,
      rows: [{ repo: "desk", package: "@suite/desk", e2e: true }],
    });
    assert.equal(result.e2e, true);
  });

  it("maps a real shared package to its consumers", () => {
    const projects = readProjects(ROOT);
    const result = computeAffected({
      paths: ["superapps/desk/src/desktop/index.ts"],
      projects,
      rows: PIPELINE,
    });
    const selected = new Set(result.rows.map((row) => row.repo));
    assert.ok(selected.size >= 1, "a shared Electron policy package reaches its consumers");
    assert.equal(result.global, false);
    assert.deepEqual(
      result.proofRows.map((row) => row.repo),
      ["desk"],
    );
  });

  it("selects only the affected desktop app for proofRows", () => {
    const projects = readProjects(ROOT);
    const canvasOnly = computeAffected({
      paths: ["miniapps/canvas/src/main.tsx"],
      projects,
      rows: PIPELINE,
    });
    assert.deepEqual(canvasOnly.proofRows, []);

    const deskOnly = computeAffected({
      paths: ["superapps/desk/src/main.ts"],
      projects,
      rows: PIPELINE,
    });
    assert.deepEqual(
      deskOnly.proofRows.map((row) => row.repo),
      ["desk"],
    );

    const goOnly = computeAffected({
      paths: ["superapps/go/src/App.tsx"],
      projects,
      rows: PIPELINE,
    });
    assert.deepEqual(goOnly.proofRows, []);
  });
});
