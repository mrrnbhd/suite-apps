#!/usr/bin/env node
/**
 * One test layout: a test lives beside the code it proves.
 *
 * `test/` and `tests/` are for fixtures, harnesses and setup files. A test file
 * hidden in one of those directories is how a suite stops being found by the
 * command that runs its project. The same rule keeps a future Vitest config from
 * inventing a second include pattern.
 *
 * Usage:
 *   node scripts/tests-beside-code.mjs
 */
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SOURCE_ROOTS = ["packages", "superapps", "miniapps", "services", "scripts"];
const TEST_FILE = /\.(?:test|spec)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;
const HARNESS_DIRS = new Set(["test", "tests", "__tests__"]);

/** Every test file under the workspace source roots, repository-relative. */
export function findTestFiles(root = ROOT) {
  const files = [];
  function walk(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "android") continue;
        walk(path);
        continue;
      }
      if (TEST_FILE.test(entry.name)) files.push(relative(root, path));
    }
  }
  for (const sourceRoot of SOURCE_ROOTS) {
    const path = join(root, sourceRoot);
    try {
      if (statSync(path).isDirectory()) walk(path);
    } catch {
      // A root that is not present is not a layout violation.
    }
  }
  return files.sort();
}

/** Test files that sit inside a fixtures/harness directory instead of beside code. */
export function misplacedTests(files) {
  return files.filter((file) => file.split(sep).some((segment) => HARNESS_DIRS.has(segment)));
}

const files = findTestFiles();
const misplaced = misplacedTests(files);

if (misplaced.length > 0) {
  process.stderr.write(
    `test files must live beside the code they prove; ${misplaced.length} are under a harness directory:\n` +
      misplaced.map((file) => `  ${file}`).join("\n") +
      "\n",
  );
  process.exit(1);
}

process.stdout.write(`test layout ok: ${files.length} test file(s), all beside source\n`);
