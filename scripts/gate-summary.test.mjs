import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SCRIPT = join(ROOT, "scripts", "gate-summary.mjs");
const roots = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function summaryFile() {
  const root = mkdtempSync(join(tmpdir(), "suite-gate-summary-"));
  roots.push(root);
  return join(root, "summary.md");
}

function run(args, env = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_STEP_SUMMARY: "", ...env },
  });
}

describe("the gate timing summary", () => {
  it("writes one table header and one row per gate invocation", () => {
    const path = summaryFile();
    const env = { GITHUB_STEP_SUMMARY: path };

    assert.equal(
      run(["--repo", "canvas", "--shard", "1/2", "--seconds", "123", "--status", "0"], env).status,
      0,
    );
    assert.equal(
      run(["--repo", "ui", "--shard", "2/3", "--seconds", "61", "--status", "1"], env).status,
      0,
    );

    const summary = readFileSync(path, "utf8");
    assert.equal(summary.match(/\| Repo \| Shard \| Seconds \| Result \|/gu).length, 1);
    assert.match(summary, /\| canvas \| 1\/2 \| 123 \| pass \|/u);
    assert.match(summary, /\| ui \| 2\/3 \| 61 \| fail \|/u);
  });

  it("prints the row when no summary file is configured", () => {
    const result = run(["--repo", "prelude", "--seconds", "7", "--status", "success"]);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), "| prelude | - | 7 | pass |");
  });

  it("refuses a row without its required values", () => {
    assert.equal(run(["--repo", "canvas", "--seconds", "12"]).status, 2);
    assert.equal(run(["--repo", "canvas", "--seconds", "soon", "--status", "0"]).status, 2);
  });
});
