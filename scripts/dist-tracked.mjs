#!/usr/bin/env node
/**
 * Fail when a generated `dist/` file is tracked.
 *
 * The workspace builds its packages into `dist/`, and every consumer resolves
 * through that output. None of it is committed (#630): the build recreates what
 * it needs, and a clean checkout proves the source rather than a warm tree.
 *
 * This check runs before the libraries build on purpose. The build recreates
 * `dist/`, which would hide a tracked file; reading the tracked set first keeps
 * a committed build output visible in both a warm checkout and a fresh export.
 *
 * Usage:
 *   node scripts/dist-tracked.mjs [--repo <git-dir>] [--rev <rev>] [--json]
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Any path with a `dist/` segment is generated build output. */
export const DIST_FILE = /(?:^|\/)dist\//u;

export function isDistPath(path) {
  return DIST_FILE.test(path);
}

function gitText(repo, args) {
  const result = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr?.trim() ?? result.status}`);
  }
  return result.stdout;
}

/** Whether `repo` is a checkout this process can ask for its tracked files. */
function isGitRepo(repo) {
  const result = spawnSync("git", ["-C", repo, "rev-parse", "--is-inside-work-tree"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  return result.status === 0 && result.stdout.trim() === "true";
}

/**
 * The tracked `dist` paths. `rev` selects a commit tree (`git ls-tree`), which
 * is what `--fresh` proves; without it the index is the answer.
 */
export function trackedDistFiles(repo, rev) {
  const args = rev ? ["ls-tree", "-r", "-z", "--name-only", rev] : ["ls-files", "-z"];
  return gitText(repo, args)
    .split("\0")
    .filter((path) => isDistPath(path));
}

/** Whether a set of tracked paths contains generated output. */
export function checkTrackedDist(paths) {
  const files = [...paths].filter((path) => isDistPath(path)).sort();
  return { ok: files.length === 0, files };
}

function argumentValue(argv, flag) {
  const index = argv.indexOf(flag);
  return index < 0 ? undefined : argv[index + 1];
}

function usage() {
  return `Tracked dist check

  node scripts/dist-tracked.mjs [--repo <git-dir>] [--rev <rev>] [--json]

  --repo <dir>   the checkout whose git metadata names tracked files;
                 default the current directory. A root with no metadata has
                 nothing tracked to read.
  --rev <rev>    read the tracked set from this commit instead of the index
                 (the gate passes HEAD for --fresh)
  --json         print the result as a document
`;
}

export function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(usage());
    return 0;
  }
  const repo = resolve(argumentValue(argv, "--repo") ?? process.cwd());
  const rev = argumentValue(argv, "--rev");
  const files = isGitRepo(repo) ? trackedDistFiles(repo, rev) : [];
  const result = checkTrackedDist(files);

  if (argv.includes("--json")) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.ok ? 0 : 1;
  }

  if (result.ok) {
    process.stdout.write("tracked dist ok: no generated build output is tracked\n");
    return 0;
  }

  process.stderr.write(
    "generated build output is tracked; remove it with `git rm -r --cached <path>`:\n",
  );
  for (const file of result.files) process.stderr.write(`  ${file}\n`);
  process.stderr.write(
    "The build recreates dist/, so it belongs in the ignore file, not the commit.\n",
  );
  return 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
