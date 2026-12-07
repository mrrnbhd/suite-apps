#!/usr/bin/env node
/**
 * Append one row to the run's gate timing table (#693).
 *
 * The next cut is measured, not guessed: every job that runs a gate row writes
 * its repo, shard, seconds and result to `$GITHUB_STEP_SUMMARY`. The header is
 * written once per job's summary file; outside Actions the same line goes to
 * stdout so a person can read it.
 *
 * Usage:
 *   node scripts/gate-summary.mjs --repo canvas --shard 1/2 --seconds 123 --status 0
 *   node scripts/gate-summary.mjs --repo ui --seconds 61 --status $?
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const HEADER = [
  "## Gate timings",
  "",
  "| Repo | Shard | Seconds | Result |",
  "| --- | --- | --- | --- |",
];

/** The value after `--name`, or `fallback` when the flag is absent. */
function flagValue(argv, name, fallback = null) {
  const index = argv.indexOf(name);
  return index < 0 ? fallback : (argv[index + 1] ?? fallback);
}

const argv = process.argv.slice(2);
const repo = flagValue(argv, "--repo");
const shard = flagValue(argv, "--shard", "-");
const seconds = flagValue(argv, "--seconds");
const status = flagValue(argv, "--status");

if (repo === null || seconds === null || status === null || !/^\d+$/u.test(seconds)) {
  process.stderr.write(
    "usage: node scripts/gate-summary.mjs --repo <name> [--shard <i/n>] --seconds <n> --status <exit code>\n",
  );
  process.exit(2);
}

const result = status === "0" || status === "pass" || status === "success" ? "pass" : "fail";
const row = `| ${repo} | ${shard} | ${seconds} | ${result} |`;
const path = process.env.GITHUB_STEP_SUMMARY;

if (path === undefined || path.length === 0) {
  process.stdout.write(`${row}\n`);
  process.exit(0);
}

const current = existsSync(path) ? readFileSync(path, "utf8") : "";
const table = current.includes("| Repo | Shard | Seconds | Result |")
  ? ""
  : `${HEADER.join("\n")}\n`;
appendFileSync(path, `${table}${row}\n`);
