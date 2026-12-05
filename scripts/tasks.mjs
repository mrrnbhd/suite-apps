#!/usr/bin/env node
/**
 * One runner for the per-project tasks a person and CI both call.
 *
 * The workspace is still several projects, and each project owns the command
 * that proves it: `typecheck` runs tsc against that package's real tsconfig,
 * `test` runs that package's Vitest config. This runner only decides the order
 * and the scope, so `pnpm typecheck` and `pnpm test` are the same commands on a
 * laptop and in CI.
 *
 * Usage:
 *   node scripts/tasks.mjs typecheck
 *   node scripts/tasks.mjs test
 *   node scripts/tasks.mjs test --coverage
 *   node scripts/tasks.mjs typecheck --only @suite/ui
 *   node scripts/tasks.mjs typecheck --changed --base origin/main
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeAffected, readProjects } from "./affected.mjs";
import { PIPELINE } from "./lib/pipeline.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const argv = process.argv.slice(2);
const task = argv[0];
const onlyIndex = argv.indexOf("--only");
const only = onlyIndex >= 0 ? argv[onlyIndex + 1] : null;
const changed = argv.includes("--changed");
const baseIndex = argv.indexOf("--base");
const base = baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.SUITE_BASE ?? "origin/main");
const passthrough = argv.slice(1).filter((argument) => argument === "--coverage");

if (task === undefined || !["typecheck", "test"].includes(task)) {
  process.stderr.write("usage: node scripts/tasks.mjs typecheck|test [--only <package>]\n");
  process.exit(2);
}

/** The workspace projects, with the manifest read so a script can be checked. */
function projectsWithScripts() {
  const projects = readProjects(ROOT);
  return projects.map((project) => {
    const manifest = JSON.parse(readFileSync(join(ROOT, project.dir, "package.json"), "utf8"));
    return { ...project, manifest };
  });
}

function changedNames(projects) {
  let paths;
  try {
    paths = execFileSync("git", ["diff", "--name-only", "-z", `${base}...HEAD`], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\0")
      .filter((path) => path.length > 0);
  } catch (error) {
    process.stderr.write(`could not read the diff against ${base}: ${error.message}\n`);
    process.exit(2);
  }
  const affected = computeAffected({ paths, projects, rows: PIPELINE });
  if (affected.global || affected.docsOnly) return projects.map((project) => project.name);
  return [...new Set(affected.rows.map((row) => row.package))];
}

const projects = projectsWithScripts();
let selected = projects;

if (only !== null) {
  selected = projects.filter((project) => project.name === only);
  if (selected.length === 0) {
    process.stderr.write(`no workspace project named ${only}\n`);
    process.exit(2);
  }
} else if (changed) {
  const names = new Set(changedNames(projects));
  selected = projects.filter((project) => names.has(project.name));
}

const runnable = selected.filter((project) => typeof project.manifest.scripts?.[task] === "string");
const skipped = selected.length - runnable.length;

if (runnable.length === 0) {
  process.stdout.write(`${task}: nothing to run\n`);
  process.exit(0);
}

process.stdout.write(
  `${task}: ${runnable.length} project(s)${skipped > 0 ? ` (${skipped} without a ${task} script)` : ""}\n`,
);

const failures = [];
for (const project of runnable) {
  process.stdout.write(`\n▶ ${project.name} (${project.dir})\n`);
  const args = ["--filter", project.name, "run", task];
  if (passthrough.length > 0) args.push(...passthrough);
  const result = spawnSync("pnpm", args, { cwd: ROOT, stdio: "inherit", env: process.env });
  if (result.status !== 0) {
    failures.push(project.name);
    break;
  }
}

if (failures.length > 0) {
  process.stderr.write(`\n${task} failed: ${failures.join(", ")}\n`);
  process.exit(1);
}

process.stdout.write(`\n${task}: ${runnable.length} project(s) passed\n`);
