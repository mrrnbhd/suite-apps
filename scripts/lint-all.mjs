#!/usr/bin/env node
/**
 * The whole-tree lint ratchet.
 *
 * `pnpm lint` blocks on the projects that have a lint step; this command is the
 * honest sweep over every workspace source file. It records today's findings in
 * `scripts/lib/lintDebt.json` and fails only when the count grows. Fixing a
 * finding lowers the count and needs no edit; a new finding or a new file with
 * a finding fails.
 *
 * Usage:
 *   node scripts/lint-all.mjs
 *   node scripts/lint-all.mjs --write
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findingsFromReport, newFindings, toBaseline, totals } from "./lib/lintDebt.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASELINE = join(ROOT, "scripts", "lib", "lintDebt.json");
const ROOTS = ["packages", "superapps", "miniapps", "services", "scripts"];
const binary = join(
  ROOT,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "biome.cmd" : "biome",
);

function report() {
  const result = spawnSync(
    binary,
    ["check", ...ROOTS, "--config-path=biome.json", "--reporter=json"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: process.env },
  );
  if (result.error !== undefined) {
    process.stderr.write(`could not run biome: ${result.error.message}\n`);
    process.exit(2);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    process.stderr.write(
      `biome did not emit a JSON report:\n${result.stdout}\n${result.stderr ?? ""}`,
    );
    process.exit(2);
  }
}

const current = findingsFromReport(report());
const currentTotals = totals(current);

if (process.argv.includes("--write")) {
  writeFileSync(
    BASELINE,
    `${JSON.stringify(
      {
        note: "Recorded lint findings at the Foundation slice. Reduce a count by fixing the file; do not raise one to make a change pass.",
        totals: currentTotals,
        findings: toBaseline(current),
      },
      null,
      2,
    )}\n`,
  );
  process.stdout.write(
    `lint debt recorded: ${currentTotals.errors} error(s), ${currentTotals.warnings} warning(s)\n`,
  );
  process.exit(0);
}

if (!existsSync(BASELINE)) {
  process.stderr.write(
    "no lint baseline. Run `node scripts/lint-all.mjs --write` once, commit the file, then re-run.\n",
  );
  process.exit(2);
}

const baseline = JSON.parse(readFileSync(BASELINE, "utf8")).findings ?? {};
const violations = newFindings(baseline, current);

if (violations.length > 0) {
  process.stderr.write(`lint:all failed with ${violations.length} new finding(s):\n`);
  for (const violation of violations) {
    process.stderr.write(
      `  ${violation.severity} ${violation.category}: ${violation.path} (${violation.count}, was ${violation.allowed})\n`,
    );
  }
  process.stderr.write(
    "\nFix the code. Do not raise scripts/lib/lintDebt.json for a new finding.\n",
  );
  process.exit(1);
}

process.stdout.write(
  `lint:all ok: ${currentTotals.errors} error(s), ${currentTotals.warnings} warning(s), no growth\n`,
);
