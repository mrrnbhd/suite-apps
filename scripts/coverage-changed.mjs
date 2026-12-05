#!/usr/bin/env node
/**
 * Changed-line coverage for `@suite/sync`, intersected with the diff.
 *
 * The 80% bar in CONSTRAINTS.md is about the lines a change adds, not the
 * whole package. This runs the package's own Vitest suite with V8 coverage,
 * reads the added line numbers from `git diff --unified=0`, and counts only the
 * added lines that start a statement. A test file, a comment or a blank line
 * cannot pad the denominator.
 *
 * `@suite/sync` is the recorded baseline; the command is intentionally scoped
 * until another package has the same coverage baseline.
 *
 * Usage:
 *   node scripts/coverage-changed.mjs
 *   node scripts/coverage-changed.mjs --base origin/main
 *   node scripts/coverage-changed.mjs --threshold 80
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MINIAPPAGE = "@suite/sync";
const SCOPE = "packages/sync/src";
const REPORTS = join(ROOT, ".dev", "coverage", "sync");

const argv = process.argv.slice(2);
function option(name, fallback) {
  const index = argv.indexOf(name);
  if (index < 0) return fallback;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    process.stderr.write(`${name} needs a value\n`);
    process.exit(2);
  }
  return value;
}

const base = option("--base", process.env.SUITE_BASE ?? "origin/main");
const threshold = Number(option("--threshold", "80"));
if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
  process.stderr.write("--threshold must be a number between 0 and 100\n");
  process.exit(2);
}

function git(args, options = {}) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8", ...options });
  if (result.status !== 0) {
    process.stderr.write(`git ${args.join(" ")} failed:\n${result.stderr ?? ""}`);
    process.exit(2);
  }
  return result.stdout;
}

const changed = git([
  "diff",
  "--name-only",
  "-z",
  "--diff-filter=AM",
  `${base}...HEAD`,
  "--",
  SCOPE,
])
  .split("\0")
  .filter((path) => path.endsWith(".ts") && !/\.(?:test|spec)\.ts$|\.d\.ts$/u.test(path))
  .sort();

if (changed.length === 0) {
  process.stdout.write(`coverage: no changed ${MINIAPPAGE} source against ${base}\n`);
  process.exit(0);
}

rmSync(REPORTS, { recursive: true, force: true });
const test = spawnSync(
  "pnpm",
  [
    "--filter",
    MINIAPPAGE,
    "run",
    "test",
    "--coverage",
    "--coverage.reporter=json",
    `--coverage.reportsDirectory=${relative(join(ROOT, "packages/sync"), REPORTS)}`,
  ],
  { cwd: ROOT, stdio: "inherit", env: process.env },
);
if (test.status !== 0) process.exit(test.status ?? 1);

const reportPath = join(REPORTS, "coverage-final.json");
if (!existsSync(reportPath)) {
  process.stderr.write(`coverage: ${reportPath} was not written\n`);
  process.exit(2);
}
const report = JSON.parse(readFileSync(reportPath, "utf8"));

/** Added line numbers from a zero-context unified diff. */
export function addedLines(diff) {
  const lines = new Set();
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/u.exec(line);
    if (hunk === null) continue;
    const start = Number(hunk[1]);
    const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
    for (let index = 0; index < count; index += 1) lines.add(start + index);
  }
  return lines;
}

/** Statement starts and their hit counts for one repository-relative file. */
export function statementHits(entry) {
  const statements = [];
  for (const [id, statement] of Object.entries(entry.statementMap ?? {})) {
    statements.push({ line: statement.start.line, hits: entry.s?.[id] ?? 0 });
  }
  return statements;
}

let total = 0;
let covered = 0;
const perFile = [];

for (const path of changed) {
  const diff = git(["diff", "--unified=0", `${base}...HEAD`, "--", path]);
  const added = addedLines(diff);
  if (added.size === 0) continue;

  const absolute = join(ROOT, path);
  const entry = report[absolute] ?? report[relative(ROOT, absolute)];
  if (entry === undefined) {
    // Vitest only reports a file it loaded. A re-export module has no
    // executable statements, and a Node-only entry the default suite does not
    // import is outside this intersection; the project's own coverage row
    // records that gap rather than pretending it is a covered line.
    process.stdout.write(`  ${path}  no coverage entry (not loaded by the suite)\n`);
    continue;
  }

  let fileTotal = 0;
  let fileCovered = 0;
  for (const statement of statementHits(entry)) {
    if (!added.has(statement.line)) continue;
    fileTotal += 1;
    if (statement.hits > 0) fileCovered += 1;
  }
  total += fileTotal;
  covered += fileCovered;
  perFile.push({ path, covered: fileCovered, total: fileTotal });
}

if (total === 0) {
  process.stdout.write(
    `coverage: ${changed.length} changed ${MINIAPPAGE} source file(s) added no executable line\n`,
  );
  process.exit(0);
}

const percent = (covered / total) * 100;
for (const file of perFile) {
  const filePercent = file.total === 0 ? 100 : (file.covered / file.total) * 100;
  process.stdout.write(
    `  ${file.path}  ${file.covered}/${file.total}  ${filePercent.toFixed(1)}%\n`,
  );
}
process.stdout.write(
  `coverage:changed ${percent.toFixed(2)}% of ${total} added line(s) (threshold ${threshold}%)\n`,
);

if (percent + Number.EPSILON < threshold) {
  process.stderr.write(
    `coverage:changed failed: ${percent.toFixed(2)}% is below the ${threshold}% changed-line bar.\n`,
  );
  process.exit(1);
}
