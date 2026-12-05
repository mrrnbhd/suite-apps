import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import {
  generateMiniappKeyPair,
  miniappIndexDigest,
  parseMiniappIndexJson,
  publisherKeyFingerprint,
  verifyBytes,
  verifyMiniappIndex,
} from "@suite/miniapp";
import { CARD_FORMAT, CARD_VERSION, MINIAPP_CARD_META } from "./lib/miniappCard.mjs";
import { bundleMiniapp } from "./miniapp.mjs";
import {
  NO_MINIAPPS_MESSAGE,
  prepareIndex,
  publishPrepared,
  splitCommandLine,
} from "./release-index.mjs";

const roots = [];

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "suite-release-index-"));
  roots.push(root);
  return root;
}

/** One signed .suiteminiapp and card fixture, plus a build command that copies them into place. */
async function fixtureMiniapp(
  root,
  {
    id = "demo",
    name = "Demo",
    version = "0.1.0",
    description = "A miniapp for the release-index test.",
    capabilities = ["documents"],
    platforms = ["desktop"],
    shelf = 1,
  } = {},
) {
  const source = join(root, `${id}-source`);
  mkdirSync(join(source, "assets"), { recursive: true });
  writeFileSync(
    join(source, "miniapp.json"),
    JSON.stringify({
      id,
      name,
      version,
      description,
      entry: "index.html",
      contractVersion: 1,
      capabilities,
      platforms,
    }),
  );
  writeFileSync(join(source, "index.html"), `<!doctype html><title>${name}</title>`);
  writeFileSync(join(source, "assets", "app.js"), `console.log(${JSON.stringify(id)});`);

  const keys = await generateMiniappKeyPair();
  const archive = join(root, `${id}-${version}.suiteminiapp`);
  const card = join(root, `${id}-${version}.card.json`);
  await bundleMiniapp({
    directory: source,
    privateKeyBase64: keys.secretKeyBase64,
    expectedPublicKeyBase64: keys.publicKeyBase64,
    outPath: archive,
  });
  writeFileSync(
    card,
    `${JSON.stringify(
      {
        format: CARD_FORMAT,
        version: CARD_VERSION,
        id,
        miniappVersion: version,
        name,
        description,
        shelf,
        icon: MINIAPP_CARD_META.canvas.icon,
      },
      null,
      2,
    )}\n`,
  );

  const miniappsDir = join(root, "miniapps");
  const staged = join(miniappsDir, `${id}-${version}.suiteminiapp`);
  const stagedCard = join(miniappsDir, `${id}-${version}.card.json`);
  const builder = join(root, `stage-${id}.mjs`);
  writeFileSync(
    builder,
    `import { mkdirSync, copyFileSync } from "node:fs";\n` +
      `mkdirSync(${JSON.stringify(miniappsDir)}, { recursive: true });\n` +
      `copyFileSync(${JSON.stringify(archive)}, ${JSON.stringify(staged)});\n` +
      `copyFileSync(${JSON.stringify(card)}, ${JSON.stringify(stagedCard)});\n`,
  );
  return {
    archive,
    card,
    miniappsDir,
    build: `${process.execPath} ${builder}`,
    keys,
  };
}

const GENERATED_AT = new Date("2026-01-01T00:00:00.000Z");
const NOW = new Date("2026-01-15T00:00:00.000Z");

describe("a --build value", () => {
  it("is a program and an argument list, never shell syntax", () => {
    assert.deepEqual(splitCommandLine("pnpm budget:miniapp --out dir/a.suiteminiapp"), [
      "pnpm",
      "budget:miniapp",
      "--out",
      "dir/a.suiteminiapp",
    ]);
    // Shell operators are ordinary arguments now; nothing here opens a pipe or
    // runs a second command.
    assert.deepEqual(splitCommandLine("node build.mjs | tee log"), [
      "node",
      "build.mjs",
      "|",
      "tee",
      "log",
    ]);
  });

  it("keeps a quoted argument whole and refuses an unbalanced quote", () => {
    assert.deepEqual(splitCommandLine(`node build.mjs --out "a path/x.suiteminiapp"`), [
      "node",
      "build.mjs",
      "--out",
      "a path/x.suiteminiapp",
    ]);
    assert.throws(() => splitCommandLine(`node build.mjs "unfinished`), /unbalanced quote/u);
    assert.throws(() => splitCommandLine("  "), /empty/u);
  });
});

describe("release catalogue index", () => {
  // spec: S12.2
  it("stages an index from the built archive and verifies against the operator key", async () => {
    const root = workspace();
    const fixture = await fixtureMiniapp(root);
    const operator = await generateMiniappKeyPair();
    const outDir = join(root, "out");

    const staged = await prepareIndex({
      builds: [fixture.build],
      miniappsDir: fixture.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
      now: GENERATED_AT,
      log: () => {},
    });

    assert.equal(staged.prepared, true);
    assert.equal(staged.index.sequence, 1);
    assert.equal(staged.index.entries.length, 1);
    assert.match(staged.index.expires, /^2026-01-31T00:00:00\.000Z$/u);
    assert.equal(staged.index.entries[0]?.id, "demo");
    assert.equal(
      staged.index.entries[0]?.archive.url,
      "https://flatpak.suite.run/miniapps/demo-0.1.0.suiteminiapp",
    );

    const text = readFileSync(join(outDir, "index.json"), "utf8");
    const parsed = parseMiniappIndexJson(text);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const verified = await verifyMiniappIndex(parsed.value, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
    });
    assert.equal(verified.ok, true);

    // The detached signature covers the exact file bytes, not the canonical form.
    const signature = readFileSync(join(outDir, "index.json.sig"), "utf8").trim();
    assert.equal(
      verifyBytes(new TextEncoder().encode(text), signature, operator.publicKeyBase64),
      true,
    );

    const metadata = JSON.parse(readFileSync(join(outDir, "index-release.json"), "utf8"));
    assert.equal(metadata.sequence, 1);
    assert.equal(metadata.fingerprint, await publisherKeyFingerprint(operator.publicKeyBase64));
    assert.equal(metadata.url, "https://flatpak.suite.run/index.json");
    assert.equal(metadata.signatureUrl, "https://flatpak.suite.run/index.json.sig");
    assert.deepEqual(metadata.cards, ["demo-0.1.0.card.json"]);
    assert.deepEqual(staged.cards, [join(fixture.miniappsDir, "demo-0.1.0.card.json")]);

    // A second publication chains from the first.
    const next = await prepareIndex({
      builds: [fixture.build],
      miniappsDir: fixture.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
      priorIndex: text,
      now: new Date("2026-06-02T00:00:00.000Z"),
      log: () => {},
    });
    assert.equal(next.prepared, true);
    assert.equal(next.index.sequence, 2);
    assert.equal(next.index.previous, await miniappIndexDigest(parsed.value));
  });

  // spec: S12.2 — a rebuild of an unchanged version reuses the published bytes.
  it("reuses a published miniapp when the rebuilt digest matches", async () => {
    const root = workspace();
    const fixture = await fixtureMiniapp(root);
    const operator = await generateMiniappKeyPair();
    const fingerprint = await publisherKeyFingerprint(operator.publicKeyBase64);
    const outDir = join(root, "out");
    await prepareIndex({
      builds: [fixture.build],
      miniappsDir: fixture.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: fingerprint,
      now: GENERATED_AT,
      log: () => {},
    });

    const messages = [];
    const nextDir = join(root, "next");
    const next = await prepareIndex({
      builds: [fixture.build],
      miniappsDir: fixture.miniappsDir,
      outDir: nextDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: fingerprint,
      priorIndex: readFileSync(join(outDir, "index.json"), "utf8"),
      now: new Date("2026-06-02T00:00:00.000Z"),
      log: (line) => messages.push(line),
    });

    assert.equal(next.prepared, true);
    assert.deepEqual(next.reused, ["demo-0.1.0.suiteminiapp"]);
    assert.equal(next.index.entries.length, 1);
    assert.equal(next.index.entries[0]?.id, "demo");
    assert.match(messages.join(""), /reusing published demo 0\.1\.0/u);

    // The archive and card are already on the remote; only the mutable index
    // names are sent again.
    const metadata = JSON.parse(readFileSync(join(nextDir, "index-release.json"), "utf8"));
    assert.deepEqual(metadata.miniappPaths, []);
    assert.deepEqual(metadata.cards, []);
    assert.deepEqual(metadata.reusedMiniapps, ["demo-0.1.0.suiteminiapp"]);

    const calls = [];
    publishPrepared({
      outDir: nextDir,
      bucket: "suite-store",
      distribution: "DISTRIBUTION",
      run: (command, args) => calls.push([command, ...args]),
      log: () => {},
    });
    const uploadTargets = calls
      .filter((call) => call[1] === "s3" && call[2] === "cp")
      .map((call) => call[4]);
    assert.deepEqual(uploadTargets, [
      "s3://suite-store/index.json.sig",
      "s3://suite-store/index.json",
    ]);
  });

  // spec: S12.2 — one changed miniapp does not re-upload the unchanged ones.
  it("uploads only the miniapps that changed", async () => {
    const root = workspace();
    const first = await fixtureMiniapp(root, { id: "demo", version: "0.1.0" });
    const second = await fixtureMiniapp(root, { id: "other", version: "0.1.0" });
    const operator = await generateMiniappKeyPair();
    const fingerprint = await publisherKeyFingerprint(operator.publicKeyBase64);
    const outDir = join(root, "out");
    await prepareIndex({
      builds: [first.build, second.build],
      miniappsDir: first.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: fingerprint,
      now: GENERATED_AT,
      log: () => {},
    });

    // The same demo bytes plus a changed `other` at the same version would be a
    // refusal, so bump it: that is a new entry and must upload.
    const changed = await fixtureMiniapp(root, {
      id: "other",
      version: "0.2.0",
      description: "The second build.",
    });
    const nextDir = join(root, "next");
    const next = await prepareIndex({
      builds: [first.build, changed.build],
      miniappsDir: first.miniappsDir,
      outDir: nextDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: fingerprint,
      priorIndex: readFileSync(join(outDir, "index.json"), "utf8"),
      now: new Date("2026-06-02T00:00:00.000Z"),
      log: () => {},
    });

    assert.deepEqual(next.reused, ["demo-0.1.0.suiteminiapp"]);
    const metadata = JSON.parse(readFileSync(join(nextDir, "index-release.json"), "utf8"));
    assert.deepEqual(metadata.miniapps.sort(), [
      "demo-0.1.0.suiteminiapp",
      "other-0.2.0.suiteminiapp",
    ]);
    assert.equal(metadata.miniappPaths.length, 1);
    assert.match(metadata.miniappPaths[0], /other-0\.2\.0\.suiteminiapp$/u);
    assert.deepEqual(
      next.index.entries.map((entry) => entry.id),
      ["demo", "other"],
    );
  });

  // spec: S12.2
  it("stages all four mobile miniapps with cards and keeps the strict index parseable", async () => {
    const root = workspace();
    const miniapps = [
      {
        id: "canvas",
        name: "Suite Canvas",
        version: "0.1.13",
        description: "A local-first canvas of boards, cards and links.",
        capabilities: ["documents", "files", "recents"],
        shelf: 1,
      },
      {
        id: "planner",
        name: "Suite Planner",
        version: "0.5.2",
        description: "A local-first day plan in one file.",
        capabilities: ["documents", "files", "notifications"],
        shelf: 2,
      },
      {
        id: "budget",
        name: "Suite Budget",
        version: "0.4.2",
        description: "A local-first envelope budget.",
        capabilities: ["documents", "files"],
        shelf: 3,
      },
      {
        id: "help",
        name: "Suite Help",
        version: "0.1.3",
        description: "The repository handbook and code explorer, offline in one miniapp.",
        capabilities: [],
        shelf: 4,
      },
    ];
    const fixtures = [];
    for (const miniapp of miniapps) {
      fixtures.push(
        await fixtureMiniapp(root, {
          ...miniapp,
          platforms: ["desktop", "mobile"],
        }),
      );
    }

    const operator = await generateMiniappKeyPair();
    const outDir = join(root, "four");
    const staged = await prepareIndex({
      builds: fixtures.map((fixture) => fixture.build),
      miniappsDir: fixtures[0].miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
      now: GENERATED_AT,
      log: () => {},
    });

    assert.equal(staged.index.entries.length, 4);
    assert.deepEqual(
      staged.index.entries.map((entry) => entry.id),
      ["budget", "canvas", "help", "planner"],
    );
    assert.equal(staged.cards.length, 4);
    for (const entry of staged.index.entries) {
      assert.deepEqual(entry.platforms, ["desktop", "mobile"]);
      // The signed entry schema is strict: a card must never appear here.
      assert.deepEqual(Object.keys(entry).sort(), [
        "archive",
        "capabilities",
        "contractVersion",
        "description",
        "id",
        "name",
        "platforms",
        "publisher",
        "ring",
        "signature",
        "version",
      ]);
    }

    // The same parser a current stable superapp ships still reads the index.
    const parsed = parseMiniappIndexJson(readFileSync(join(outDir, "index.json"), "utf8"));
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.equal(parsed.value.entries.length, 4);
  });

  // spec: S12.2
  it("publishes the staged index, signature, archives and cards to the same bucket", async () => {
    const root = workspace();
    const fixture = await fixtureMiniapp(root);
    const operator = await generateMiniappKeyPair();
    const outDir = join(root, "out");
    await prepareIndex({
      builds: [fixture.build],
      miniappsDir: fixture.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
      now: GENERATED_AT,
      log: () => {},
    });

    const calls = [];
    const published = publishPrepared({
      outDir,
      bucket: "suite-store",
      distribution: "DISTRIBUTION",
      run: (command, args) => calls.push([command, ...args]),
      log: () => {},
    });

    assert.equal(published.published, true);

    // Order is a contract, not list position: archives, then their cards, then
    // the signature, then the index last. A consumer must never fetch an index
    // that names an archive or card not yet stored.
    const uploadTargets = calls
      .filter((call) => call[1] === "s3" && call[2] === "cp")
      .map((call) => call[4]);
    assert.deepEqual(uploadTargets, [
      "s3://suite-store/miniapps/demo-0.1.0.suiteminiapp",
      "s3://suite-store/miniapps/demo-0.1.0.card.json",
      "s3://suite-store/index.json.sig",
      "s3://suite-store/index.json",
    ]);
    assert.deepEqual(calls.at(-1)?.slice(0, 2), ["aws", "cloudfront"]);

    const text = calls.map((call) => call.join(" ")).join("\n");
    assert.match(text, /cloudfront create-invalidation --distribution-id DISTRIBUTION/u);
    assert.match(text, /\/index\.json/u);
    assert.match(text, /\/index\.json\.sig/u);
  });
});

describe("release catalogue index refusals", () => {
  // spec: S12.2
  it("prints the skip sentence and stages nothing when no miniapp is built", async () => {
    const root = workspace();
    const outDir = join(root, "out");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "index.json"), "stale");

    const messages = [];
    const result = await prepareIndex({
      builds: [],
      outDir,
      log: (line) => messages.push(line),
    });

    assert.deepEqual(result, { prepared: false, reason: NO_MINIAPPS_MESSAGE });
    assert.deepEqual(messages, [`${NO_MINIAPPS_MESSAGE}\n`]);
    // A stale local index must not survive a release that publishes none.
    assert.equal(existsSync(join(outDir, "index.json")), false);
    // A publish with no staged index says the same thing rather than uploading.
    const published = publishPrepared({
      outDir: join(root, "empty"),
      bucket: "suite-store",
      distribution: "DISTRIBUTION",
      run: () => assert.fail("nothing should be uploaded"),
      log: () => {},
    });
    assert.equal(published.published, false);
    assert.equal(published.reason, NO_MINIAPPS_MESSAGE);
  });

  // spec: S12.2
  it("fails loudly when the operator key is missing", async () => {
    const root = workspace();
    const fixture = await fixtureMiniapp(root);
    await assert.rejects(
      prepareIndex({
        builds: [fixture.build],
        miniappsDir: fixture.miniappsDir,
        outDir: join(root, "out"),
        expectedFingerprint: "AA:".repeat(31) + "AA",
        log: () => {},
      }),
      /SUITE_INDEX_KEY/u,
    );
  });

  // spec: S12.2
  it("fails loudly when the fingerprint does not match the pinned value", async () => {
    const root = workspace();
    const fixture = await fixtureMiniapp(root);
    const operator = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    await assert.rejects(
      prepareIndex({
        builds: [fixture.build],
        miniappsDir: fixture.miniappsDir,
        outDir: join(root, "out"),
        privateKey: operator.secretKeyBase64,
        expectedFingerprint: await publisherKeyFingerprint(other.publicKeyBase64),
        log: () => {},
      }),
      /does not match the pinned/u,
    );
  });

  // spec: S12.2
  it("refuses a published index signed by another operator", async () => {
    const root = workspace();
    const fixture = await fixtureMiniapp(root);
    const first = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const outDir = join(root, "out");
    const staged = await prepareIndex({
      builds: [fixture.build],
      miniappsDir: fixture.miniappsDir,
      outDir,
      privateKey: first.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(first.publicKeyBase64),
      now: GENERATED_AT,
      log: () => {},
    });
    assert.equal(staged.prepared, true);

    await assert.rejects(
      prepareIndex({
        builds: [fixture.build],
        miniappsDir: fixture.miniappsDir,
        outDir: join(root, "next"),
        privateKey: other.secretKeyBase64,
        expectedFingerprint: await publisherKeyFingerprint(other.publicKeyBase64),
        priorIndex: readFileSync(join(outDir, "index.json"), "utf8"),
        now: new Date("2026-06-02T00:00:00.000Z"),
        log: () => {},
      }),
      /published index does not verify/u,
    );
  });

  // spec: S12.2 — a version names its bytes; the archive URL is cached immutably.
  it("refuses to republish a version with different bytes", async () => {
    const root = workspace();
    const operator = await generateMiniappKeyPair();
    const outDir = join(root, "out");
    const first = await fixtureMiniapp(root, { description: "The first build." });
    await prepareIndex({
      builds: [first.build],
      miniappsDir: first.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
      now: GENERATED_AT,
      log: () => {},
    });

    // Same id and version, different manifest, so the archive digest changes.
    const secondRoot = workspace();
    const changed = await fixtureMiniapp(secondRoot, { description: "Changed without a bump." });
    await assert.rejects(
      prepareIndex({
        builds: [changed.build],
        miniappsDir: changed.miniappsDir,
        outDir: join(root, "next"),
        privateKey: operator.secretKeyBase64,
        expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
        priorIndex: readFileSync(join(outDir, "index.json"), "utf8"),
        now: new Date("2026-06-02T00:00:00.000Z"),
        log: () => {},
      }),
      /bump the miniapp version/u,
    );
  });

  // spec: S12.2
  it("refuses to publish a miniapp version below the one already published", async () => {
    const root = workspace();
    const operator = await generateMiniappKeyPair();
    const outDir = join(root, "out");
    const first = await fixtureMiniapp(root, { version: "0.2.0" });
    await prepareIndex({
      builds: [first.build],
      miniappsDir: first.miniappsDir,
      outDir,
      privateKey: operator.secretKeyBase64,
      expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
      now: GENERATED_AT,
      log: () => {},
    });

    const older = await fixtureMiniapp(workspace(), { version: "0.1.0" });
    await assert.rejects(
      prepareIndex({
        builds: [older.build],
        miniappsDir: older.miniappsDir,
        outDir: join(root, "next"),
        privateKey: operator.secretKeyBase64,
        expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
        priorIndex: readFileSync(join(outDir, "index.json"), "utf8"),
        now: new Date("2026-06-02T00:00:00.000Z"),
        log: () => {},
      }),
      /never moves a miniapp backwards/u,
    );
  });

  // spec: S12.2
  it("refuses a build list that produced no archive", async () => {
    const root = workspace();
    const operator = await generateMiniappKeyPair();
    await assert.rejects(
      prepareIndex({
        builds: ["true"],
        miniappsDir: join(root, "miniapps"),
        outDir: join(root, "out"),
        privateKey: operator.secretKeyBase64,
        expectedFingerprint: await publisherKeyFingerprint(operator.publicKeyBase64),
        log: () => {},
      }),
      /produced no \.suiteminiapp/u,
    );
  });
});
