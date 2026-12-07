#!/usr/bin/env node
/**
 * Prove every miniapp builds, installs and does its primary job.
 *
 *   node scripts/miniapp-readiness.mjs [--no-build] [--json]
 *
 * This is the on-demand counterpart to the gate. It is deliberately not a gate
 * row: it builds four miniapps, compiles the superapp, installs each archive into a
 * temporary Desk data root and runs each miniapp's headless primary-path and phone
 * suites, which takes minutes rather than seconds.
 *
 * What one run records per app:
 *
 *   1. The signed archive the app's builder writes, its version, id,
 *      capabilities, contributions and file count.
 *   2. The archive's SHA-256 against its `.sha256` sidecar, its Ed25519
 *      signature against `SUITE_MINIAPP_PUBLIC_KEY`, every file hash, and the
 *      entry's launch metadata (a CSP that seals the network plus a module
 *      script).
 *   3. A real install through `superapps/desk/src/installedMiniapps.ts`, the superapp's
 *      verified path, into a temporary data root; the installed tree and
 *      manifest are checked, then the version is removed and the root is read
 *      again.
 *   4. The miniapp's own primary path (open/create, edit, save, export and
 *      re-import where the app has documents) and its phone-layout tests.
 *
 * A person still owns the window pass, the release-archive install and the
 * device pass; `docs/developer/how-to/miniapp-readiness.md` says exactly which ones.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SUITE_MINIAPP_PUBLIC_KEY } from "@suite/miniapp";
import { KEYS, pinnedPublic, readKey } from "./lib/keys.mjs";
import {
  archivePathFor,
  ensureSuperappModules,
  PACK_MINIAPPS,
  provePack,
  summarizeContributions,
} from "./lib/packProof.mjs";
import { publicKeyOfSigningKey } from "./miniapp.mjs";

export { archivePathFor, entryProblems, summarizeContributions } from "./lib/packProof.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = join(ROOT, ".dev", "miniapp-readiness");

/**
 * The apps this command proves and the files that prove them.
 *
 * `primary` is the miniapp's own end-to-end suite: the one that mounts the miniapp
 * the way the superapp does. `phone` is the suite that asserts the phone layout.
 * Canvas has mobile CSS but no automated phone-layout test; that absence is a
 * fact to report, not something to invent here.
 */
const READINESS_SUITES = {
  budget: {
    primary: ["src/PackRender.test.tsx"],
    phone: ["src/renderer/app/Shell.test.tsx"],
    needsContent: false,
  },
  planner: {
    primary: ["src/PackRender.test.tsx"],
    phone: [
      "src/renderer/app/Shell.test.tsx",
      "src/renderer/day/DayView.test.tsx",
      "src/renderer/inbox/InboxView.test.tsx",
      "src/renderer/task/TaskDetail.test.tsx",
      "src/renderer/week/WeekView.test.tsx",
    ],
    needsContent: false,
  },
  canvas: {
    primary: ["src/PackRender.test.tsx"],
    phone: [],
    phoneAbsent: "no automated phone test; CSS-only, needs the #358 pass",
    needsContent: false,
  },
  help: {
    primary: ["src/PackExplorer.test.tsx", "src/Handbook.test.tsx"],
    phone: ["src/PhoneLayout.test.tsx"],
    needsContent: true,
  },
};

export const READINESS_MINIAPPS = PACK_MINIAPPS.filter(
  (pack) => READINESS_SUITES[pack.app] !== undefined,
).map((pack) => ({ ...pack, ...READINESS_SUITES[pack.app] }));

/**
 * The last line of `scripts/*-miniapp.mjs` output that names the signed archive.
 *
 * The builders print a human block, so this reads the line rather than the
 * exit code alone: a run that wrote no archive has not proved anything.
 */
export function parseBuildOutput(text) {
  const archive = /^(.*\.suiteminiapp)\s+(\d+) files\s+(\d+) bytes\s+id=(\S+) v(\S+)\s*$/mu.exec(
    text ?? "",
  );
  if (archive === null) return null;
  const sha = /^(.*\.suiteminiapp)\.sha256\s+([0-9a-f]{64})\s*$/mu.exec(text);
  return {
    archivePath: archive[1],
    fileCount: Number(archive[2]),
    totalBytes: Number(archive[3]),
    id: archive[4],
    version: archive[5],
    sha256: sha?.[2] ?? null,
  };
}

/** The facts a report needs from a signed manifest, without copying the whole file list. */
export function summarizeManifest(manifest) {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    platforms: manifest.platforms ?? [],
    capabilities: manifest.capabilities ?? [],
    optionalCapabilities: manifest.optionalCapabilities ?? [],
    contributions: summarizeContributions(manifest.contributions),
    documents: (manifest.documents ?? []).map((document) => ({
      id: document.id,
      format: document.format,
      version: document.version,
      mode: document.mode,
    })),
    fileCount: manifest.files.length,
  };
}

/** The test-file facts from a Vitest JSON report, checked against the files a miniapp claims. */
export function summarizeTestReport(report, expectedFiles) {
  const results = new Map(
    (report?.testResults ?? []).map((file) => [String(file.name).replaceAll("\\", "/"), file]),
  );
  const missing = [];
  const failed = [];
  let tests = 0;
  let passed = 0;

  for (const expected of expectedFiles) {
    const suffix = `/${expected.replaceAll("\\", "/")}`;
    const match = [...results.entries()].find(
      ([name]) => name === expected || name.endsWith(suffix),
    );
    if (match === undefined) {
      missing.push(expected);
      continue;
    }
    const [, file] = match;
    if (file.status !== "passed") failed.push(expected);
    for (const assertion of file.assertionResults ?? []) {
      tests += 1;
      if (assertion.status === "passed") passed += 1;
    }
  }

  return {
    ok: report?.success === true && missing.length === 0 && failed.length === 0,
    files: expectedFiles.length,
    tests,
    passed,
    missing,
    failed,
  };
}

function status(value) {
  return value ? "ok" : "FAIL";
}

function testLabel(result, absent = "absent") {
  if (result.files === 0) return absent;
  return `${status(result.ok)} (${result.files} file${result.files === 1 ? "" : "s"}, ${result.passed}/${result.tests} tests)`;
}

/**
 * The four-row matrix. Kept as a pure function so the report and the command
 * print the same facts and the test can prove the shape.
 */
export function formatMatrix(rows) {
  const lines = [
    "| App | Version | Capabilities | Optional / conditional | Contributions | Files | Signature | Shape | Launch metadata | Install/remove | Primary path | Phone smoke |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const row of rows) {
    const capabilities = row.capabilities.join(", ") || "none";
    const optional = row.optionalCapabilities.join(", ") || "none";
    lines.push(
      `| ${row.app} | ${row.version} | ${capabilities} | ${optional} | ${row.contributions} | ${row.fileCount} | ` +
        `${status(row.signature)} | ${status(row.shape)} | ${status(row.launch)} | ` +
        `${status(row.install)} | ${testLabel(row.primary)} | ` +
        `${testLabel(row.phone, row.phoneAbsent ?? "absent")} |`,
    );
  }
  return lines.join("\n");
}

function run(command, args, { cwd = ROOT, capture = true } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: capture ? "pipe" : "inherit",
    env: process.env,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    error: result.error ?? null,
  };
}

function tail(text, lines = 30) {
  return text.trimEnd().split("\n").slice(-lines).join("\n");
}

/** Fail before a build if the key on this machine is not the key this tree pins. */
function requirePinnedKey() {
  const key = process.env[KEYS.miniapp.env] ?? readKey("miniapp");
  if (key === null || key === undefined || key.trim() === "") {
    throw new Error(
      "No miniapp signing key. Run `pnpm keys status` to see what this machine has; " +
        `\`${KEYS.miniapp.generate}\` makes one. A miniapp that is not signed is not installable, by design.`,
    );
  }
  const pinned = pinnedPublic("miniapp");
  if (pinned === null) {
    throw new Error(
      `${KEYS.miniapp.pinName} is missing from ${KEYS.miniapp.pinFile}; there is nothing to check the key against.`,
    );
  }
  const actual = publicKeyOfSigningKey(key);
  if (actual !== pinned) {
    throw new Error(
      `The miniapp signing key does not match ${KEYS.miniapp.pinName}. ` +
        "What it signs would be refused as untrusted, so nothing was signed. " +
        "Run `pnpm keys status` to compare fingerprints.",
    );
  }
}

function prepareContent(miniapp) {
  for (const script of ["index", "sync"]) {
    const result = run("pnpm", ["--filter", miniapp.package, "run", script]);
    if (result.status !== 0) {
      return { ok: false, output: `${result.stdout}\n${result.stderr}` };
    }
  }
  return { ok: true, output: "" };
}

function runTests(miniapp) {
  if (miniapp.needsContent) {
    const content = prepareContent(miniapp);
    if (!content.ok) return { status: 1, stdout: content.output, stderr: "" };
  }
  const outPath = join(OUT_DIR, "tests", `${miniapp.app}.json`);
  mkdirSync(dirname(outPath), { recursive: true });
  rmSync(outPath, { force: true });
  const result = run("pnpm", [
    "--filter",
    miniapp.package,
    "exec",
    "vitest",
    "run",
    "--config",
    "pack/vitest.config.mts",
    ...miniapp.primary,
    ...miniapp.phone,
    "--reporter=json",
    `--outputFile=${outPath}`,
  ]);
  return { ...result, outPath };
}

function readTestReport(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

async function checkMiniapp(miniapp, { noBuild, quiet = false }) {
  const progress = (message) => {
    if (!quiet) process.stdout.write(message);
  };
  const row = {
    app: miniapp.app,
    name: miniapp.name,
    version: "?",
    capabilities: [],
    optionalCapabilities: [],
    contributions: "none",
    fileCount: 0,
    signature: false,
    shape: true,
    launch: false,
    install: false,
    primary: { ok: false, files: miniapp.primary.length, tests: 0, passed: 0 },
    phone: { ok: miniapp.phone.length === 0, files: miniapp.phone.length, tests: 0, passed: 0 },
    phoneAbsent:
      miniapp.phoneAbsent ?? (miniapp.phone.length === 0 ? "no automated phone test" : "absent"),
    build: { ok: true, detail: "reused" },
    installDetail: "",
    testDetail: "",
  };

  const source = JSON.parse(readFileSync(join(ROOT, miniapp.sourceManifest), "utf8"));
  row.version = source.version;
  row.capabilities = source.capabilities ?? [];
  row.optionalCapabilities = source.optionalCapabilities ?? [];
  row.contributions = summarizeContributions(source.contributions);

  if (!noBuild) progress(`\n▶ build ${miniapp.app}\n`);
  progress(`▶ verify and install ${miniapp.app}\n`);
  const proof = await provePack(miniapp, {
    root: ROOT,
    build: !noBuild,
    signing: { mode: "pinned", expectedPublicKeyBase64: SUITE_MINIAPP_PUBLIC_KEY },
    rings: ["stable", "preview"],
  });

  row.build = {
    ok: proof.buildOk === true,
    detail:
      proof.buildDetail === "no archive" && noBuild
        ? `no archive at ${relative(ROOT, archivePathFor(miniapp, source.version))} (run without --no-build)`
        : (proof.buildDetail ?? proof.detail ?? "not run"),
  };
  row.version = proof.version ?? row.version;
  row.capabilities = proof.capabilities ?? row.capabilities;
  row.optionalCapabilities = proof.optionalCapabilities ?? row.optionalCapabilities;
  row.contributions = proof.contributions ?? row.contributions;
  row.fileCount = proof.fileCount ?? row.fileCount;
  row.signature = proof.signature === true;
  row.launch = proof.launch === true;
  row.install = proof.install === true;
  row.installDetail = proof.installDetail || proof.detail || "";

  if (!row.build.ok) {
    process.stderr.write(`${tail(proof.detail)}\n`);
    return row;
  }
  if (!row.signature || !row.launch) return row;
  if (!row.install) process.stderr.write(`${row.installDetail}\n`);

  progress(`\n▶ tests ${miniapp.app}\n`);
  const tests = runTests(miniapp);
  const report = tests.outPath === undefined ? null : readTestReport(tests.outPath);
  const primary = summarizeTestReport(report, miniapp.primary);
  const phone = summarizeTestReport(report, miniapp.phone);
  row.primary = primary;
  row.phone = phone;
  row.testDetail = [
    `vitest exit ${tests.status}`,
    ...primary.missing.map((file) => `missing ${file}`),
    ...primary.failed.map((file) => `failed ${file}`),
    ...phone.missing.map((file) => `missing ${file}`),
    ...phone.failed.map((file) => `failed ${file}`),
  ].join("; ");
  if (tests.status !== 0 || !primary.ok || (!phone.ok && miniapp.phone.length > 0)) {
    process.stderr.write(`${tail(`${tests.stdout}\n${tests.stderr}`)}\n`);
  }

  return row;
}

function usage() {
  return `Suite miniapp readiness

  node scripts/miniapp-readiness.mjs [--no-build] [--json]

  --no-build  reuse each miniapp's existing archive instead of rebuilding it
  --json      print the structured result instead of the matrix

Builds Budget, Planner, Canvas and Help, verifies each archive against
${KEYS.miniapp.pinName}, installs and removes it through the Desk superapp, and runs
each miniapp's primary-path and phone-layout tests. A person still owns the
window, release-archive and device passes; see docs/developer/how-to/miniapp-readiness.md.
`;
}

async function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(usage());
    return 0;
  }
  const known = new Set(["--no-build", "--json"]);
  for (const flag of argv) {
    if (flag.startsWith("--") && !known.has(flag)) {
      process.stderr.write(`miniapp-readiness: unknown option ${flag}\n`);
      return 2;
    }
  }

  const noBuild = argv.includes("--no-build");
  const json = argv.includes("--json");
  mkdirSync(OUT_DIR, { recursive: true });

  if (!noBuild) requirePinnedKey();

  if (!json) process.stdout.write("\n▶ miniapp shape\n");
  const shape = run("node", ["scripts/miniapp-shape.mjs"], { capture: json });
  if (shape.status !== 0) {
    if (json) process.stderr.write(`${tail(`${shape.stdout}\n${shape.stderr}`)}\n`);
    process.stderr.write("miniapp-readiness: miniapp shape failed\n");
    return 1;
  }

  if (!noBuild) {
    if (!json) process.stdout.write("\n▶ superapp modules\n");
    const superapp = await ensureSuperappModules(ROOT);
    if (!superapp.ok) {
      process.stderr.write(
        `miniapp-readiness: the superapp modules did not compile\n${tail(superapp.output)}\n`,
      );
      return 1;
    }
  } else if (!existsSync(join(ROOT, "superapps", "desk", "dist", "installedMiniapps.js"))) {
    process.stderr.write(
      "miniapp-readiness: the superapp modules are not built; run once without --no-build\n",
    );
    return 1;
  }

  const rows = [];
  for (const miniapp of READINESS_MINIAPPS) {
    rows.push(await checkMiniapp(miniapp, { noBuild, quiet: json }));
  }

  const ok = rows.every(
    (row) =>
      row.build.ok &&
      row.signature &&
      row.shape &&
      row.launch &&
      row.install &&
      row.primary.ok &&
      (row.phone.files === 0 || row.phone.ok),
  );

  const matrix = formatMatrix(rows);
  const summary = { ok, at: new Date().toISOString(), rows };

  if (json) {
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  } else {
    process.stdout.write(`\n${matrix}\n`);
    for (const row of rows) {
      const notes = [
        row.installDetail,
        row.testDetail,
        row.build.ok ? null : `build: ${row.build.detail}`,
      ].filter((note) => typeof note === "string" && note.length > 0);
      if (notes.length > 0) process.stdout.write(`\n${row.app}: ${notes.join("; ")}`);
    }
    process.stdout.write(`\n${ok ? "miniapp readiness passed" : "miniapp readiness failed"}\n`);
  }

  const summaryPath = join(OUT_DIR, "summary.json");
  mkdirSync(dirname(summaryPath), { recursive: true });
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  if (!json) process.stdout.write(`summary ${relative(ROOT, summaryPath)}\n`);

  return ok ? 0 : 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    process.exit(await main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`miniapp-readiness: ${error.message}\n`);
    process.exit(1);
  }
}
