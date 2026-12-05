#!/usr/bin/env node
/**
 * The pull-request gate: fast checks once, then the affected app rows.
 *
 * The selection is the existing `scripts/affected.mjs` map, read from the
 * workspace graph. A path the map does not understand selects every row, so a
 * new area cannot silently skip CI. The commands a row runs are the same
 * `check:full` a person runs in that directory.
 *
 * Usage:
 *   node scripts/check-changed.mjs
 *   node scripts/check-changed.mjs --base origin/main
 */
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { computeAffected, readProjects } from "./affected.mjs";
import { PIPELINE } from "./lib/pipeline.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const argv = process.argv.slice(2);
const baseIndex = argv.indexOf("--base");
const base = baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.SUITE_BASE ?? "origin/main");

function changedPaths() {
  const result = spawnSync("git", ["diff", "--name-only", "-z", `${base}...HEAD`], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    process.stderr.write(`could not read the diff against ${base}\n${result.stderr ?? ""}`);
    process.exit(2);
  }
  return result.stdout.split("\0").filter((path) => path.length > 0);
}

function run(args, label) {
  process.stdout.write(`\n▶ ${label}\n`);
  return spawnSync("pnpm", args, { cwd: ROOT, stdio: "inherit", env: process.env }).status ?? 1;
}

const affected = computeAffected({
  paths: changedPaths(),
  projects: readProjects(ROOT),
  rows: PIPELINE,
});

// The fast checks and the coverage intersection both read the diff. Export the
// base this command resolved so a nested `lint:changed` or `check:coverage`
// compares against the same ref instead of falling back to `origin/main`.
process.env.SUITE_BASE = base;

process.stdout.write(
  affected.global
    ? `workspace-wide change: every row is affected\n`
    : affected.docsOnly
      ? `docs-only change: fast checks only\n`
      : `${affected.rows.length} row(s) affected\n`,
);

const fast = run(["run", "check:fast"], "check:fast");
if (fast !== 0) process.exit(fast);

// `check:fast` already lints changed files. Run it explicitly here too: this is
// the pull-request entry point, and the step must stay visible (and keep the
// base it was given) even if the edit-loop subset changes.
const lintChanged = run(["run", "lint:changed"], "lint:changed");
if (lintChanged !== 0) process.exit(lintChanged);

const coverage = run(["run", "check:coverage"], "coverage (changed lines)");
if (coverage !== 0) process.exit(coverage);

if (affected.global) {
  const full = run(["run", "check"], "check (workspace-wide)");
  process.exit(full);
}

if (affected.docsOnly) {
  process.stdout.write("\ncheck:changed passed (docs only)\n");
  process.exit(0);
}

const failures = [];
for (const row of affected.rows) {
  if (
    spawnSync("pnpm", ["--filter", row.package, "run", "check:full"], {
      cwd: ROOT,
      stdio: "inherit",
      env: process.env,
    }).status !== 0
  ) {
    failures.push(row.repo);
    break;
  }
}

if (failures.length > 0) {
  process.stderr.write(`\ncheck:changed failed: ${failures.join(", ")}\n`);
  process.exit(1);
}

process.stdout.write("\ncheck:changed passed\n");
