import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  generateMiniappKeyPair,
  parseMiniappManifest,
  publisherKeyDigest,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "@suite/miniapp";
import { readMiniappArchive } from "@suite/superapp-runtime/superapp";
import {
  bundleMiniapp,
  explicitKeySupplied,
  publicKeyOfSigningKey,
  resolveBuilderSigningKey,
  resolveExpectedPublicKey,
} from "./miniapp.mjs";

const decoder = new TextDecoder();

const roots = [];

/** A source miniapp: the development manifest and two payload files, one nested. */
function sourceMiniapp() {
  const directory = mkdtempSync(join(tmpdir(), "suite-miniapp-"));
  roots.push(directory);
  mkdirSync(join(directory, "assets"));
  writeFileSync(
    join(directory, "miniapp.json"),
    JSON.stringify(
      {
        id: "demo-miniapp",
        name: "Demo Miniapp",
        description: "Demo miniapp for the boundary tests.",
        version: "1.2.3",
        entry: "index.html",
        contractVersion: 1,
        capabilities: ["documents"],
      },
      null,
      2,
    ),
  );
  writeFileSync(join(directory, "index.html"), "<!doctype html><title>Demo</title>");
  writeFileSync(join(directory, "assets", "app.js"), "console.log('demo');");
  return directory;
}

async function readArchive(path) {
  return readMiniappArchive(new Uint8Array(readFileSync(path)));
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("bundleMiniapp", () => {
  it("builds a signed archive whose manifest names every payload file", async () => {
    const directory = sourceMiniapp();
    const keys = await generateMiniappKeyPair();
    const outPath = join(directory, "demo-miniapp.suiteminiapp");

    const built = await bundleMiniapp({
      directory,
      privateKeyBase64: keys.secretKeyBase64,
      expectedPublicKeyBase64: keys.publicKeyBase64,
      outPath,
    });

    assert.equal(built.outPath, outPath);
    assert.equal(built.manifest.id, "demo-miniapp");
    assert.equal(built.manifest.version, "1.2.3");
    assert.equal(built.manifest.contractVersion, 1);
    assert.equal(built.manifest.description, "Demo miniapp for the boundary tests.");
    // The manifest names the publisher key the superapp verifies against its trust
    // store; here it is an ephemeral key, so the id is that key's digest.
    assert.deepEqual(built.manifest.publisher, {
      id: await publisherKeyDigest(keys.publicKeyBase64),
      key: keys.publicKeyBase64,
    });

    // The development manifest is the declaration, not a payload file.
    assert.deepEqual(
      built.manifest.files.map((file) => file.path),
      ["assets/app.js", "index.html"],
    );

    const archive = await readArchive(outPath);
    assert.equal(archive.files.has("miniapp.json"), false);
    assert.deepEqual([...archive.files.keys()].sort(), ["assets/app.js", "index.html"]);

    const parsed = parseMiniappManifest(JSON.parse(decoder.decode(archive.manifestBytes)));
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.value.files, built.manifest.files);
    assert.equal(parsed.value.description, "Demo miniapp for the boundary tests.");

    assert.equal(await verifyMiniappSignature(parsed.value, keys.publicKeyBase64), true);
    const mismatches = await verifyMiniappFiles(
      parsed.value,
      async (path) => archive.files.get(path) ?? null,
    );
    assert.deepEqual(mismatches, []);

    const checksum = readFileSync(`${outPath}.sha256`, "utf8");
    assert.equal(checksum, `${built.sha256}  demo-miniapp.suiteminiapp\n`);
    assert.equal(built.sha256, await shaOf(readFileSync(outPath)));
  });

  it("carries optional capabilities into the signed manifest", async () => {
    const directory = sourceMiniapp();
    const source = JSON.parse(readFileSync(join(directory, "miniapp.json"), "utf8"));
    source.optionalCapabilities = ["commands"];
    writeFileSync(join(directory, "miniapp.json"), JSON.stringify(source));
    const keys = await generateMiniappKeyPair();
    const outPath = join(directory, "optional.suiteminiapp");

    const built = await bundleMiniapp({
      directory,
      privateKeyBase64: keys.secretKeyBase64,
      expectedPublicKeyBase64: keys.publicKeyBase64,
      outPath,
    });

    // A superapp that lacks an optional capability still installs the miniapp; dropping
    // the field would make the signed manifest claim the miniapp never uses it.
    assert.deepEqual(built.manifest.optionalCapabilities, ["commands"]);
    const archive = await readArchive(outPath);
    const parsed = parseMiniappManifest(JSON.parse(decoder.decode(archive.manifestBytes)));
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.deepEqual(parsed.value.optionalCapabilities, ["commands"]);
  });

  it("refuses a source manifest that names another publisher key", async () => {
    const directory = sourceMiniapp();
    const keys = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    writeFileSync(
      join(directory, "miniapp.json"),
      JSON.stringify({
        id: "demo-miniapp",
        name: "Demo Miniapp",
        version: "1.2.3",
        entry: "index.html",
        contractVersion: 1,
        capabilities: ["documents"],
        publisher: { id: "acme", key: other.publicKeyBase64 },
      }),
    );

    await assert.rejects(
      bundleMiniapp({
        directory,
        privateKeyBase64: keys.secretKeyBase64,
        expectedPublicKeyBase64: keys.publicKeyBase64,
        outPath: join(directory, "refused.suiteminiapp"),
      }),
      /publisher key that is not the signing key/u,
    );
  });

  it("refuses a key whose public half is not the expected one", async () => {
    const directory = sourceMiniapp();
    const signing = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const outPath = join(directory, "refused.suiteminiapp");

    await assert.rejects(
      bundleMiniapp({
        directory,
        privateKeyBase64: signing.secretKeyBase64,
        expectedPublicKeyBase64: other.publicKeyBase64,
        outPath,
      }),
      /does not match the expected public key/u,
    );
    assert.equal(existsSync(outPath), false);
  });

  it("keeps a file named __proto__ in the manifest and the archive", async () => {
    const directory = sourceMiniapp();
    writeFileSync(join(directory, "__proto__"), "proto payload");
    const keys = await generateMiniappKeyPair();
    const outPath = join(directory, "proto.suiteminiapp");

    const built = await bundleMiniapp({
      directory,
      privateKeyBase64: keys.secretKeyBase64,
      expectedPublicKeyBase64: keys.publicKeyBase64,
      outPath,
    });

    const manifestPaths = built.manifest.files.map((file) => file.path);
    assert.deepEqual(manifestPaths, ["__proto__", "assets/app.js", "index.html"]);

    const archive = await readArchive(outPath);
    const archivePaths = [...archive.files.keys()];
    assert.deepEqual(
      archivePaths.filter((path) => path === "__proto__"),
      ["__proto__"],
    );
    assert.equal(decoder.decode(archive.files.get("__proto__")), "proto payload");
  });

  it("does not hash a previous build written inside the source directory", async () => {
    const directory = sourceMiniapp();
    const keys = await generateMiniappKeyPair();
    const outPath = join(directory, "demo-miniapp.suiteminiapp");

    const first = await bundleMiniapp({
      directory,
      privateKeyBase64: keys.secretKeyBase64,
      expectedPublicKeyBase64: keys.publicKeyBase64,
      outPath,
    });
    const second = await bundleMiniapp({
      directory,
      privateKeyBase64: keys.secretKeyBase64,
      expectedPublicKeyBase64: keys.publicKeyBase64,
      outPath,
    });

    // The archive and its .sha256 are build output, not payload. A second run
    // must produce the same manifest, not one that hashes the first run.
    assert.deepEqual(
      second.manifest.files.map((file) => file.path),
      ["assets/app.js", "index.html"],
    );
    assert.deepEqual(second.manifest.files, first.manifest.files);
    const archive = await readArchive(outPath);
    assert.deepEqual([...archive.files.keys()].sort(), ["assets/app.js", "index.html"]);
  });
});

describe("the signing-key resolver", () => {
  it("requires an explicit key source for a gate proof", async () => {
    const signing = await generateMiniappKeyPair();
    assert.equal(
      explicitKeySupplied({
        keyFlag: "key",
        gateProofPublicKeyBase64: undefined,
        env: {},
      }),
      true,
    );
    assert.equal(
      explicitKeySupplied({
        keyFlag: undefined,
        gateProofPublicKeyBase64: signing.publicKeyBase64,
        env: { SUITE_MINIAPP_KEY: signing.secretKeyBase64 },
      }),
      true,
    );
    assert.equal(
      explicitKeySupplied({
        keyFlag: undefined,
        gateProofPublicKeyBase64: signing.publicKeyBase64,
        env: {},
      }),
      false,
    );
  });

  it("keeps the pinned path for a normal build", async () => {
    const signing = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const publicHalf = publicKeyOfSigningKey(signing.secretKeyBase64);
    assert.equal(publicHalf, signing.publicKeyBase64);
    assert.equal(
      resolveExpectedPublicKey({
        privateKeyBase64: signing.secretKeyBase64,
        pinnedPublicKeyBase64: publicHalf,
        gateProofPublicKeyBase64: undefined,
        keySupplied: false,
      }),
      publicHalf,
    );
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: other.publicKeyBase64,
          gateProofPublicKeyBase64: undefined,
          keySupplied: false,
        }),
      /does not match SUITE_MINIAPP_PUBLIC_KEY/u,
    );
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: "",
          gateProofPublicKeyBase64: undefined,
          keySupplied: false,
        }),
      /nothing to check the key against/u,
    );
  });

  it("requires the pin before accepting a gate proof", async () => {
    const signing = await generateMiniappKeyPair();
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: null,
          gateProofPublicKeyBase64: signing.publicKeyBase64,
          keySupplied: true,
        }),
      /a gate proof needs the pin/u,
    );
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: "",
          gateProofPublicKeyBase64: signing.publicKeyBase64,
          keySupplied: true,
        }),
      /a gate proof needs the pin/u,
    );
  });

  it("lets a builder sign with a throwaway key but not the release key", async () => {
    const signing = await generateMiniappKeyPair();
    const pinnedRelease = await generateMiniappKeyPair();
    const publicHalf = publicKeyOfSigningKey(signing.secretKeyBase64);

    assert.equal(
      resolveBuilderSigningKey({
        privateKeyBase64: signing.secretKeyBase64,
        pinnedPublicKeyBase64: pinnedRelease.publicKeyBase64,
        gateProofPublicKeyBase64: publicHalf,
        keySupplied: true,
      }),
      publicHalf,
    );
    assert.throws(
      () =>
        resolveBuilderSigningKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: publicHalf,
          gateProofPublicKeyBase64: publicHalf,
          keySupplied: true,
        }),
      /refuses the pinned release key/u,
    );
  });
});

describe("the miniapp pin", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const pinFile = "packages/miniapp/src/pinnedKey.ts";

  it("has one source, which the phone imports rather than repeats", () => {
    const pinSource = readFileSync(join(root, pinFile), "utf8");
    const match = /SUITE_MINIAPP_PUBLIC_KEY\s*=\s*"([^"]+)"/u.exec(pinSource);
    assert.ok(match, `${pinFile} does not declare SUITE_MINIAPP_PUBLIC_KEY`);
    const pinned = match[1];

    const goSource = readFileSync(join(root, "superapps/go/src/superapp/miniapps.ts"), "utf8");
    assert.match(goSource, /from "@suite\/miniapp\/pinned-key"/u);
    assert.match(goSource, /SUITE_MINIAPP_PUBLIC_KEY/u);
    assert.equal(
      goSource.includes(pinned),
      false,
      "superapps/go/src/superapp/miniapps.ts repeats the pinned key instead of importing it",
    );

    // The key tooling must read that same constant, or `pnpm keys status` would check another pin.
    const librarySource = readFileSync(join(root, "scripts/lib/keys.mjs"), "utf8");
    assert.match(librarySource, /pinFile: "packages\/miniapp\/src\/pinnedKey.ts"/u);
    assert.match(librarySource, /pinName: "SUITE_MINIAPP_PUBLIC_KEY"/u);
  });
});

/** The digest rule the archive checksum promises, independent of the code that wrote it. */
async function shaOf(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
