#!/usr/bin/env node
/**
 * Every shared package's suite runs somewhere, and a package cannot slip in silently.
 *
 * The gate prelude discovers suites by directory: a project under `packages/*`
 * that declares a `test` script joins `libraryTests`, unless it is its own gate
 * row (`@suite/ui` today). That discovery is the mechanism; this check is the
 * assertion that the mechanism still covers everything. A new package with
 * tests, or a package whose `test` script is renamed, fails here instead of
 * quietly going unproven.
 *
 * `--json` prints the account instead of the table, for a caller that wants it.
 *
 * Usage:
 *   node scripts/library-account.mjs
 *   node scripts/library-account.mjs --json
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverLibrarySuites } from "./lib/librarySuites.mjs";
import { PIPELINE } from "./lib/pipeline.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** A project row is already a gate row; the prelude must not prove it twice. */
const ROW_DIRS = PIPELINE.map((entry) => entry.dir);
const ROW_PACKAGES = new Map(PIPELINE.map((entry) => [entry.package, entry.repo]));

/** Where a suite runs, for one package, or null when nothing runs it. */
export function accountFor(
  root,
  { rowDirs = ROW_DIRS, rowPackages = ROW_PACKAGES, discover = discoverLibrarySuites } = {},
) {
  const prelude = discover(root, { skipDirs: rowDirs });
  const preludeByName = new Map(prelude.map((suite) => [suite.package, suite.dir]));

  const packages = join(root, "packages");
  const rows = [];
  if (existsSync(packages)) {
    for (const entry of readdirSync(packages, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = `packages/${entry.name}`;
      const manifest = join(root, dir, "package.json");
      if (!existsSync(manifest)) continue;
      const parsed = JSON.parse(readFileSync(manifest, "utf8"));
      const hasTest = typeof parsed.scripts?.test === "string";
      if (!hasTest) continue;
      const name = parsed.name;
      let runs;
      if (preludeByName.has(name)) {
        runs = { kind: "prelude", where: "library tests" };
      } else if (rowPackages.has(name)) {
        runs = { kind: "row", where: `${rowPackages.get(name)} row` };
      } else {
        runs = null;
      }
      rows.push({ dir, package: name, runs });
    }
  }
  rows.sort((left, right) => left.package.localeCompare(right.package));
  const unaccounted = rows.filter((row) => row.runs === null).map((row) => row.dir);
  return { ok: unaccounted.length === 0, rows, unaccounted };
}

function main(argv) {
  const json = argv.includes("--json");
  const account = accountFor(ROOT);
  if (json) {
    process.stdout.write(`${JSON.stringify(account, null, 2)}\n`);
  } else {
    process.stdout.write("\nshared package suites\n\n");
    for (const row of account.rows) {
      const where = row.runs === null ? "NOT RUN" : row.runs.where;
      process.stdout.write(`  ${row.package.padEnd(26)} ${row.dir.padEnd(32)} ${where}\n`);
    }
    if (!account.ok) {
      process.stdout.write(
        `\nno stage runs the suite of: ${account.unaccounted.join(", ")}\n` +
          "A package under packages/* with a `test` script joins the prelude, unless it is its own " +
          "gate row. Name the stage that runs it.\n",
      );
    }
    process.stdout.write(
      `\n${account.ok ? "every shared package's suite has a stage" : "unaccounted suites above"}\n`,
    );
  }
  return account.ok ? 0 : 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
