#!/usr/bin/env node
/**
 * Mutation on the changed files, not the repository.
 *
 * A whole-tree Stryker run takes hours and gets switched off. This wrapper
 * keeps the campaign proportional to the change: only source files under the
 * shared packages in the diff are mutated, and the target list is handed to
 * Stryker explicitly. The runner is the root Vitest project config, so the
 * mutation score is measured against the same tests CI runs.
 *
 * Usage:
 *   node scripts/mutation.mjs
 *   node scripts/mutation.mjs --base origin/main
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MUTABLE = /^packages\/(?:miniapp|sync|miniapp-runtime|superapp-runtime|theme)\/src\/.+\.ts$/u;
const EXCLUDED = /\.(?:test|spec)\.ts$|\.d\.ts$/u;

const argv = process.argv.slice(2);
const baseIndex = argv.indexOf("--base");
const base = baseIndex >= 0 ? argv[baseIndex + 1] : (process.env.SUITE_BASE ?? "origin/main");

const diff = spawnSync("git", ["diff", "--name-only", "-z", `${base}...HEAD`], {
  cwd: ROOT,
  encoding: "utf8",
});
if (diff.status !== 0) {
  process.stderr.write(`could not read the diff against ${base}\n${diff.stderr ?? ""}`);
  process.exit(2);
}

const targets = diff.stdout
  .split("\0")
  .filter((path) => path.length > 0)
  .filter((path) => MUTABLE.test(path) && !EXCLUDED.test(path))
  .filter((path) => existsSync(join(ROOT, path)));

if (targets.length === 0) {
  process.stdout.write(`mutation: no changed mutable source against ${base}\n`);
  process.exit(0);
}

process.stdout.write(`mutation: ${targets.length} changed file(s) against ${base}\n`);
const result = spawnSync("pnpm", ["exec", "stryker", "run", "--mutate", targets.join(",")], {
  cwd: ROOT,
  stdio: "inherit",
  env: process.env,
});
process.exit(result.status ?? 1);
