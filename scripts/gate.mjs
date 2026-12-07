#!/usr/bin/env node
/**
 * The whole Suite's gate, from one repository.
 *
 * Each entry below names a repository root that still owns its own `check:full`.
 * This runner decides the order, builds the shared libraries those gates
 * typecheck against, and, with `--fresh`, that the tree under test came from the
 * commit rather than from whatever is lying around.
 *
 * Order is dependency order: sync publishes the protocol, then the superapp and the
 * apps. `suite-go` is last because it consumes the same theme and UI packages
 * through the phone.
 *
 * `--fresh` is the difference between "this tree passes" and "this commit
 * passes". It exports HEAD with `git archive` into a sibling
 * `.suite-gate/<repo>/<sha>`, installs from the lockfile with no node_modules or
 * build output present, and runs the gate there. Without it, a warm cache can
 * make a broken commit green. The export stays outside the working tree because
 * the apps' Biome configs exclude nested `.dev` directories, which would
 * otherwise match the repository's own `.dev/` and ignore the whole export.
 *
 * Usage:
 *   node scripts/gate.mjs
 *   node scripts/gate.mjs --fresh
 *   node scripts/gate.mjs --only canvas
 *   node scripts/gate.mjs --only canvas --shard 1/2
 *   node scripts/gate.mjs --only canvas --prelude-dir .prelude
 *   node scripts/gate.mjs --prelude
 *   node scripts/gate.mjs --no-e2e
 *   node scripts/gate.mjs --e2e
 *   node scripts/gate.mjs --dry
 *   node scripts/gate.mjs --json
 *
 * Two flags exist for the CI matrix (#693).
 *
 * `--prelude` also stages the artifact the `prelude` job uploads: each built
 * package's `dist` plus a `prelude.json` naming the commit. `--prelude-dir`
 * makes one `--only` row reuse that directory instead of rebuilding the
 * libraries, re-running their suites and repeating the scripts row. The
 * manifest must name this commit and carry every `dist`; a missing artifact or
 * another commit fails, because silently rebuilding is the duplicate the
 * artifact removes and a mismatched artifact would prove the wrong tree.
 *
 * `--shard <index>/<count>` runs one shard of a row that declares `shards` in
 * the pipeline, by exporting `SUITE_GATE_SHARD` to the row's `test` script.
 * The test command forwards it to Vitest's own `--shard`, whose split is a
 * SHA-1 of each test file's path: stable across machines, and the shards
 * together are the row.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, delimiter, dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pruneGateExports } from "./lib/gateExports.mjs";
import { failureRecord, formatFailures, runLogged } from "./lib/gateFailure.mjs";
import { discoverScriptTests } from "./lib/gateTests.mjs";
import { discoverLibrarySuites } from "./lib/librarySuites.mjs";
import { PIPELINE } from "./lib/pipeline.mjs";
import { copyPrelude, readPrelude, shortSha, stagePrelude } from "./lib/prelude.mjs";
import { parseShard } from "./lib/shard.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const argv = process.argv.slice(2);
const fresh = argv.includes("--fresh");
const dry = argv.includes("--dry");
const json = argv.includes("--json");
const e2e = !argv.includes("--no-e2e") && !dry;

/** The value after `--name`. A missing value is a usage error, not a null row. */
function flagValue(name) {
  const index = argv.indexOf(name);
  if (index < 0) return null;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    process.stderr.write(`${name} needs a value\n`);
    process.exit(2);
  }
  return value;
}

// The prelude is the part of the gate that proves the tree is a Suite at all:
// the shared libraries build, the shared suites no app row owns, their
// consumers' script tests, and Budget's miniapp bridge. `--prelude` runs exactly
// those and no app row, so a trunk push can confirm the commit without
// re-proving what the merge queue already proved.
const preludeOnly = argv.includes("--prelude");
const only = flagValue("--only");
const shardText = flagValue("--shard");
const preludeDir = flagValue("--prelude-dir");

if (preludeOnly && only !== null) {
  process.stderr.write("choose --prelude or --only, not both\n");
  process.exit(2);
}

const shard = shardText === null ? null : parseShard(shardText);
if (shard !== null && !shard.ok) {
  process.stderr.write(`${shard.reason}\n`);
  process.exit(2);
}
if (shard !== null && only === null) {
  process.stderr.write("--shard runs one row: pass --only <row>\n");
  process.exit(2);
}
if (preludeDir !== null && only === null) {
  process.stderr.write("--prelude-dir reuses a prelude for one row: pass --only <row>\n");
  process.exit(2);
}
if (preludeDir !== null && fresh) {
  // `--fresh` owns its own clean export and must prove it from the commit; a
  // prelude built in the checkout would prove a different tree.
  process.stderr.write("choose --fresh or --prelude-dir, not both\n");
  process.exit(2);
}

const selected = preludeOnly
  ? []
  : only === null
    ? PIPELINE
    : PIPELINE.filter((entry) => entry.repo === only);
if (!preludeOnly && selected.length === 0) {
  process.stderr.write(`no repository named ${only}\n`);
  process.exit(2);
}

if (shard !== null) {
  const row = selected[0];
  const sharded = PIPELINE.filter((entry) => entry.shards !== undefined)
    .map((entry) => `${entry.repo} (${entry.shards})`)
    .join(", ");
  if (row.shards === undefined) {
    process.stderr.write(
      `${only} has no sharded test command; --shard is for ${sharded || "no row"}\n`,
    );
    process.exit(2);
  }
  if (shard.count !== row.shards) {
    process.stderr.write(
      `${only} declares ${row.shards} shard(s), got ${shard.count}; pass --shard ${shard.index}/${row.shards}\n`,
    );
    process.exit(2);
  }
}

function run(command, args, cwd, env = process.env) {
  return spawnSync(command, args, { cwd, stdio: dry ? "ignore" : "inherit", env });
}

/** Where one gate run keeps the full transcript of every stage it captured. */
const LOG_DIR = join(ROOT, ".dev", "gate-logs");
const failures = [];

function gitSha() {
  const result = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout.trim() : "unknown";
}

/** The full sha a prelude manifest must name. A short sha is not proof enough. */
function gitFullSha() {
  const result = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "unknown";
}

/** Whether a command exists on PATH, without running it. */
function onPath(name) {
  const path = process.env.PATH ?? "";
  return path
    .split(delimiter)
    .some((directory) => directory.length > 0 && existsSync(join(directory, name)));
}

/**
 * How a browser/desktop suite can reach a display, or null when it cannot.
 *
 * `xvfb-run` wins even when the person has a desktop session: the cross-app
 * suite launches the real Electron app twenty-odd times, and on a real display
 * that is a burst of windows over whatever they were doing. A virtual display
 * runs the same test with none of the intrusion.
 */
function e2eDisplay() {
  if (onPath("xvfb-run")) return "xvfb";
  const hasDisplay =
    (process.env.DISPLAY ?? "").length > 0 || (process.env.WAYLAND_DISPLAY ?? "").length > 0;
  return hasDisplay ? "desktop" : null;
}

/**
 * Run a repository's browser/desktop tests.
 *
 * `display` comes from `e2eDisplay`. A headless superapp with neither Xvfb nor a
 * display fails loudly: Playwright would otherwise fail with "missing X
 * server", which reads like a test failure.
 */
function runE2e(repoDir, display) {
  const command = "pnpm";
  const args = ["exec", "playwright", "test"];
  if (display === "xvfb") return run("xvfb-run", ["-a", command, ...args], repoDir);
  if (display === "desktop") return run(command, args, repoDir);
  return { status: 1, signal: null };
}

/**
 * Where `--fresh` keeps its export: a sibling of the repository, never inside
 * it. A path under the repository's `.dev/` makes every app whose Biome config
 * excludes nested `.dev` directories ignore the whole export.
 */
function gateExportPath() {
  return join(dirname(ROOT), ".suite-gate", basename(ROOT));
}

/** A clean export of HEAD, with no node_modules, dist or untracked files. */
function exportHead() {
  const sha = gitSha();
  const gateDir = gateExportPath();
  const target = join(gateDir, sha);
  const bundle = join(gateDir, `${sha}.tar`);
  rmSync(target, { recursive: true, force: true });
  rmSync(bundle, { force: true });
  mkdirSync(target, { recursive: true });

  // `git archive` writes to a file rather than a pipe: spawnSync buffers a piped
  // stdout up to `maxBuffer` and the Suite's archive is larger than the 1 MiB
  // default, which fails as ENOBUFS.
  const archive = spawnSync("git", ["archive", "--format=tar", "-o", bundle, "HEAD"], {
    cwd: ROOT,
    stdio: ["ignore", "inherit", "inherit"],
  });
  if (archive.status !== 0) throw new Error(`git archive HEAD failed (exit ${archive.status})`);

  const untar = spawnSync("tar", ["-xf", bundle, "-C", target], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  rmSync(bundle, { force: true });
  if (untar.status !== 0) throw new Error("tar failed to unpack the archive");

  // The export is outside this repository, but a parent directory could still
  // be a checkout. Anything in the export that asks git for history would get
  // "no such path" instead of "this tree has no history", and tools that stay
  // idempotent by reading history (Canvas's doc indexes) would rewrite their
  // output. A ceiling at the export makes the tree look like the archive it is.
  process.env.GIT_CEILING_DIRECTORIES = target;

  const install = run("pnpm", ["install", "--frozen-lockfile"], target);
  if (install.status !== 0) throw new Error("pnpm install failed in the fresh export");
  return target;
}

const workdir = fresh ? exportHead() : ROOT;
const results = [];

// A reused prelude is verified before anything runs: the kind, the commit and
// every dist. A missing artifact or another commit exits here; the gate never
// falls back to a rebuild, and never proves a tree the artifact did not build.
const reusePrelude = preludeDir !== null && !dry;
const prelude = reusePrelude ? readPrelude(preludeDir, { commit: gitFullSha() }) : null;
if (prelude !== null && !prelude.ok) {
  process.stderr.write(`prelude: ${prelude.reason}\n`);
  process.stderr.write("refusing to rebuild silently; run the prelude job or drop --prelude-dir\n");
  process.exit(2);
}

// Docker is what runs gitleaks for Canvas's `security:secrets` step. This
// desktop does not grant the agent access to the daemon because that is a
// root-equivalent permission; the independent VM gate has a daemon and runs the
// scan for real. Make the local skip explicit rather than a silent pass.
const docker = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], {
  encoding: "utf8",
});
if (docker.status !== 0) process.env.SUITE_SKIP_DOCKER_SECURITY = "1";

if (!json) {
  process.stdout.write(
    `\nSuite gate · ${fresh ? `fresh export of ${gitSha()}` : "working tree"} · ${relative(ROOT, workdir) || "."}\n`,
  );
}

// The tracked `dist` check runs before the libraries build on purpose. No
// generated output is committed (#630), and the build below recreates `dist/`,
// which would hide a tracked file; reading the tracked set first keeps the
// failure visible in both a warm checkout and a fresh export.
const dist = dry
  ? { ok: true, detail: "dry run" }
  : (() => {
      if (!json) process.stdout.write("\n▶ tracked dist\n");
      const result = run(
        "node",
        ["scripts/dist-tracked.mjs", "--repo", ROOT, ...(fresh ? ["--rev", "HEAD"] : [])],
        workdir,
      );
      return {
        ok: result.status === 0,
        detail: result.status === 0 ? "none tracked" : `exit ${result.status}`,
      };
    })();

if (!json) process.stdout.write(`${dist.ok ? "ok  " : "FAIL"}  tracked dist  ${dist.detail}\n`);

if (!dist.ok) {
  results.push({
    repo: "tracked dist",
    package: "packages/*/dist",
    ok: false,
    detail: dist.detail,
  });
}

// The library packages publish `dist/`, and their consumers resolve through
// that output rather than through source. Turbo used to express this as
// `typecheck: dependsOn ["^build"]`; one build up front is the monorepo
// equivalent. Without it a clean export typechecks against directories that do
// not exist yet, while a warm checkout passes.
//
// With `--prelude-dir` the build already happened at this commit, so the row
// copies the verified output instead of rebuilding it.
const build = reusePrelude
  ? (() => {
      copyPrelude(workdir, preludeDir, prelude.manifest.dirs);
      return {
        ok: true,
        detail: `reused prelude ${shortSha(prelude.manifest.commit)} (${prelude.manifest.dirs.length} package dist)`,
      };
    })()
  : dry
    ? { ok: true, detail: "dry run" }
    : (() => {
        if (!json) process.stdout.write("\n▶ libraries\n");
        const result = run(
          "pnpm",
          ["--filter", "./packages/*", "--workspace-concurrency=2", "run", "build"],
          workdir,
        );
        return {
          ok: result.status === 0,
          detail: result.status === 0 ? "built" : `exit ${result.status}`,
        };
      })();

if (!json) process.stdout.write(`${build.ok ? "ok  " : "FAIL"}  libraries  ${build.detail}\n`);

if (!build.ok) {
  results.push({ repo: "libraries", package: "app packages", ok: false, detail: build.detail });
}

// The shared libraries are built above, but no app row owns their suites: a
// library test runs only where a row happens to name it. The prelude runs every
// `packages/*` project with a `test` script except a package that is its own
// row (today `@suite/ui`), so a trunk push proves the shared code against its
// own store instead of relying on whichever superapp imports it. Two suites run at
// once: the same width as the libraries build, and enough to name the package
// that failed without turning the prelude into a serial fan-out.
//
// `@suite/theme` is one of those discovered suites. Its test is the palette
// contrast check, so the report keeps a descriptive name for it: the theme
// suite runs in the same stage as every other shared package, not in a second
// stage of its own.
const LIBRARY_SUITE_LABELS = new Map([
  ["@suite/theme", "theme (palette contrast, every preset and mode)"],
]);
const LIBRARY_CONCURRENCY = 2;

function runAsync(command, args, cwd) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, {
      cwd,
      stdio: dry ? "ignore" : "inherit",
      env: process.env,
    });
    child.once("error", () => resolvePromise({ status: 1 }));
    child.once("close", (status) => resolvePromise({ status: status ?? 1 }));
  });
}

async function runLibrarySuites(suites) {
  const failed = [];
  let next = 0;
  async function worker() {
    while (next < suites.length) {
      const suite = suites[next];
      next += 1;
      const result = await runAsync("pnpm", ["--filter", suite.package, "test"], workdir);
      if (result.status !== 0) failed.push(suite.package);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(LIBRARY_CONCURRENCY, suites.length) }, () => worker()),
  );
  return failed;
}

const rowDirs = PIPELINE.map((entry) => entry.dir);
const librarySuites =
  dry || reusePrelude || !build.ok ? [] : discoverLibrarySuites(workdir, { skipDirs: rowDirs });
const libraryTests =
  dry || reusePrelude || !build.ok
    ? {
        ok: build.ok,
        detail: dry
          ? "dry run"
          : reusePrelude
            ? "reused prelude (not run again)"
            : "not run: libraries failed",
        suites: [],
      }
    : await (async () => {
        if (!json) process.stdout.write("\n▶ library tests\n");
        const failed = await runLibrarySuites(librarySuites);
        const named = librarySuites.map((suite) => suite.package);
        const labelled = named.map((name) => LIBRARY_SUITE_LABELS.get(name) ?? name);
        return {
          ok: failed.length === 0,
          detail:
            failed.length === 0
              ? labelled.join(", ")
              : failed.map((name) => `${name} failed`).join("; "),
          suites: named,
          failed,
        };
      })();

if (!json) {
  process.stdout.write(
    `${libraryTests.ok ? "ok  " : "FAIL"}  library tests  ${libraryTests.detail}\n`,
  );
}

if (!libraryTests.ok) {
  results.push({
    repo: "library tests",
    package:
      libraryTests.failed !== undefined && libraryTests.failed.length > 0
        ? libraryTests.failed.join(", ")
        : "library suites",
    ok: false,
    detail: libraryTests.detail,
  });
}

// The miniapp build scripts are not inside a workspace package, so no app's
// `check:full` runs their tests. They import the libraries built above, so they
// run here: after the build, before any app can call the tree green. The Budget
// round-trip uses an ephemeral key and verifies against its own public half, so
// a clean checkout with no owner signing key still proves the signed path. The
// miniapp shape check runs in the same row, so a miniapp that drifts fails CI here.
// The test set is discovered, not listed: the directory is the owner.
const librariesOk = build.ok && libraryTests.ok;
const scripts =
  dry || reusePrelude || !librariesOk
    ? {
        ok: librariesOk,
        detail: dry
          ? "dry run"
          : reusePrelude
            ? "reused prelude (not run again)"
            : !build.ok
              ? "not run: libraries failed"
              : "not run: library tests failed",
      }
    : (() => {
        if (!json) process.stdout.write("\n▶ scripts\n");
        const tests = run("node", ["--test", ...discoverScriptTests(workdir)], workdir);
        const shape = run("node", ["scripts/miniapp-shape.mjs"], workdir);
        // The release page and README carry generated tables. Check them in the
        // same row as the script tests so a stale table cannot pass a gate.
        const tables = run("node", ["scripts/release-status.mjs", "--check-readme"], workdir);
        // Every shared package's suite must have a stage. Discovery decides which
        // stage; this fails when a new package would have none.
        const account = run("node", ["scripts/library-account.mjs"], workdir);
        const ok =
          tests.status === 0 && shape.status === 0 && tables.status === 0 && account.status === 0;
        return {
          ok,
          detail: ok
            ? "miniapp shape, release tables, library suites, miniapp, readiness, channel, affected, release, spec and gate tests"
            : `tests exit ${tests.status}, miniapp shape exit ${shape.status}, release tables exit ${tables.status}, library account exit ${account.status}`,
        };
      })();

if (!json) process.stdout.write(`${scripts.ok ? "ok  " : "FAIL"}  scripts  ${scripts.detail}\n`);

if (!scripts.ok) {
  results.push({
    repo: "scripts",
    package: "scripts/*.test.mjs",
    ok: false,
    detail: scripts.detail,
  });
}

// A prelude run stages the artifact the CI job uploads: the built `dist/` plus
// a manifest naming the commit. A local `--prelude` therefore produces the same
// directory a row consumes with `--prelude-dir`, so the handoff can be
// reproduced without Actions.
let preludeArtifact = null;
if (preludeOnly && !dry && build.ok && libraryTests.ok && scripts.ok) {
  const target = join(workdir, ".dev", "prelude");
  const manifest = stagePrelude(workdir, target, { commit: gitFullSha() });
  if (manifest.dirs.length === 0) {
    process.stderr.write("prelude: the build produced no packages/*/dist to stage\n");
    process.exit(1);
  }
  preludeArtifact = target;
  if (!json) {
    process.stdout.write(
      `\nprelude artifact  ${relative(workdir, target)} · ${manifest.dirs.length} package dist(s) · ${shortSha(manifest.commit)}\n`,
    );
  }
}

// A sharded row gets its `<index>/<count>` through the environment: the row's
// `check:full` is a shell chain, so the flag cannot be appended to one step.
if (shard !== null) process.env.SUITE_GATE_SHARD = `${shard.index}/${shard.count}`;

// The pack proof imports the built libraries and compiles the superapp once for
// the whole process. Five pack rows share one throwaway key and one `tsc` run.
let packProofModule = null;
let packSigning = null;

for (const entry of build.ok && scripts.ok ? selected : []) {
  const repoDir = join(workdir, entry.dir);
  if (!existsSync(join(repoDir, "package.json"))) {
    results.push({ ...entry, ok: false, detail: "missing repo" });
    break;
  }

  if (!json) {
    const label = shard === null ? "" : ` · shard ${shard.index}/${shard.count}`;
    process.stdout.write(`\n▶ ${entry.repo}${label}\n`);
  }
  if (dry) {
    results.push({ ...entry, ok: true, detail: "dry run" });
    continue;
  }

  // A row may name a miniapp build package beside its app package. Both are
  // workspace projects, and they run in order so one cannot race the other's
  // generated input. No row names two today; every app's miniapp is the row.
  const packages = [entry.package, ...(entry.miniapp === undefined ? [] : [entry.miniapp])];
  let status = 0;
  for (const name of packages) {
    const args = ["--filter", name, "run", "check:full"];
    const result = await runLogged({
      command: "pnpm",
      args,
      cwd: workdir,
      logDir: LOG_DIR,
      slug: `row-${entry.repo}`,
    });
    status = result.status;
    if (status !== 0) {
      failures.push(
        failureRecord({
          stage: "row",
          row: entry.repo,
          command: `pnpm ${args.join(" ")}`,
          status,
          result,
          rerun: `node scripts/gate.mjs --only ${entry.repo}`,
        }),
      );
      break;
    }
  }

  let ok = status === 0;
  let detail = ok ? "passed" : `exit ${status}`;

  // A pack row is green only after its own checks and the archive it ships are
  // proved: build, signature and hashes, then a real install and removal. The
  // archive is signed with a key generated for this run, never the release key.
  if (ok && entry.pack === true) {
    if (!json) process.stdout.write(`\n▶ ${entry.repo} · pack\n`);
    const started = Date.now();
    let proof;
    let outcome;
    try {
      // Import from the tree under test, not this checkout: under --fresh the
      // libraries are built in workdir, and its bare specifiers must resolve
      // against workdir's packages.
      packProofModule ??= await import(
        pathToFileURL(join(workdir, "scripts", "lib", "packProof.mjs")).href
      );
      packSigning ??= await packProofModule.gateSigningKey();
      proof = await packProofModule.provePack(packProofModule.packForRepo(entry.repo), {
        root: workdir,
        signing: packSigning,
        reuseSuperappModules: true,
        // Chat ships in the preview ring; the proof installs what the row ships.
        rings: ["stable", "preview"],
      });
      outcome = packProofModule.packRowOutcome({ checkOk: true, proof });
    } catch (error) {
      proof = { ok: false, detail: error instanceof Error ? error.message : String(error) };
      outcome = { ok: false, detail: `pack proof failed: ${proof.detail}` };
    }
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    ok = outcome.ok;
    detail = outcome.ok ? `passed (pack proof ${seconds}s)` : `${outcome.detail} (${seconds}s)`;
    if (!ok) process.stderr.write(`\n${entry.repo} pack: ${proof.detail}\n`);
  }

  results.push({ ...entry, ok, detail });
  if (!ok) break;
}

// E2E after every repository's own gate: a UI spec failure should not hide whether
// the other apps' checks passed. It only runs when the checks are green.
let e2eRan = false;
if (e2e && results.length > 0 && results.every((row) => row.ok)) {
  const display = e2eDisplay();
  // A real session is not asked to give up its screen for a test run. The suite
  // is skipped unless the person passes `--e2e`, and the status says so.
  const skipDesktop = display === "desktop" && !argv.includes("--e2e");
  if (skipDesktop && !json) {
    process.stdout.write(
      "\ne2e skipped: no xvfb-run on this desktop session. Install Xvfb, run the gate on the VM, or pass --e2e to accept the windows.\n",
    );
  }
  for (const entry of selected.filter((row) => row.e2e === true)) {
    // No result row on a skip: `ok` has always meant "ran and passed", and a
    // desktop without Xvfb must not put a green e2e line in the report. The
    // notice above and `e2e: false` in the status carry the skip instead.
    if (skipDesktop) continue;
    if (!json) process.stdout.write(`\n▶ ${entry.repo} · e2e\n`);
    const suite = runE2e(join(workdir, entry.dir), display);
    const ok = suite.status === 0;
    e2eRan = e2eRan || ok;
    results.push({
      ...entry,
      repo: `${entry.repo} e2e`,
      ok,
      detail: ok
        ? "passed"
        : display === null
          ? "no display and no xvfb-run"
          : `exit ${suite.status}`,
    });
    if (!ok) break;
  }
}

const covered = selected.every((entry) => results.some((row) => row.repo === entry.repo));
const status = {
  ok: results.every((entry) => entry.ok) && covered,
  fresh,
  commit: gitSha(),
  at: new Date().toISOString(),
  dist,
  build,
  libraryTests,
  scripts,
  // Whether the suite actually ran, not whether it was requested. A skipped
  // desktop run must not read as proof of the e2e step.
  e2e: e2eRan,
  e2eRequested: e2e,
  // A prelude run proves the shared libraries and script tests, not an app row.
  // The trunk uses it to confirm the SHA resolves; a publish must not read it as
  // a suite proof (`release.mjs` refuses it).
  prelude: preludeOnly,
  // Where a reused prelude came from, and the shard this run proved. Both are
  // null on a full gate; `--only` already means "not a suite proof".
  preludeFrom: preludeDir,
  preludeArtifact,
  shard: shard === null ? null : `${shard.index}/${shard.count}`,
  // A partial run proves one repository, not the suite. `release.mjs` refuses
  // to publish on it; the field is null for a full run.
  only,
  results,
  failures,
};
const statusPath = join(ROOT, ".dev", "gate-status.json");
mkdirSync(dirname(statusPath), { recursive: true });
writeFileSync(statusPath, `${JSON.stringify(status, null, 2)}\n`);

if (json) process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
else {
  for (const entry of results) {
    process.stdout.write(`${entry.ok ? "ok  " : "FAIL"}  ${entry.repo}  ${entry.detail}\n`);
  }
  const block = formatFailures(failures, { only });
  if (block.length > 0) process.stdout.write(block);
  process.stdout.write(`\n${status.ok ? "gate passed" : "gate failed"} · ${statusPath}\n`);
}

// Only a passing `--fresh` run has a proof worth keeping, and only after the
// status file names it. A failed run keeps every export: the tree it ran in is
// the evidence for the failure. A dry run deletes nothing.
if (fresh && status.ok && !dry) {
  const removed = pruneGateExports(gateExportPath(), workdir);
  if (!json && removed.length > 0) {
    process.stdout.write(`pruned ${removed.length} older gate export(s)\n`);
  }
}

process.exit(status.ok ? 0 : 1);
