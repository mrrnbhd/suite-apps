#!/usr/bin/env node
/**
 * The edit-loop gate: the checks that must block a person or an agent before a
 * commit, under the same names CI uses.
 *
 * Every step is a root script from `package.json`, so there is one spelling for
 * a check rather than a copy of its command line here. A failure names the step
 * and stops; the remaining steps would only report the same breakage.
 *
 * This is deliberately narrower than `pnpm check`: no app build, no browser
 * suite, no package tests. The shared packages do build first, because no
 * generated `dist` is committed and a consumer typechecks against it. Types,
 * lint, the architecture boundary and the floor are cheap enough to run on
 * every change and catch the class of mistake this foundation slice exists to
 * stop.
 */
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const steps = [
  // The shared packages publish `dist/` and every consumer resolves through it.
  // It is not committed, so a clean checkout has to build it before a typecheck.
  ["libraries", ["run", "build:libs"]],
  ["lint", ["run", "lint"]],
  ["lint changed", ["run", "lint:changed"]],
  ["typecheck", ["run", "typecheck"]],
  ["architecture", ["run", "check:architecture"]],
  ["floor", ["run", "check:floor"]],
  ["tests beside code", ["run", "check:test-layout"]],
  ["library suites", ["exec", "node", "scripts/library-account.mjs"]],
  // The shared suites the full gate runs in its prelude. They are seconds here and
  // the only place a package's test is proved on every edit, so the edit loop runs
  // them too: a broken shared assertion fails before a commit, not in CI.
  [
    "shared suites",
    [
      "exec",
      "pnpm",
      "--filter",
      "./packages/*",
      "--filter",
      "!@suite/ui",
      "--workspace-concurrency=2",
      "run",
      "test",
    ],
  ],
  ["docs", ["run", "docs"]],
];

const failures = [];
for (const [name, args] of steps) {
  process.stdout.write(`\n▶ ${name}\n`);
  const result = spawnSync("pnpm", args, { cwd: ROOT, stdio: "inherit", env: process.env });
  if (result.status !== 0) {
    failures.push(name);
    break;
  }
}

if (failures.length > 0) {
  process.stderr.write(`\ncheck:fast failed: ${failures.join(", ")}\n`);
  process.exit(1);
}

process.stdout.write("\ncheck:fast passed\n");
