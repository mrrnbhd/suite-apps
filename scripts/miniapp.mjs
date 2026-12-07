#!/usr/bin/env node
/**
 * Build a signed desktop Suite miniapp.
 *
 * A miniapp is a directory in development and an archive in release: `miniapp.json` declares what it
 * is, every payload file is hashed into that manifest, and an Ed25519 signature covers the
 * canonical bytes. The superapp checks all three, so a signature made here with a key the tree does not
 * pin produces an artifact that installs nowhere. That is why this script compares the key's public
 * half with `SUITE_MINIAPP_PUBLIC_KEY` before it signs, and refuses rather than discovering the
 * mismatch on a device.
 *
 *   node scripts/miniapp.mjs --dir <miniapp-dir> [--out <file.suiteminiapp>] [--key <base64>]
 *                         [--contract <n>] [--min-superapp <n>]
 *
 * The source manifest is the development manifest: it names the id, name, version, entry,
 * capabilities and contributions, and it has no `files` or `signature`. Those are generated from
 * the directory and the signature, so a miniapp cannot claim a hash for content it does not carry.
 *
 * The private key follows the repository rule: it is never in the working tree. `--key` wins, then
 * `$SUITE_MINIAPP_KEY`, then `~/.config/suite/keys/miniapp-key` (or wherever `SUITE_KEYS_DIR` points).
 * `pnpm keys status` says whether that key is the one this tree trusts.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  digestMiniappFiles,
  MINIAPP_FORMAT,
  parseMiniappManifest,
  publisherKeyDigest,
  SUITE_MINIAPP_PUBLIC_KEY,
  SUITE_PUBLISHER_ID,
  sha256Hex,
  signMiniappManifest,
} from "@suite/miniapp";
import { buildMiniappArchive } from "@suite/superapp-runtime/superapp";
import { KEYS, pinnedPublic, publicOf, readKey } from "./lib/keys.mjs";

const SOURCE_MANIFEST = "miniapp.json";

/** A DER Ed25519 PKCS#8 key is a fixed 16-byte prefix and the 32-byte seed. */
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SEED_BYTES = 32;
const PKCS8_BYTES = 48;

/**
 * A private key in PKCS#8 base64, whichever form the caller had.
 *
 * `pnpm keys generate miniapp` writes PKCS#8, while `generateMiniappKeyPair()` in `@suite/miniapp` — and a
 * test that uses it — hands back the bare 32-byte seed. Both rebuild the same key object here, so
 * the pin check and the signature run on one representation.
 */
function pkcs8Base64(privateKeyBase64) {
  const bytes = Buffer.from(privateKeyBase64.replace(/\s+/gu, ""), "base64");
  if (bytes.byteLength === SEED_BYTES) {
    return Buffer.concat([ED25519_PKCS8_PREFIX, bytes]).toString("base64");
  }
  if (
    bytes.byteLength === PKCS8_BYTES &&
    bytes.subarray(0, ED25519_PKCS8_PREFIX.byteLength).equals(ED25519_PKCS8_PREFIX)
  ) {
    return bytes.toString("base64");
  }
  throw new Error("The miniapp signing key is not an Ed25519 private key.");
}

/** The public half in the form `SUITE_MINIAPP_PUBLIC_KEY` pins. */
export function publicKeyOfSigningKey(privateKeyBase64) {
  return publicOf("miniapp", pkcs8Base64(privateKeyBase64)).publicText;
}

/**
 * Whether this invocation supplied a key explicitly enough for `--gate-proof`.
 *
 * The gate passes the throwaway private half in `SUITE_MINIAPP_KEY`, where every
 * builder already looks; a person can still pass `--key`. Without one of those,
 * the flag is refused, so a plain release or developer build cannot use it.
 */
export function explicitKeySupplied({ keyFlag, gateProofPublicKeyBase64, env = process.env }) {
  if (keyFlag !== undefined) return true;
  return gateProofPublicKeyBase64 !== undefined && (env[KEYS.miniapp.env] ?? "").trim().length > 0;
}

/**
 * The key a builder signs against, with the pin always loaded.
 *
 * `pinnedPublic` is read even when `--gate-proof` is present: that is what lets
 * `resolveExpectedPublicKey` refuse the release key as a gate proof. Passing
 * `pinnedPublicKeyBase64` is for tests; the builders and the CLI use the pin in
 * the tree.
 */
export function resolveBuilderSigningKey({
  privateKeyBase64,
  gateProofPublicKeyBase64,
  keySupplied,
  pinnedPublicKeyBase64 = pinnedPublic("miniapp"),
}) {
  return resolveExpectedPublicKey({
    privateKeyBase64,
    pinnedPublicKeyBase64,
    gateProofPublicKeyBase64,
    keySupplied,
  });
}

/**
 * The public key one build signs against.
 *
 * A normal build must match the pin. `--gate-proof` is the gate's throwaway key:
 * it is honoured only when the caller also supplied `--key` or the gate's key in
 * `SUITE_MINIAPP_KEY`, so a release or a developer build using the machine key
 * can never pick it up by accident. The gate's archive is throwaway and is never
 * published.
 */
export function resolveExpectedPublicKey({
  privateKeyBase64,
  pinnedPublicKeyBase64,
  gateProofPublicKeyBase64,
  keySupplied,
}) {
  if (gateProofPublicKeyBase64 !== undefined) {
    if (!keySupplied) {
      throw new Error(
        "--gate-proof is a gate-only flag: it needs an explicit --key or the gate's SUITE_MINIAPP_KEY and is never used by a normal build.",
      );
    }
    const gateKey = gateProofPublicKeyBase64.trim();
    if (gateKey.length === 0) {
      throw new Error("--gate-proof needs the gate's throwaway public key.");
    }
    const pinned = typeof pinnedPublicKeyBase64 === "string" ? pinnedPublicKeyBase64.trim() : "";
    if (pinned.length === 0) {
      throw new Error(
        `${KEYS.miniapp.pinName} is missing from ${KEYS.miniapp.pinFile}; ` +
          "a gate proof needs the pin to prove it is not the release key.",
      );
    }
    const actual = publicKeyOfSigningKey(privateKeyBase64);
    if (actual === pinned) {
      throw new Error(
        "--gate-proof refuses the pinned release key: the gate signs with a throwaway key, never the one a release uses.",
      );
    }
    if (actual !== gateKey) {
      throw new Error("The signing key does not match the --gate-proof public key.");
    }
    return gateKey;
  }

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

/** The 32-byte seed `signMiniappManifest` signs with. */
function seedBase64(privateKeyBase64) {
  const bytes = Buffer.from(privateKeyBase64.replace(/\s+/gu, ""), "base64");
  if (bytes.byteLength === SEED_BYTES) return bytes.toString("base64");
  return bytes.subarray(bytes.byteLength - SEED_BYTES).toString("base64");
}

/**
 * Every regular file under `base`, keyed by slash-separated miniapp path.
 *
 * `skip` holds the resolved output archive and its checksum. A second build with
 * `--out` inside `--dir` must not hash the previous build into the new miniapp.
 *
 * The record has no prototype: a payload may legitimately be named `__proto__`, and a plain object
 * would silently change its prototype instead of keeping the file.
 */
function collectFiles(base, skip, current = base, found = Object.create(null)) {
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const full = join(current, entry.name);
    if (skip.has(resolve(full))) continue;
    const path = relative(base, full).split(sep).join("/");
    if (entry.isDirectory()) {
      collectFiles(base, skip, full, found);
    } else if (entry.isFile()) {
      if (path !== SOURCE_MANIFEST) found[path] = new Uint8Array(readFileSync(full));
    } else {
      throw new Error(`${path}: only regular files and directories belong in a miniapp.`);
    }
  }
  return found;
}

/** `desktop only`, `desktop, mobile`, or `unknown (no platforms declared)`. */
export function platformsSummary(manifest) {
  const platforms = manifest?.platforms;
  if (!Array.isArray(platforms) || platforms.length === 0) {
    return "unknown (no platforms declared)";
  }
  return platforms.length === 1 ? `${platforms[0]} only` : platforms.join(", ");
}

function positiveInteger(value, flag) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`${flag} needs a positive integer, not ${JSON.stringify(value)}.`);
  }
  return number;
}

function requiredString(source, field) {
  const value = source[field];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${SOURCE_MANIFEST} needs a non-empty ${field}.`);
  }
  return value;
}

/**
 * Build, sign and write one miniapp. No output: the CLI owns stdout and the test owns its own paths.
 *
 * `privateKeyBase64` may be PKCS#8 base64 or a bare seed. `expectedPublicKeyBase64` is the pin the
 * caller trusts; a key that disagrees is refused before the signature exists.
 */
export async function bundleMiniapp({
  directory,
  privateKeyBase64,
  expectedPublicKeyBase64,
  contractVersion,
  minimumSuperappVersion,
  outPath,
}) {
  if (typeof directory !== "string" || directory.length === 0) {
    throw new Error("A source miniapp directory is required.");
  }
  if (typeof privateKeyBase64 !== "string" || privateKeyBase64.trim().length === 0) {
    throw new Error("A miniapp signing key is required.");
  }

  const source = (() => {
    try {
      return JSON.parse(readFileSync(join(directory, SOURCE_MANIFEST), "utf8"));
    } catch (error) {
      throw new Error(`${join(directory, SOURCE_MANIFEST)} is not readable JSON: ${error.message}`);
    }
  })();
  if (source === null || typeof source !== "object" || Array.isArray(source)) {
    throw new Error(`${SOURCE_MANIFEST} must be a JSON object.`);
  }

  const id = requiredString(source, "id");
  const name = requiredString(source, "name");
  const version = requiredString(source, "version");
  const entry = requiredString(source, "entry");

  const contract =
    contractVersion === undefined
      ? positiveInteger(source.contractVersion, `${SOURCE_MANIFEST} contractVersion`)
      : positiveInteger(contractVersion, "--contract");
  const minimumSuperapp =
    minimumSuperappVersion === undefined
      ? source.minimumSuperappVersion === undefined
        ? undefined
        : positiveInteger(
            source.minimumSuperappVersion,
            `${SOURCE_MANIFEST} minimumSuperappVersion`,
          )
      : positiveInteger(minimumSuperappVersion, "--min-superapp");
  const minSuperapp =
    source.minSuperapp === undefined
      ? undefined
      : positiveInteger(source.minSuperapp, `${SOURCE_MANIFEST} minSuperapp`);

  const output = outPath ?? `${id}-${version}.suiteminiapp`;
  const skip = new Set([resolve(output), resolve(`${output}.sha256`)]);
  const files = collectFiles(directory, skip);
  if (Object.keys(files).length === 0) {
    throw new Error(`${directory} has no payload files besides ${SOURCE_MANIFEST}.`);
  }
  if (files[entry] === undefined) {
    throw new Error(
      `The entry ${entry} is not in ${directory}. Files: ${Object.keys(files).sort().join(", ")}`,
    );
  }

  const actualPublicKey = publicKeyOfSigningKey(privateKeyBase64);
  if (expectedPublicKeyBase64 === undefined) {
    throw new Error("An expected public key is required, so a miniapp is never signed blind.");
  }
  if (actualPublicKey.trim() !== expectedPublicKeyBase64.trim()) {
    throw new Error("The signing key does not match the expected public key.");
  }
  // The publisher field is the key the superapp verifies against its trust store
  // (S2.1). A source manifest may name its id and may repeat the key, but it
  // cannot name a different key: the signature is made with this one.
  if (
    source.publisher?.key !== undefined &&
    source.publisher.key.trim() !== actualPublicKey.trim()
  ) {
    throw new Error(`${SOURCE_MANIFEST} names a publisher key that is not the signing key.`);
  }
  const publisherId =
    source.publisher?.id ??
    (actualPublicKey === SUITE_MINIAPP_PUBLIC_KEY
      ? SUITE_PUBLISHER_ID
      : await publisherKeyDigest(actualPublicKey));

  // These build scripts produce desktop miniapps. A source manifest may name more
  // (or other) kinds explicitly; keeping the declaration in the signed bytes is
  // what lets a mobile superapp refuse the miniapp instead of discovering it at launch.
  const platforms = source.platforms ?? ["desktop"];

  const core = {
    format: MINIAPP_FORMAT,
    id,
    name,
    ...(source.description === undefined ? {} : { description: source.description }),
    version,
    ...(source.ring === undefined ? {} : { ring: source.ring }),
    entry,
    contractVersion: contract,
    ...(minSuperapp === undefined ? {} : { minSuperapp }),
    ...(minimumSuperapp === undefined ? {} : { minimumSuperappVersion: minimumSuperapp }),
    publisher: { id: publisherId, key: actualPublicKey },
    capabilities: Array.isArray(source.capabilities) ? source.capabilities : [],
    ...(source.optionalCapabilities === undefined
      ? {}
      : { optionalCapabilities: source.optionalCapabilities }),
    platforms,
    ...(source.documents === undefined ? {} : { documents: source.documents }),
    ...(source.contributions === undefined ? {} : { contributions: source.contributions }),
    ...(source.widgets === undefined ? {} : { widgets: source.widgets }),
    files: await digestMiniappFiles(files),
  };

  const manifest = { ...core, signature: signMiniappManifest(core, seedBase64(privateKeyBase64)) };

  const parsed = parseMiniappManifest(manifest);
  if (!parsed.ok) {
    throw new Error(
      `${SOURCE_MANIFEST} would produce an invalid miniapp: ` +
        parsed.issues.map((issue) => `${issue.path}: ${issue.message}`).join("; "),
    );
  }

  const bytes = buildMiniappArchive(parsed.value, files);
  const sha256 = await sha256Hex(bytes);

  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, bytes);
  writeFileSync(`${output}.sha256`, `${sha256}  ${basename(output)}\n`);

  return { manifest: parsed.value, bytes, outPath: output, sha256 };
}

function usage() {
  return `Suite miniapp build

  node scripts/miniapp.mjs --dir <miniapp-dir> [--out <file.suiteminiapp>]
                        [--key <base64>] [--gate-proof <public-key>]
                        [--contract <n>] [--min-superapp <n>]

  --dir       source directory: miniapp.json, an HTML entry and assets
  --out       archive to write; default <id>-<version>.suiteminiapp
  --key       Ed25519 private key, base64 PKCS#8; default $SUITE_MINIAPP_KEY,
              then the miniapp key in the Suite keys directory
  --gate-proof  gate only: sign with the throwaway key whose public half is this
              value; the private half comes from --key or $SUITE_MINIAPP_KEY.
              The archive is throwaway and never published.
  --contract  override the manifest's contractVersion
  --min-superapp  minimum superapp version to record

The manifest is built from the files on disk and signed with the miniapp key. The
key's public half must match ${KEYS.miniapp.pinName} in ${KEYS.miniapp.pinFile};
a mismatch is refused, because a superapp would refuse the miniapp. \`pnpm keys status\`
compares them, and a clean checkout has no signing key.

--gate-proof is how the gate proves an archive on a machine with no owner key: it
replaces the pin for that one run, only with the key it was given explicitly:
--key, or $SUITE_MINIAPP_KEY when the gate is the caller. A
normal build never passes it.

The archive is written with a sibling \`.sha256\` file holding the digest and name.
`;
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

async function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(usage());
    return 0;
  }

  const known = new Set([
    "--dir",
    "--out",
    "--key",
    "--gate-proof",
    "--contract",
    "--min-superapp",
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (!flag.startsWith("--")) continue;
    if (!known.has(flag)) {
      throw new Error(`Unknown option ${flag}.`);
    }
    index += 1;
  }

  const directory = argumentValue(argv, "--dir");
  if (directory === undefined) throw new Error("--dir is required.");

  const keyFlag = argumentValue(argv, "--key");
  const privateKeyBase64 = keyFlag ?? process.env[KEYS.miniapp.env] ?? readKey("miniapp");

  if (
    privateKeyBase64 === null ||
    privateKeyBase64 === undefined ||
    privateKeyBase64.trim() === ""
  ) {
    throw new Error(
      "No miniapp signing key. Run `pnpm keys status` to see what this machine has; " +
        `\`${KEYS.miniapp.generate}\` makes one. ` +
        "A miniapp that is not signed is not installable, by design.",
    );
  }

  const gateProof = argumentValue(argv, "--gate-proof");
  const pinned = pinnedPublic("miniapp");
  if (gateProof === undefined && pinned === null) {
    throw new Error(
      `${KEYS.miniapp.pinName} is missing from ${KEYS.miniapp.pinFile}. ` +
        "There is nothing to check the key against; run `pnpm keys status`.",
    );
  }

  let publicKeyBase64;
  try {
    publicKeyBase64 = resolveBuilderSigningKey({
      privateKeyBase64,
      pinnedPublicKeyBase64: pinned,
      gateProofPublicKeyBase64: gateProof,
      keySupplied: explicitKeySupplied({ keyFlag, gateProofPublicKeyBase64: gateProof }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (gateProof !== undefined) throw new Error(message);
    throw new Error(`${message} Run \`pnpm keys status\` to inspect the signing key.`);
  }

  const built = await bundleMiniapp({
    directory,
    privateKeyBase64,
    expectedPublicKeyBase64: publicKeyBase64,
    contractVersion: argumentValue(argv, "--contract"),
    minimumSuperappVersion: argumentValue(argv, "--min-superapp"),
    outPath: argumentValue(argv, "--out"),
  });

  const fileCount = built.manifest.files.length;
  const totalBytes = built.manifest.files.reduce((sum, file) => sum + file.bytes, 0);
  process.stdout.write(
    `${built.outPath}  ${fileCount} files  ${totalBytes} bytes  ` +
      `id=${built.manifest.id} v${built.manifest.version}\n`,
  );
  process.stdout.write(`${built.outPath}.sha256  ${built.sha256}\n`);
  process.stdout.write(`miniapps for: ${platformsSummary(built.manifest)}\n`);
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    process.exit(await main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`miniapp: ${error.message}\n`);
    process.exit(1);
  }
}
