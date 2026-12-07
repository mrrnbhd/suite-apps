import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { generateMiniappKeyPair } from "@suite/miniapp";
import { ROOT } from "./lib/keys.mjs";
import {
  archivePathFor,
  ensureSuperappModules,
  entryProblems,
  gateSigningKey,
  inspectArchive,
  packRowOutcome,
  provePack,
} from "./lib/packProof.mjs";
import { bundleMiniapp, explicitKeySupplied, resolveExpectedPublicKey } from "./miniapp.mjs";

const roots = [];

function sourceMiniapp() {
  const directory = mkdtempSync(join(tmpdir(), "suite-pack-proof-"));
  roots.push(directory);
  mkdirSync(join(directory, "assets"));
  writeFileSync(
    join(directory, "miniapp.json"),
    JSON.stringify({
      id: "demo-miniapp",
      name: "Demo Miniapp",
      version: "1.2.3",
      entry: "index.html",
      contractVersion: 1,
      capabilities: ["documents"],
    }),
  );
  writeFileSync(
    join(directory, "index.html"),
    '<!doctype html><script type="module" src="./assets/app.js"></script>',
  );
  writeFileSync(join(directory, "assets", "app.js"), "console.log('demo');");
  return directory;
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function entryPage(policy, quote = '"') {
  const encoder = new TextEncoder();
  return new Map([
    [
      "index.html",
      encoder.encode(
        `<!doctype html><meta http-equiv=${quote}Content-Security-Policy${quote} content="${policy}"><script type="module" src="./app.js"></script>`,
      ),
    ],
  ]);
}

describe("the gate pack proof", () => {
  it("does not cache a failed superapp build", async () => {
    const root = mkdtempSync(join(tmpdir(), "suite-pack-modules-"));
    roots.push(root);
    const first = await ensureSuperappModules(root, { reuseExisting: true });
    assert.equal(first.ok, false);

    mkdirSync(join(root, "superapps", "desk", "dist"), { recursive: true });
    writeFileSync(join(root, "superapps", "desk", "dist", "installedMiniapps.js"), "");
    const second = await ensureSuperappModules(root, { reuseExisting: true });
    assert.equal(second.ok, true);
  });

  it("defaults to the repository root, not scripts/", () => {
    assert.ok(existsSync(join(ROOT, "superapps", "desk")));
    assert.equal(
      archivePathFor({ app: "demo", devDir: "miniapps/demo/.dev" }, "1.2.3"),
      join(ROOT, "miniapps", "demo", ".dev", "demo-1.2.3.suiteminiapp"),
    );
  });

  it("applies the superapp's network policy to the entry", () => {
    const sealedSelf = entryPage("default-src 'self'; connect-src 'self';");
    const sealedNone = entryPage("default-src 'none'; connect-src 'none';");
    const remote = entryPage("default-src 'self'; connect-src https://api.example;");

    assert.deepEqual(entryProblems({ entry: "index.html" }, sealedSelf), []);
    assert.deepEqual(entryProblems({ entry: "index.html" }, sealedNone), []);
    assert.deepEqual(
      entryProblems(
        { entry: "index.html" },
        entryPage("default-src 'self'; connect-src 'self';", "'"),
      ),
      [],
    );
    assert.match(
      entryProblems({ entry: "index.html" }, remote).join("; "),
      /does not seal the network/u,
    );
    assert.deepEqual(
      entryProblems(
        {
          entry: "index.html",
          capabilities: ["network"],
          network: { allow: ["https://api.example"] },
        },
        remote,
      ),
      [],
    );
    assert.match(
      entryProblems({ entry: "index.html", capabilities: ["network"] }, remote).join("; "),
      /exact-origin/u,
    );
  });

  it("fails the row when the pack proof failed", () => {
    assert.deepEqual(
      packRowOutcome({ checkOk: true, proof: { ok: false, detail: "bad signature" } }),
      {
        ok: false,
        detail: "pack proof failed: bad signature",
      },
    );
    assert.deepEqual(packRowOutcome({ checkOk: true, proof: { ok: true } }), {
      ok: true,
      detail: "passed",
    });
    assert.deepEqual(packRowOutcome({ checkOk: false, proof: { ok: true } }), {
      ok: false,
      detail: "repository checks failed",
    });
  });

  it("refuses an archive signed by a key other than the expected one", async () => {
    const directory = sourceMiniapp();
    const signing = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const outPath = join(directory, "demo.suiteminiapp");
    await bundleMiniapp({
      directory,
      privateKeyBase64: signing.secretKeyBase64,
      expectedPublicKeyBase64: signing.publicKeyBase64,
      outPath,
    });

    const wrong = await inspectArchive(outPath, other.publicKeyBase64);
    assert.equal(wrong.signature, false);

    const right = await inspectArchive(outPath, signing.publicKeyBase64);
    assert.equal(right.signature, true);
  });

  it("returns a structured failure when signing is null", async () => {
    const proof = await provePack(
      { app: "demo", repo: "demo", name: "Demo", sourceManifest: "unused", devDir: "unused" },
      { signing: null },
    );
    assert.equal(proof.ok, false);
    assert.match(proof.detail, /no expected public key/u);
  });

  it("fails cleanly when the source manifest has no version", async () => {
    const root = mkdtempSync(join(tmpdir(), "suite-pack-source-"));
    roots.push(root);
    mkdirSync(join(root, "miniapps", "demo", "pack"), { recursive: true });
    writeFileSync(
      join(root, "miniapps", "demo", "pack", "miniapp.json"),
      JSON.stringify({ id: "demo" }),
    );
    const proof = await provePack(
      {
        app: "demo",
        repo: "demo",
        name: "Demo",
        sourceManifest: "miniapps/demo/pack/miniapp.json",
        devDir: "miniapps/demo/.dev",
      },
      { root, signing: { mode: "pinned", expectedPublicKeyBase64: "unused" } },
    );
    assert.equal(proof.ok, false);
    assert.equal(proof.buildOk, false);
    assert.match(proof.detail, /has no version/u);
  });

  it("refuses a hostile version before using it in a path", async () => {
    const root = mkdtempSync(join(tmpdir(), "suite-pack-source-"));
    roots.push(root);
    mkdirSync(join(root, "miniapps", "demo", "pack"), { recursive: true });
    writeFileSync(
      join(root, "miniapps", "demo", "pack", "miniapp.json"),
      JSON.stringify({ id: "demo", version: "../../x" }),
    );
    const proof = await provePack(
      {
        app: "demo",
        repo: "demo",
        name: "Demo",
        sourceManifest: "miniapps/demo/pack/miniapp.json",
        devDir: "miniapps/demo/.dev",
      },
      { root, signing: { mode: "pinned", expectedPublicKeyBase64: "unused" } },
    );
    assert.equal(proof.ok, false);
    assert.equal(proof.buildOk, false);
    assert.match(proof.detail, /unsafe version/u);
  });

  it("marks a build-less proof with no archive as missing", async () => {
    const root = mkdtempSync(join(tmpdir(), "suite-pack-source-"));
    roots.push(root);
    mkdirSync(join(root, "miniapps", "demo", "pack"), { recursive: true });
    writeFileSync(
      join(root, "miniapps", "demo", "pack", "miniapp.json"),
      JSON.stringify({ id: "demo", version: "1.2.3" }),
    );
    const proof = await provePack(
      {
        app: "demo",
        repo: "demo",
        name: "Demo",
        sourceManifest: "miniapps/demo/pack/miniapp.json",
        devDir: "miniapps/demo/.dev",
      },
      { root, build: false, signing: { mode: "pinned", expectedPublicKeyBase64: "unused" } },
    );
    assert.equal(proof.ok, false);
    assert.equal(proof.archiveMissing, true);
  });

  it("shares one gate key between concurrent callers", async () => {
    const [first, second] = await Promise.all([gateSigningKey(), gateSigningKey()]);
    assert.equal(first.expectedPublicKeyBase64, second.expectedPublicKeyBase64);
    assert.equal(first.privateKeyBase64, second.privateKeyBase64);
  });

  it("honours --gate-proof only with an explicit key", async () => {
    const signing = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();

    assert.equal(
      resolveExpectedPublicKey({
        privateKeyBase64: signing.secretKeyBase64,
        pinnedPublicKeyBase64: null,
        gateProofPublicKeyBase64: signing.publicKeyBase64,
        keySupplied: true,
      }),
      signing.publicKeyBase64,
    );
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: null,
          gateProofPublicKeyBase64: signing.publicKeyBase64,
          keySupplied: false,
        }),
      /gate-only flag.*needs an explicit --key or the gate/u,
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
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: null,
          gateProofPublicKeyBase64: other.publicKeyBase64,
          keySupplied: true,
        }),
      /does not match the --gate-proof public key/u,
    );
    assert.throws(
      () =>
        resolveExpectedPublicKey({
          privateKeyBase64: signing.secretKeyBase64,
          pinnedPublicKeyBase64: signing.publicKeyBase64,
          gateProofPublicKeyBase64: signing.publicKeyBase64,
          keySupplied: true,
        }),
      /refuses the pinned release key/u,
    );
  });
});
