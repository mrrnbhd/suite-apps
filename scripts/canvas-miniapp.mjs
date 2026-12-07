#!/usr/bin/env node
/**
 * Build Canvas's renderer as a signed desktop miniapp.
 *
 *   pnpm canvas:miniapp [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
 *
 * `miniapps/canvas/pack/vite.config.ts` builds the renderer and its bridge into
 * `miniapps/canvas/.dev/pack`, which is the miniapp's build output, not its source.
 * This script writes the generated manifest there and hands the directory to
 * `bundleMiniapp`. The entry is one module — the prelude installs `window.suiteDesktop`
 * before it imports the renderer — so no script injection step is needed.
 *
 * The signing key follows the repository rule: it is never in the working tree.
 * `--key` wins, then `$SUITE_MINIAPP_KEY`, then `~/.config/suite/keys/miniapp-key`.
 * The public half must equal `SUITE_MINIAPP_PUBLIC_KEY`, so this build refuses a
 * key the superapp would refuse; `pnpm keys status` compares them for a person.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { KEYS, pinnedPublic, readKey } from "./lib/keys.mjs";
import { writeMiniappCard } from "./lib/miniappCard.mjs";
import {
  bundleMiniapp,
  platformsSummary,
  publicKeyOfSigningKey,
  resolveExpectedPublicKey,
} from "./miniapp.mjs";
import { frameAncestorsValues } from "./miniapp-shape.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MINIAPP_ROOT = join(ROOT, "miniapps", "canvas");
const MINIAPP_DIR = join(MINIAPP_ROOT, "pack");
const DIST = join(MINIAPP_ROOT, ".dev", "pack");
const SOURCE_MANIFEST = join(MINIAPP_DIR, "miniapp.json");

/**
 * Refuse a signing key the tree does not pin.
 *
 * The same check `bundleMiniapp` makes, run before the expensive build and with a sentence about the
 * pin rather than about the two keys' bytes. The production build always calls this; the gate's
 * round-trip test passes its own ephemeral public half to `bundleMiniapp` instead.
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

/**
 * The generated manifest: the source manifest with this build's version.
 *
 * `bundleMiniapp` adds `format`, `publisher`, `files` and `signature`; everything this source names
 * (including `documents`) travels into the signed archive.
 */
export function manifestFor(source, version) {
  return { ...source, version: version ?? source.version };
}

/**
 * A built entry that a miniapp superapp will load.
 *
 * Vite has already replaced the module script with its hashed asset, so this checks the two
 * things that make the page a miniapp rather than a website: a sealed policy and a module entry.
 */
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
  // Suite Go mounts the entry in a same-origin iframe. A built page that refuses every ancestor
  // cannot render on the phone even though Desk's WebContentsView would not notice.
  const refusesEveryAncestor = frameAncestorsValues(html).some((value) =>
    value.split(/\s+/u).some((token) => token.toLowerCase() === "'none'"),
  );
  if (refusesEveryAncestor) {
    throw new Error(
      "The built miniapp entry's frame-ancestors is 'none'; the phone superapp mounts it in a " +
        "same-origin frame, so use frame-ancestors 'self' or omit the directive.",
    );
  }
  return html;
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
  return `Suite Canvas miniapp

  pnpm canvas:miniapp [--key <base64>] [--out <file.suiteminiapp>] [--version <semver>]
                    [--gate-proof <public-key>] [--contract <n>] [--min-superapp <n>]

  --key       Ed25519 private key, base64 PKCS#8 or a bare seed; default
              $${KEYS.miniapp.env}, then the miniapp key in the Suite keys directory
  --out       archive to write; default miniapps/canvas/.dev/canvas-<version>.suiteminiapp
  --version   miniapp version to record; default the version in miniapp.json
  --gate-proof  gate only: sign with the throwaway key whose public half is this
              value; requires --key. The archive is throwaway and never published.
  --contract  override the manifest's contractVersion
  --min-superapp  minimum superapp version to record

Builds the renderer and its bridge into miniapps/canvas/.dev/pack, then signs the
directory with the pinned miniapp key. A key whose public half is not
${KEYS.miniapp.pinName} is refused before anything is signed.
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
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (!flag.startsWith("--")) continue;
    if (!known.has(flag)) throw new Error(`Unknown option ${flag}.`);
    index += 1;
  }

  const source = JSON.parse(readFileSync(SOURCE_MANIFEST, "utf8"));
  const manifest = manifestFor(source, argumentValue(argv, "--version"));
  const out =
    argumentValue(argv, "--out") ??
    join(MINIAPP_ROOT, ".dev", `canvas-${manifest.version}.suiteminiapp`);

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
  // does. Build them first so `pnpm canvas:miniapp` works on a clean checkout, not only after some
  // other build has run.
  await run(
    "pnpm",
    ["--filter", "./packages/*", "--workspace-concurrency=2", "run", "build"],
    ROOT,
  );
  await run(
    "pnpm",
    ["--dir", MINIAPP_ROOT, "exec", "vite", "build", "--config", "pack/vite.config.ts"],
    ROOT,
  );

  // `bundleMiniapp` reads the development manifest from the directory and excludes it from the
  // payload, so the built copy carries only this build's version.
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
    process.stderr.write(`canvas-miniapp: ${error.message}\n`);
    process.exit(1);
  }
}
