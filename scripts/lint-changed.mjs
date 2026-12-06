#!/usr/bin/env node
/**
 * The diff-scoped lint gate: every changed or new source file is linted.
 *
 * The whole-tree sweep is recorded debt; a change must not add to it. A new
 * file starts at zero, so any finding there fails. An existing file may keep
 * the findings in `scripts/lib/lintDebt.json`, but a new category or one more
 * occurrence fails. This is the gate that covers new Chat code without
 * requiring every app that the rename touched to be cleaned in the same slice.
 *
 * Git renames are skipped. The Foundation rename touched hundreds of files
 * whose content is unchanged, and a rename Git records with a small edit is
 * still the same recorded debt for review purposes; a file modified in place is
 * an `M` entry and is linted.
 *
 * Usage:
 *   node scripts/lint-changed.mjs
 *   node scripts/lint-changed.mjs --base origin/main
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findingsFromReport, newFindings, normalizePath, totals } from "./lib/lintDebt.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE = join(ROOT, "scripts", "lib", "lintDebt.json");
const SOURCE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;
const DIRECTORIES = /^(?:packages|superapps|miniapps|services|scripts)\//u;
const EXCLUDED =
  /(?:^|\/)(?:node_modules|dist|coverage|storybook-static|\.generated|\.dev|android)\//u;
const CHUNK = 100;

const argv = process.argv.slice(2);
const baseIndex = argv.indexOf("--base");
const requestedBase =
  baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.SUITE_BASE ?? "origin/main");

function gitStatus(args) {
  return spawnSync("git", args, { cwd: ROOT, encoding: "utf8" }).status;
}

function hasRef(ref) {
  return gitStatus(["rev-parse", "--verify", "--quiet", ref]) === 0;
}

// The gate's fresh export is a `git archive` of HEAD with no `.git` directory.
// There is no diff to scope there, so skip the diff-scoped lint rather than
// fail on a command that cannot work in that tree.
const insideWorkTree = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], {
  cwd: ROOT,
  encoding: "utf8",
});
if (insideWorkTree.status !== 0 || insideWorkTree.stdout.trim() !== "true") {
  process.stdout.write(
    "lint:changed: no git checkout in this export; skipping the diff-scoped lint\n",
  );
  process.exit(0);
}

const base =
  typeof requestedBase === "string" && hasRef(requestedBase)
    ? requestedBase
    : hasRef("origin/main")
      ? "origin/main"
      : hasRef("main")
        ? "main"
        : null;

if (base === null) {
  process.stdout.write("lint:changed: no origin/main or main ref; skipping the diff-scoped lint\n");
  process.exit(0);
}

function git(args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) {
    process.stderr.write(`git ${args.join(" ")} failed:\n${result.stderr ?? ""}`);
    process.exit(2);
  }
  return result.stdout.split("\0").filter((path) => path.length > 0);
}

function isSource(path) {
  const normalized = normalizePath(path);
  if (!SOURCE.test(normalized)) return false;
  if (EXCLUDED.test(normalized)) return false;
  return DIRECTORIES.test(normalized) || !normalized.includes("/");
}

const changed = git(["diff", "--name-only", "-z", "--diff-filter=AM", base]);
const untracked = git(["ls-files", "--others", "--exclude-standard", "-z"]);
const files = [...new Set([...changed, ...untracked])].map(normalizePath).filter(isSource).sort();

if (files.length === 0) {
  process.stdout.write(`lint:changed: no changed source against ${base}\n`);
  process.exit(0);
}

const binary = join(
  ROOT,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "biome.cmd" : "biome",
);
const current = new Map();

for (let index = 0; index < files.length; index += CHUNK) {
  const chunk = files.slice(index, index + CHUNK);
  const result = spawnSync(
    binary,
    ["check", ...chunk, "--config-path=biome.json", "--reporter=json"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: process.env },
  );
  if (result.error !== undefined) {
    process.stderr.write(`could not run biome: ${result.error.message}\n`);
    process.exit(2);
  }
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    process.stderr.write(
      `biome did not emit a JSON report:\n${result.stdout}\n${result.stderr ?? ""}`,
    );
    process.exit(2);
  }
  for (const [key, count] of findingsFromReport(report)) {
    current.set(key, (current.get(key) ?? 0) + count);
  }
}

if (!existsSync(BASELINE)) {
  process.stderr.write(
    "no lint baseline. Run `node scripts/lint-all.mjs --write` once, commit the file, then re-run.\n",
  );
  process.exit(2);
}

const baseline = JSON.parse(readFileSync(BASELINE, "utf8")).findings ?? {};
const violations = newFindings(baseline, current);
const currentTotals = totals(current);

if (violations.length > 0) {
  process.stderr.write(
    `lint:changed failed with ${violations.length} new finding(s) in changed files against ${base}:\n`,
  );
  for (const violation of violations) {
    process.stderr.write(
      `  ${violation.severity} ${violation.category}: ${violation.path} (${violation.count}, was ${violation.allowed})\n`,
    );
  }
  process.stderr.write(
    "\nFix the changed file. Do not add a suppression or raise the lint baseline.\n",
  );
  process.exit(1);
}

process.stdout.write(
  `lint:changed ok: ${files.length} file(s) against ${base} (${currentTotals.errors} existing error(s), ${currentTotals.warnings} warning(s), no growth)\n`,
);
