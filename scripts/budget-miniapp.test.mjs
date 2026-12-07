import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  generateMiniappKeyPair,
  parseMiniappManifest,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "@suite/miniapp";
import { readMiniappArchive } from "@suite/superapp-runtime/superapp";
import { injectPrelude, manifestFor } from "./budget-miniapp.mjs";
import {
  bundleMiniapp,
  publicKeyOfSigningKey,
  resolveBuilderSigningKey,
  resolveExpectedPublicKey,
} from "./miniapp.mjs";

const decoder = new TextDecoder();
const roots = [];

/** The directory Vite hands to `bundleMiniapp`, byte for byte in miniature. */
function sourceMiniapp() {
  const directory = mkdtempSync(join(tmpdir(), "suite-budget-miniapp-"));
  roots.push(directory);
  mkdirSync(join(directory, "assets"));
  writeFileSync(
    join(directory, "miniapp.json"),
    JSON.stringify(
      {
        id: "budget",
        name: "Suite Budget",
        version: "0.1.0",
        entry: "index.html",
        contractVersion: 1,
        capabilities: ["documents", "files"],
        documents: [{ id: "budget", format: "suite.budget.snapshot", version: 1, mode: "multi" }],
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(directory, "index.html"),
    '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'self\';"><script type="module" src="./assets/index-abc123.js"></script>',
  );
  writeFileSync(join(directory, "prelude.js"), "console.log('prelude');");
  writeFileSync(join(directory, "assets", "index-abc123.js"), "console.log('budget');");
  return directory;
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("the signed Budget miniapp", () => {
  it("round-trips with an ephemeral key and verifies against its public half", async () => {
    const directory = sourceMiniapp();
    const keys = await generateMiniappKeyPair();
    const outPath = join(directory, "budget.suiteminiapp");

    const built = await bundleMiniapp({
      directory,
      privateKeyBase64: keys.secretKeyBase64,
      expectedPublicKeyBase64: keys.publicKeyBase64,
      outPath,
    });

    assert.equal(built.manifest.id, "budget");
    assert.equal(built.manifest.contractVersion, 1);
    assert.deepEqual(built.manifest.capabilities, ["documents", "files"]);
    // The superapp stamps the schema this declaration names into the envelope, so
    // the signed manifest must carry it, not only the source manifest.
    assert.deepEqual(built.manifest.documents, [
      { id: "budget", format: "suite.budget.snapshot", version: 1, mode: "multi" },
    ]);
    assert.equal(built.manifest.contributions, undefined);
    assert.deepEqual(
      built.manifest.files.map((file) => file.path),
      ["assets/index-abc123.js", "index.html", "prelude.js"],
    );

    const archive = await readMiniappArchive(new Uint8Array(readFileSync(outPath)));
    assert.equal(archive.files.has("miniapp.json"), false);
    assert.equal(decoder.decode(archive.files.get("prelude.js")), "console.log('prelude');");

    const parsed = parseMiniappManifest(JSON.parse(decoder.decode(archive.manifestBytes)));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(await verifyMiniappSignature(parsed.value, keys.publicKeyBase64), true);
      assert.deepEqual(parsed.value.documents, built.manifest.documents);
      assert.deepEqual(
        await verifyMiniappFiles(parsed.value, async (path) => archive.files.get(path) ?? null),
        [],
      );
      // Another key is not this miniapp's publisher.
      const other = await generateMiniappKeyPair();
      assert.equal(await verifyMiniappSignature(parsed.value, other.publicKeyBase64), false);
    }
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
  });

  it("the builder refuses the pinned release key as a gate proof", async () => {
    const signing = await generateMiniappKeyPair();
    const publicHalf = publicKeyOfSigningKey(signing.secretKeyBase64);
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

  it("the shared resolver keeps the pinned path", async () => {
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
});

describe("the generated entry page", () => {
  it("puts the prelude before the app script and keeps Vite's page", () => {
    const html = injectPrelude(
      '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'self\';"><link rel="stylesheet" href="./assets/index.css"><script type="module" crossorigin src="./assets/index-abc.js"></script>',
    );
    assert.ok(html.indexOf("./prelude.js") < html.indexOf("./assets/index-abc.js"));
    assert.match(html, /rel="stylesheet"/u);
    assert.equal(injectPrelude(html), html, "injection is idempotent");
  });

  it("refuses an entry with no module script or no miniapp CSP", () => {
    assert.throws(
      () =>
        injectPrelude(
          "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; connect-src 'self';\"><p>empty</p>",
        ),
      /no module script/u,
    );
    assert.throws(
      () => injectPrelude('<script type="module" src="./app.js"></script>'),
      /no Content-Security-Policy/u,
    );
    assert.throws(
      () =>
        injectPrelude(
          '<meta http-equiv="Content-Security-Policy" content="default-src *"><script type="module" src="./app.js"></script>',
        ),
      /CSP must name/u,
    );
  });

  it("records the requested version without mutating the source", () => {
    const source = { id: "budget", version: "0.1.0" };
    assert.equal(manifestFor(source, "1.2.3").version, "1.2.3");
    assert.equal(source.version, "0.1.0");
  });
});
