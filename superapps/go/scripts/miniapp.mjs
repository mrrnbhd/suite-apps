#!/usr/bin/env node
/**
 * Build and sign a domain miniapp.
 *
 *   node scripts/miniapp.mjs --dir path/to/built --id canvas --name Canvas \
 *     --version 0.1.0 --entry index.js --key <private-key-base64> --out Canvas.miniapp \
 *     [--publisher-key <base64> [--publisher-id <id>]] \
 *     [--network https://example.com,wss://relay.example.com]
 *
 * The private key is never in this repository. `pnpm miniapp:keygen` prints a pair once;
 * the public half goes into `SUITE_MINIAPP_PUBLIC_KEY` in `packages/miniapp/src/pinnedKey.ts`
 * (`MINIAPP_PUBLIC_KEY` in `superapps/go/src/superapp/miniapps.ts` re-exports it, so a rotation edits the
 * shared pin and rebuilds every miniapp) and the private half is kept wherever release secrets live.
 *
 * The manifest is built from the files actually present, so a miniapp cannot claim a hash for
 * content that is not in it. The signature goes over the canonical manifest bytes the
 * contract defines — the same function the app verifies with, imported from `dist/` so
 * there is one implementation rather than two.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { bytesToBase64, canonicalManifestBytes, sha256Hex } from "@suite/miniapp";
import { zipSync } from "fflate";

const args = process.argv.slice(2);
const arg = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

const dir = arg("dir");
const id = arg("id");
const name = arg("name");
const version = arg("version");
const entry = arg("entry") ?? "index.js";
const keyBase64 = arg("key") ?? process.env.SUITE_MINIAPP_KEY;
const out = arg("out") ?? `${id}.miniapp`;
const contractVersion = Number(arg("contract") ?? 1);
const minimumSuperappVersion = arg("min-superapp");
const independent = args.includes("--independent");
/** `--publisher-key <base64> [--publisher-id <id>]` carries who published the miniapp. */
const publisherKey = arg("publisher-key");
const publisherId = arg("publisher-id");
/** `--network https://one.example,wss://two.example` is the exact-origin allowlist (S4.4). */
const networkAllow = (arg("network") ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
/**
 * Always `isolated`: ADR-0003 withdrew the shared hosting mode, and the contract refuses it. The
 * `--isolated` flag is still accepted so older build invocations do not fail confusingly.
 */
const isolation = "isolated";

/**
 * Capabilities the miniapp declares (ADR-0001). Empty by default, because deny-by-default is the
 * whole point: a miniapp that forgot to ask for anything renders and does nothing else.
 *
 *   --capabilities documents,storage
 */
const capabilities = (arg("capabilities") ?? "")
  .split(",")
  .map((entry) => entry.trim())
  .filter(Boolean);

if (!dir || !id || !name || !version) {
  console.error(
    "Usage: miniapp.mjs --dir <dir> --id <id> --name <name> --version <version> [--key <base64>]",
  );
  process.exit(1);
}

/** Every file under `dir`, as slash-separated miniapp paths. */
function walk(base, current = base, found = {}) {
  for (const name of readdirSync(current)) {
    const full = join(current, name);
    if (statSync(full).isDirectory()) walk(base, full, found);
    else found[relative(base, full).split(sep).join("/")] = new Uint8Array(readFileSync(full));
  }
  return found;
}

const files = walk(dir);
if (!files[entry]) {
  console.error(`Entry ${entry} is not in ${dir}. Files: ${Object.keys(files).join(", ")}`);
  process.exit(1);
}

const manifestFiles = [];
for (const path of Object.keys(files).sort()) {
  manifestFiles.push({ path, sha256: await sha256Hex(files[path]), bytes: files[path].byteLength });
}

const core = {
  format: "suite.miniapp",
  id,
  name,
  version,
  ...(publisherKey === undefined
    ? {}
    : {
        publisher: { ...(publisherId === undefined ? {} : { id: publisherId }), key: publisherKey },
      }),
  entry,
  contractVersion,
  ...(minimumSuperappVersion === undefined
    ? {}
    : { minimumSuperappVersion: Number(minimumSuperappVersion) }),
  independent,
  isolation,
  capabilities,
  ...(networkAllow.length === 0 ? {} : { network: { allow: networkAllow } }),
  files: manifestFiles,
};

if (!keyBase64) {
  console.error(
    "No signing key. Set --key <base64> or SUITE_MINIAPP_KEY.\n" +
      "Generate one with `pnpm miniapp:keygen`. A miniapp that is not signed is not installable, by design.",
  );
  process.exit(1);
}

const rawKey = Uint8Array.from(Buffer.from(keyBase64, "base64"));
const privateKey = await crypto.subtle.importKey("pkcs8", rawKey, { name: "Ed25519" }, false, [
  "sign",
]);
const signature = await crypto.subtle.sign(
  { name: "Ed25519" },
  privateKey,
  canonicalManifestBytes(core),
);

const manifest = { ...core, signature: bytesToBase64(new Uint8Array(signature)) };

const archive = zipSync(
  {
    "miniapp.json": new TextEncoder().encode(JSON.stringify(manifest, null, 2)),
    ...files,
  },
  { level: 6 },
);

writeFileSync(out, archive);
const total = manifestFiles.reduce((sum, file) => sum + file.bytes, 0);
console.log(
  `${out}  ${manifestFiles.length} files  ${(total / 1024).toFixed(1)} KiB  id=${id} v${version}`,
);
