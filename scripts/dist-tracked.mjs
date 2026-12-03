#!/usr/bin/env node
/**
 * Fail when a tracked `packages/*\/dist` module imports a local file the
 * commit does not contain (or does not track).
 *
 * The root `.gitignore` ignores `dist/`, but five packages still commit their
 * build output. That half-tracked state hides a broken clean checkout: a source
 * change updates `dist/index.js` while the new module it imports stays ignored,
 * so a fresh `git archive` has an index that points at a file nobody has.
 *
 * The gate's libraries step rebuilds that output, which is exactly why this
 * check runs *before* the build: it reads the tracked modules as the commit
 * wrote them, not the files a warm checkout or a rebuild produced.
 *
 * The rule is deliberately policy-free. It does not say whether a package
 * should track its whole `dist/` or stop tracking it; it only says a tracked
 * entry that names a local module must have that module in the same commit.
 *
 * Known limitations, kept as a follow-up rather than widened here:
 * - Side-effect-only imports (`import "./x.js"`) are not read; only `from` and
 *   `import("...")` specifiers are matched.
 * - Only `.js` modules are scanned. `.d.ts`, CSS, `.wasm` and other non-JS
 *   imports are not audited; a `.js` import of a `.json` file is resolved.
 * - A package that tracks no `dist/` is out of scope by design; its consumers
 *   build the output.
 *
 * Usage:
 *   node scripts/dist-tracked.mjs
 *   node scripts/dist-tracked.mjs --root <dir> --repo <git-dir> --rev HEAD
 *   node scripts/dist-tracked.mjs --json
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** A tracked package's build output, as a repository-relative path. */
export const DIST_FILE = /^packages\/[^/]+\/dist\/.+\.js$/u;

/** Static `from "..."` and dynamic `import("...")` specifiers. */
const IMPORTED_SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*)["']([^"']+)["']/gu;

/** The relative specifiers in one module's source, in source order. */
export function localSpecifiers(source) {
  const specifiers = [];
  for (const match of source.matchAll(IMPORTED_SPECIFIER)) {
    const specifier = match[1];
    if (specifier.startsWith(".")) specifiers.push(specifier);
  }
  return specifiers;
}

/** The file a specifier names, trying the extensions a built module may omit. */
export function resolveLocalFile(fromFile, specifier) {
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.cjs`,
    `${base}.json`,
    join(base, "index.js"),
  ];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

/** A path as git spells it, for comparing with `git ls-files`/`ls-tree`. */
function gitPath(root, path) {
  return relative(root, path).split(sep).join("/");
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
 * The tracked `dist` modules. `rev` selects a commit tree (`git ls-tree`),
 * which is what `--fresh` proves; without it the index is the answer, because a
 * working-tree run may have staged a new module and not committed it yet.
 */
export function trackedDistFiles(repo, rev) {
  const args = rev
    ? ["ls-tree", "-r", "-z", "--name-only", rev]
    : ["ls-files", "-z", "--", "packages/*/dist/*"];
  return gitText(repo, args)
    .split("\0")
    .filter((path) => DIST_FILE.test(path));
}

/** Every `.js` under `packages/*\/dist`, for a tree with no git metadata (a fresh export). */
function exportedDistFiles(root) {
  const packages = join(root, "packages");
  if (!existsSync(packages)) return [];
  const files = [];
  for (const entry of readdirSync(packages, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dist = join(packages, entry.name, "dist");
    if (!existsSync(dist)) continue;
    for (const path of walk(dist)) {
      if (path.endsWith(".js")) files.push(gitPath(root, path));
    }
  }
  return files;
}

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

/**
 * Check every tracked `dist` module's local imports.
 *
 * `tracked` is a set of repository-relative paths, or null when the tree has no
 * git metadata and every file in it is therefore tracked by construction. An
 * import that resolves to a file present in `root` but absent from `tracked` is
 * the half-tracked failure; an import that resolves to nothing is the clean
 * checkout failure.
 */
export function checkDist({ root, tracked = null }) {
  const modules = tracked === null ? exportedDistFiles(root) : [...tracked];
  const issues = [];
  for (const modulePath of modules.sort()) {
    const path = join(root, modulePath);
    if (!existsSync(path)) {
      issues.push({ file: modulePath, specifier: null, reason: "missing entry point" });
      continue;
    }
    const source = readFileSync(path, "utf8");
    for (const specifier of localSpecifiers(source)) {
      const resolved = resolveLocalFile(path, specifier);
      if (resolved === null) {
        issues.push({ file: modulePath, specifier, reason: "missing import" });
        continue;
      }
      if (tracked !== null) {
        const resolvedPath = gitPath(root, resolved);
        if (!tracked.has(resolvedPath)) {
          issues.push({ file: modulePath, specifier, reason: "untracked import" });
        }
      }
    }
  }
  return { ok: issues.length === 0, checked: modules.length, issues };
}

function argumentValue(argv, flag) {
  const index = argv.indexOf(flag);
  return index < 0 ? undefined : argv[index + 1];
}

function usage() {
  return `Tracked dist check

  node scripts/dist-tracked.mjs [--root <dir>] [--repo <git-dir>] [--rev <rev>]
                                [--json]

  --root <dir>   the tree to read; default the repository root
  --repo <dir>   the checkout whose git metadata names tracked files;
                 default --root. A root with no metadata is a fresh export,
                 where every file present is tracked.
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
  const root = resolve(argumentValue(argv, "--root") ?? process.cwd());
  const repo = resolve(argumentValue(argv, "--repo") ?? root);
  const rev = argumentValue(argv, "--rev");
  const tracked = isGitRepo(repo) ? new Set(trackedDistFiles(repo, rev)) : null;
  const result = checkDist({ root, tracked });

  if (argv.includes("--json")) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.ok ? 0 : 1;
  }

  if (result.ok) {
    process.stdout.write(
      `tracked dist ok: ${result.checked} module(s) under packages/*/dist\n`,
    );
    return 0;
  }

  process.stderr.write(
    `tracked dist is incomplete; a tracked module names a local file the commit does not carry:\n`,
  );
  for (const issue of result.issues) {
    const target = issue.specifier === null ? "" : ` -> ${issue.specifier}`;
    process.stderr.write(`  ${issue.file}${target} (${issue.reason})\n`);
  }
  process.stderr.write(
    "Commit the missing module with the entry that imports it, or stop tracking the package's dist.\n",
  );
  return 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
