#!/usr/bin/env node
/**
 * The floor guard: no new `async`/`await`, `try`/`catch`, `throw`, Zod, test
 * skip, or suppression comment in application code.
 *
 * A whole-tree scan would fail on the debt Foundation B inherited, and a diff
 * scan would let a new file in an old area through. The recorded baseline is the
 * honest middle: every current violation is listed per file in
 * `scripts/lib/floorDebt.json`, and this command fails only when a file goes
 * over its recorded count. Paying debt down is allowed; raising it is a review.
 *
 * Usage:
 *   node scripts/floor-guard.mjs
 *   node scripts/floor-guard.mjs --write
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { readProjects } from "./affected.mjs";
import { isFloorSource, newViolations, scanText } from "./lib/floor.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE = join(ROOT, "scripts", "lib", "floorDebt.json");
const SOURCE_ROOTS = ["packages", "superapps", "miniapps", "services", "studio"];

function sourceFiles() {
  const files = [];
  function walk(path) {
    let entries;
    try {
      entries = readdirSync(path, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const child = join(path, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "android" || entry.name === "dist") continue;
        walk(child);
        continue;
      }
      const relativePath = relative(ROOT, child).replaceAll("\\", "/");
      if (isFloorSource(relativePath)) files.push(relativePath);
    }
  }
  for (const sourceRoot of SOURCE_ROOTS) walk(join(ROOT, sourceRoot));
  return files.sort();
}

/** Every current rule count, keyed rule → file → count. */
function currentDebt() {
  const debt = {};
  for (const path of sourceFiles()) {
    const counts = scanText(path, readFileSync(join(ROOT, path), "utf8"));
    for (const [rule, count] of Object.entries(counts)) {
      debt[rule] ??= {};
      debt[rule][path] = count;
    }
  }

  for (const project of readProjects(ROOT)) {
    const manifest = JSON.parse(readFileSync(join(ROOT, project.dir, "package.json"), "utf8"));
    const hasZod =
      manifest.dependencies?.zod !== undefined || manifest.devDependencies?.zod !== undefined;
    if (hasZod) {
      debt["zod-dependency"] ??= {};
      debt["zod-dependency"][`${project.dir}/package.json`] = 1;
    }
  }

  for (const files of Object.values(debt)) {
    for (const [path, count] of Object.entries(files)) {
      if (count === 0) delete files[path];
    }
  }
  return debt;
}

function sortedDebt(debt) {
  const result = {};
  for (const rule of Object.keys(debt).sort()) {
    result[rule] = {};
    for (const path of Object.keys(debt[rule]).sort()) result[rule][path] = debt[rule][path];
  }
  return result;
}

const current = sortedDebt(currentDebt());

if (process.argv.includes("--write")) {
  writeFileSync(
    BASELINE,
    `${JSON.stringify(
      {
        note: "Recorded floor debt at the Foundation slice. Reduce a count by fixing the file; do not raise one to make a change pass.",
        rules: current,
      },
      null,
      2,
    )}\n`,
  );
  const total = Object.values(current).reduce(
    (sum, files) => sum + Object.values(files).reduce((inner, count) => inner + count, 0),
    0,
  );
  process.stdout.write(
    `floor debt recorded: ${total} occurrence(s) across ${Object.keys(current).length} rule(s)\n`,
  );
  process.exit(0);
}

if (!existsSync(BASELINE)) {
  process.stderr.write(
    "no floor baseline. Run `node scripts/floor-guard.mjs --write` once, commit the file, then re-run.\n",
  );
  process.exit(2);
}

const baseline = JSON.parse(readFileSync(BASELINE, "utf8")).rules ?? {};
const violations = newViolations(baseline, current);

if (violations.length > 0) {
  process.stderr.write(`floor failed with ${violations.length} new violation(s):\n`);
  for (const violation of violations) {
    process.stderr.write(
      `  ${violation.rule}: ${violation.path} (${violation.count}, was ${violation.allowed})\n`,
    );
  }
  process.stderr.write(
    "\nFix the code. Do not raise scripts/lib/floorDebt.json for a new violation.\n",
  );
  process.exit(1);
}

const total = Object.values(baseline).reduce(
  (sum, files) => sum + Object.values(files).reduce((inner, count) => inner + count, 0),
  0,
);
process.stdout.write(
  `floor ok: no new violations (${total} recorded debt occurrence(s), allowed until paid down)\n`,
);
