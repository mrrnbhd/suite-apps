#!/usr/bin/env node
/**
 * Build Help's renderer and handbook as a signed desktop miniapp.
 *
 *   pnpm help:miniapp [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
 *   pnpm help:miniapp --check-repro
 *
 * `miniapps/help/pack/vite.config.ts` builds Help's renderer, the compiled handbook pages and the
 * generated `public/data` corpus into `miniapps/help/.dev/pack`, which is the miniapp's build output, not
 * its source. This script runs the docs sync first, writes the generated manifest there and
 * hands the directory to `bundleMiniapp`.
 *
 * `--check-repro` is the issue's reproducibility proof: it runs the same build twice into two
 * generated directories and compares every payload path and SHA-256. It needs no signing key,
 * because it compares the bytes the signer would hash, not the signature.
 *
 * The signing key follows the repository rule: it is never in the working tree. `--key` wins, then
 * `$SUITE_MINIAPP_KEY`, then `~/.config/suite/keys/miniapp-key`. The public half must equal
 * `SUITE_MINIAPP_PUBLIC_KEY`, so this build refuses a key the superapp would refuse; `pnpm keys status`
 * compares them for a person.
 */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { digestMiniappFiles, sha256Hex } from "@suite/miniapp";
import { KEYS, pinnedPublic, readKey } from "./lib/keys.mjs";
import { writeMiniappCard } from "./lib/miniappCard.mjs";
import {
  bundleMiniapp,
  platformsSummary,
  publicKeyOfSigningKey,
  resolveExpectedPublicKey,
} from "./miniapp.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MINIAPP_ROOT = join(ROOT, "miniapps", "help");
const MINIAPP_DIR = join(MINIAPP_ROOT, "pack");
const DIST = join(MINIAPP_ROOT, ".dev", "pack");
const SOURCE_MANIFEST = join(MINIAPP_DIR, "miniapp.json");

/**
 * Refuse a signing key the tree does not pin.
 *
 * The same check `bundleMiniapp` makes, run before the expensive build and with a sentence about the
 * pin rather than about the two keys' bytes. The production build always calls this; the
 * reproducibility check passes no key at all.
 */
export function requirePinnedSigningKey(privateKeyBase64, pinnedPublicKeyBase64) {
  if (typeof pinnedPublicKeyBase64 !== "string" || pinnedPublicKeyBase64.trim().length === 0) {
    throw new Error(
      `${KEYS.miniapp.pinName} is missing from ${KEYS.miniapp.pinFile}; there is nothing to check the key against.`,
    );
  }
  const actual = publicKeyOfSigningKey(privateKeyBase64);
  if (actual !== pinnedPublicKeyBase64.trim()) {
    throw new Error(
      `The miniapp signing key does not match ${KEYS.miniapp.pinName}. ` +
        "What it signs would be refused as untrusted, so nothing was signed. " +
        "Run `pnpm keys status` to compare fingerprints.",
    );
  }
  return actual;
}

/** The generated manifest: the source manifest with this build's version. */
export function manifestFor(source, version) {
  return { ...source, version: version ?? source.version };
}

/** A built entry that a miniapp superapp will load. */
export function checkEntry(html) {
  if (!/<meta\b[^>]*http-equiv="Content-Security-Policy"/iu.test(html)) {
    throw new Error("The built miniapp entry has no Content-Security-Policy meta tag.");
  }
  if (!/default-src\s+'self'/u.test(html) || !/connect-src\s+'self'/u.test(html)) {
    throw new Error(
      "The built miniapp entry's CSP must name default-src 'self' and connect-src 'self'.",
    );
  }
  if (!/<script\b(?=[^>]*\btype="module")[^>]*\bsrc="[^"]+"/iu.test(html)) {
    throw new Error("The built miniapp entry has no module script; the app would never start.");
  }
  return html;
}

/** Every regular file under `base`, keyed by slash-separated miniapp path. */
export function collectPayload(base, current = base, found = Object.create(null)) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const full = join(current, entry.name);
    const path = relative(base, full).split(sep).join("/");
    if (entry.isDirectory()) {
      collectPayload(base, full, found);
    } else if (entry.isFile()) {
      found[path] = new Uint8Array(readFileSync(full));
    } else {
      throw new Error(`${path}: only regular files and directories belong in a miniapp.`);
    }
  }
  return found;
}

/**
 * The generated corpus the archive must carry.
 *
 * Help's payload is not only a renderer: the reader fetches the audience index and the search
 * index at run time, and the handbook pages are compiled into the assets. A build that lost them
 * would still produce an HTML page and a valid manifest, so the paths are checked before the
 * manifest hashes them.
 */
const REQUIRED_CORPUS = ["data/handbook-search.json", "data/docs.json"];

export function checkPayload(files) {
  for (const path of REQUIRED_CORPUS) {
    if (files[path] === undefined) {
      throw new Error(`The built miniapp is missing ${path}; run the docs sync before building.`);
    }
  }
  if (
    !Object.keys(files).some((path) => /^assets\/.+\.js$/u.test(path) && files[path] !== undefined)
  ) {
    throw new Error("The built miniapp has no compiled assets; the handbook pages did not bundle.");
  }
  return files;
}

/**
 * Compare two digest lists from `digestMiniappFiles`.
 *
 * Returns the paths only one build has and the paths whose hash or length differs. `same` is the
 * answer the `--check-repro` command exits with.
 */
export function comparePayloads(left, right) {
  const before = new Map(left.map((file) => [file.path, `${file.sha256}:${file.bytes}`]));
  const after = new Map(right.map((file) => [file.path, `${file.sha256}:${file.bytes}`]));
  const onlyLeft = [...before.keys()].filter((path) => !after.has(path)).sort();
  const onlyRight = [...after.keys()].filter((path) => !before.has(path)).sort();
  const differing = [...before.keys()]
    .filter((path) => after.has(path) && before.get(path) !== after.get(path))
    .sort();
  return {
    same: onlyLeft.length === 0 && onlyRight.length === 0 && differing.length === 0,
    onlyLeft,
    onlyRight,
    differing,
  };
}

function run(command, args, cwd) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolveRun();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
  });
}

/** Regenerate the handbook pages and the indexes the miniapp carries. */
export async function generateContent() {
  await run("node", [join(MINIAPP_ROOT, "scripts", "sync-docs.mjs")], ROOT);
}

/** Build the miniapp's payload into `outDir`, with a cache of its own. */
export async function buildPayload(outDir, cacheDir) {
  rmSync(cacheDir, { recursive: true, force: true });
  await run(
    "pnpm",
    [
      "--dir",
      MINIAPP_ROOT,
      "exec",
      "vite",
      "build",
      "--config",
      "pack/vite.config.ts",
      "--outDir",
      outDir,
      "--emptyOutDir",
    ],
    ROOT,
  );
  return digestMiniappFiles(checkPayload(collectPayload(outDir)));
}

async function buildTwice() {
  const first = await buildPayload(
    join(MINIAPP_ROOT, ".dev", "repro-a"),
    join(MINIAPP_ROOT, ".dev", "repro-cache-a"),
  );
  const second = await buildPayload(
    join(MINIAPP_ROOT, ".dev", "repro-b"),
    join(MINIAPP_ROOT, ".dev", "repro-cache-b"),
  );
  const comparison = comparePayloads(first, second);
  return { first, second, comparison };
}

function argumentValue(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} needs a value.`);
  }
  return value;
}

function usage() {
  return `Suite Help miniapp

  pnpm help:miniapp [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
                 [--gate-proof <public-key>] [--contract <n>] [--min-superapp <n>]
  pnpm help:miniapp --check-repro

  --key          Ed25519 private key, base64 PKCS#8 or a bare seed; default
                 $${KEYS.miniapp.env}, then the miniapp key in the Suite keys directory
  --out          archive to write; default miniapps/help/.dev/help-<version>.suiteminiapp
  --version      miniapp version to record; default the version in miniapp.json
  --gate-proof   gate only: sign with the throwaway key whose public half is this
                 value; requires --key. The archive is throwaway and never published.
  --contract     override the manifest's contractVersion
  --min-superapp     minimum superapp version to record
  --check-repro  build twice into generated directories and compare every
                 payload path and SHA-256; needs no signing key

Builds the handbook pages, the document indexes and the renderer into
miniapps/help/.dev/pack, then signs the directory with the pinned miniapp key. A key
whose public half is not ${KEYS.miniapp.pinName} is refused before anything is
signed.
`;
}

async function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(usage());
    return 0;
  }

  const known = new Set([
    "--key",
    "--out",
    "--version",
    "--gate-proof",
    "--contract",
    "--min-superapp",
    "--check-repro",
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (!flag.startsWith("--")) continue;
    if (!known.has(flag)) throw new Error(`Unknown option ${flag}.`);
    index += 1;
  }

  if (argv.includes("--check-repro")) {
    await generateContent();
    const { first, comparison } = await buildTwice();
    const digest = await sha256Hex(new TextEncoder().encode(JSON.stringify(first)));
    if (!comparison.same) {
      process.stderr.write(
        `help-miniapp: two builds of this tree differ\n` +
          `  only first:  ${comparison.onlyLeft.join(", ") || "(none)"}\n` +
          `  only second: ${comparison.onlyRight.join(", ") || "(none)"}\n` +
          `  changed:     ${comparison.differing.join(", ") || "(none)"}\n`,
      );
      return 1;
    }
    process.stdout.write(
      `reproducible  ${first.length} files  ${digest}  two builds of this tree hashed the same\n`,
    );
    return 0;
  }

  const source = JSON.parse(readFileSync(SOURCE_MANIFEST, "utf8"));
  const manifest = manifestFor(source, argumentValue(argv, "--version"));
  const out =
    argumentValue(argv, "--out") ??
    join(MINIAPP_ROOT, ".dev", `help-${manifest.version}.suiteminiapp`);

  const keyFlag = argumentValue(argv, "--key");
  const key = keyFlag ?? process.env[KEYS.miniapp.env] ?? readKey("miniapp");
  if (key === null || key === undefined || key.trim() === "") {
    throw new Error(
      "No miniapp signing key. Run `pnpm keys status` to see what this machine has; " +
        `\`${KEYS.miniapp.generate}\` makes one. A miniapp that is not signed is not installable, by design.`,
    );
  }

  const gateProof = argumentValue(argv, "--gate-proof");
  const pinned = gateProof === undefined ? pinnedPublic("miniapp") : null;
  const publicKey = resolveExpectedPublicKey({
    privateKeyBase64: key,
    pinnedPublicKeyBase64: pinned,
    gateProofPublicKeyBase64: gateProof,
    keySupplied: keyFlag !== undefined,
  });

  // The renderer resolves shared packages through their published `dist`, as the monorepo gate
  // does. Build them first so `pnpm help:miniapp` works on a clean checkout, not only after some other
  // build has run.
  await run(
    "pnpm",
    ["--filter", "./packages/*", "--workspace-concurrency=2", "run", "build"],
    ROOT,
  );
  await generateContent();
  await run(
    "pnpm",
    ["--dir", MINIAPP_ROOT, "exec", "vite", "build", "--config", "pack/vite.config.ts"],
    ROOT,
  );

  // `bundleMiniapp` reads the development manifest from the directory and excludes it from the
  // payload, so the built copy carries only this build's version.
  checkPayload(collectPayload(DIST));
  writeFileSync(join(DIST, "miniapp.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  checkEntry(readFileSync(join(DIST, "index.html"), "utf8"));

  const result = await bundleMiniapp({
    directory: DIST,
    privateKeyBase64: key,
    expectedPublicKeyBase64: publicKey,
    contractVersion: argumentValue(argv, "--contract"),
    minimumSuperappVersion: argumentValue(argv, "--min-superapp"),
    outPath: out,
  });

  const card = writeMiniappCard({ archivePath: result.outPath, manifest: result.manifest });

  const totalBytes = result.manifest.files.reduce((sum, file) => sum + file.bytes, 0);
  process.stdout.write(
    `${result.outPath}  ${result.manifest.files.length} files  ${totalBytes} bytes  ` +
      `id=${result.manifest.id} v${result.manifest.version}\n`,
  );
  process.stdout.write(`${result.outPath}.sha256  ${result.sha256}\n`);
  process.stdout.write(`miniapps for: ${platformsSummary(result.manifest)}\n`);
  process.stdout.write(`${card.path}  shelf ${card.card.shelf}\n`);
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    process.exit(await main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`help-miniapp: ${error.message}\n`);
    process.exit(1);
  }
}
