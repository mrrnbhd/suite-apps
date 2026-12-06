#!/usr/bin/env node
/**
 * The Windows runner's proof beyond install-and-launch.
 *
 * P5.1 only proves an installer starts the app. This script exercises the parts
 * a Windows PC can prove without a person at the keyboard:
 *
 * 1. the published catalogue index is fetched over HTTPS, verifies against the
 *    pinned operator key, and one of its archives downloads, verifies and
 *    installs into a temporary miniapp root;
 * 2. a generated signed miniapp installs 0.1.0, then 0.2.0, and the scan selects
 *    the newer version while both stay on disk (an update, not an overwrite);
 * 3. the update-feed parser and decision order a same-version slop build by
 *    revision and package time;
 * 4. a local server stands in for the release assets, so the real download,
 *    `.sha256` check and file write run end to end.
 *
 * It uses the built `dist/` modules. Run it after `pnpm --filter @suite/desk
 * build:all` on the Windows runner. No window opens and no app is installed.
 */
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  digestMiniappFiles,
  generateMiniappKeyPair,
  parseMiniappManifest,
  publisherKeyFingerprint,
  signMiniappManifest,
} from "@suite/miniapp";
import { buildMiniappArchive } from "@suite/superapp-runtime/superapp";
import { checkForSlopUpdate, prepareSlopUpdate, silentInstallerArgs } from "../dist/appUpdater.js";
import { catalogueEntry } from "../dist/catalogue.js";
import { catalogueIndexUrlFor, loadCatalogueIndex } from "../dist/indexTrust.js";
import {
  checkMiniappArchive,
  installMiniappArchive,
  loadInstalledMiniapps,
  uninstallMiniappVersion,
} from "../dist/installedMiniapps.js";
import {
  SUPERAPP_CAPABILITIES,
  SUPERAPP_CONTRACT_VERSION,
  SUPERAPP_VERSION,
} from "../dist/miniapps.js";
import { preinstalledTrustStore } from "../dist/publisherTrust.js";
import { decideUpdate, newestSlopUpdate, parseSlopReleases } from "../dist/updateFeed.js";

const encoder = new TextEncoder();

function log(line) {
  process.stdout.write(`[windows-smoke] ${line}\n`);
}

async function temporaryRoot() {
  return mkdtemp(join(tmpdir(), "suite-windows-smoke-"));
}

async function signedArchive(keyPair, version) {
  const files = {
    "index.html": encoder.encode(`<!doctype html><title>Smoke ${version}</title>`),
  };
  const core = {
    format: "suite.miniapp",
    id: "smoke-miniapp",
    name: "Smoke miniapp",
    version,
    entry: "index.html",
    contractVersion: 1,
    publisher: { id: "smoke-publisher", key: keyPair.publicKeyBase64 },
    capabilities: [],
    platforms: ["desktop"],
    files: await digestMiniappFiles(files),
  };
  const manifest = { ...core, signature: signMiniappManifest(core, keyPair.secretKeyBase64) };
  const parsed = parseMiniappManifest(manifest);
  assert.equal(parsed.ok, true, "the smoke manifest is valid");
  return buildMiniappArchive(parsed.value, files);
}

function trustFor(publisher, extra = {}) {
  return {
    publishers: [publisher],
    superappContractVersion: SUPERAPP_CONTRACT_VERSION,
    superappVersion: SUPERAPP_VERSION,
    superappCapabilities: SUPERAPP_CAPABILITIES,
    ...extra,
  };
}

async function proveInstallAndUpdate(root) {
  const keyPair = await generateMiniappKeyPair();
  const publisher = {
    id: "smoke-publisher",
    key: keyPair.publicKeyBase64,
    fingerprint: await publisherKeyFingerprint(keyPair.publicKeyBase64),
    source: "added",
  };
  const trust = trustFor(publisher);
  const miniappsRoot = join(root, "miniapps");

  await installMiniappArchive(await signedArchive(keyPair, "0.1.0"), miniappsRoot, trust);
  await installMiniappArchive(await signedArchive(keyPair, "0.2.0"), miniappsRoot, trust);

  const scan = await loadInstalledMiniapps(miniappsRoot, trust);
  assert.equal(scan.issues.length, 0, `no refused versions: ${JSON.stringify(scan.issues)}`);
  assert.equal(scan.miniapps.length, 1, "one miniapp id is loaded");
  assert.equal(scan.miniapps[0]?.version, "0.2.0", "the newer version is selected");
  assert.equal(scan.versions.length, 2, "the old version stays on disk");

  // A version-only removal is the last lifecycle step. The newer version and
  // its id directory stay, so the miniapp remains loadable after the old one goes.
  await uninstallMiniappVersion(miniappsRoot, "smoke-miniapp", "0.1.0");
  const afterRemove = await loadInstalledMiniapps(miniappsRoot, trust);
  assert.equal(afterRemove.versions.length, 1, "only the removed version left the disk");
  assert.equal(afterRemove.miniapps[0]?.version, "0.2.0", "the newer version still loads");

  const installedView = catalogueEntry(
    {
      id: "smoke-miniapp",
      name: "Smoke miniapp",
      version: "0.2.0",
      description: null,
      entry: "index.html",
      trusted: true,
      refusal: null,
      publisher: { id: publisher.id, fingerprint: publisher.fingerprint },
      capabilities: [],
      platform: { state: "supported", reason: null },
      sizeBytes: 0,
      updateAvailable: false,
      file: null,
      reason: null,
      expectedSha256: null,
      readArchive: async () => new Uint8Array(),
    },
    "0.1.0",
  );
  assert.equal(installedView.updateAvailable, true, "an older install sees an update");
  log("signed miniapp install, update and remove: 0.2.0 remains after 0.1.0 is removed");
}

async function provePublishedCatalogue(root) {
  const url = catalogueIndexUrlFor(process.env);
  assert.ok(url, "the catalogue index is configured");
  const loaded = await loadCatalogueIndex({
    url,
    headRoot: join(root, "trust"),
    fetch: (input, init) => fetch(input, init),
  });
  assert.equal(loaded.ok, true, loaded.ok ? "" : loaded.message);
  log(`published index sequence ${loaded.sequence}: ${loaded.index.miniapps.length} entries`);
  // Until the first miniapp-format publication, the live index is the pre-rename
  // `.suitepack` set. The local signed miniapps already prove install/update, so
  // skip only the remote install for that transitional catalogue. A current
  // `.suiteminiapp` index still has to install one archive.
  const legacyCatalogue = loaded.index.miniapps.every((miniapp) =>
    miniapp.archiveUrl?.endsWith(".suitepack"),
  );

  // The smallest archive is enough to prove fetch -> digest -> signature ->
  // install. A large miniapp would spend minutes of runner time for no new fact.
  const candidates = [...loaded.index.miniapps]
    .filter((miniapp) => miniapp.sizeBytes > 0 && miniapp.sizeBytes <= 8 * 1024 * 1024)
    .sort((left, right) => left.sizeBytes - right.sizeBytes)
    .slice(0, 4);
  assert.ok(candidates.length > 0, "the index names at least one small archive");

  const store = await preinstalledTrustStore();
  const trust = trustFor(store.publishers[0]);
  let installed = null;
  for (const candidate of candidates) {
    let bytes;
    try {
      bytes = await candidate.readArchive();
    } catch (error) {
      log(`skipped ${candidate.id} ${candidate.version}: ${error.message}`);
      continue;
    }
    if (bytes.byteLength !== candidate.sizeBytes) {
      log(`skipped ${candidate.id}: size differs from the index`);
      continue;
    }
    const checked = await checkMiniappArchive(bytes, trust);
    if (!checked.ok) {
      log(`skipped ${candidate.id} ${candidate.version}: ${checked.error.message}`);
      continue;
    }
    installed = await installMiniappArchive(bytes, join(root, "published-miniapps"), trust);
    break;
  }
  if (!installed && legacyCatalogue) {
    log(
      "published catalogue predates the miniapp rename; skipping the remote install until the first new-format publication",
    );
    return;
  }
  assert.ok(installed, "one published first-party archive verified and installed");
  const scan = await loadInstalledMiniapps(join(root, "published-miniapps"), trust);
  assert.equal(scan.miniapps[0]?.id, installed.id, "the installed archive is found on disk");
  log(`published catalogue install: ${installed.id} ${installed.version}`);
}

function proveUpdateFeedDecision() {
  const releases = parseSlopReleases([
    {
      tag_name: "suite-slop-2026.12.04-abc1234",
      published_at: "2026-12-04T18:00:00Z",
      draft: false,
      assets: [
        {
          name: "Suite-Desk-Slop-Setup-0.8.0-slop.exe",
          browser_download_url: "https://example.test/installer",
          size: 10,
        },
        {
          name: "Suite-Desk-Slop-Setup-0.8.0-slop.exe.sha256",
          browser_download_url: "https://example.test/checksum",
          size: 10,
        },
      ],
    },
  ]);
  const candidate = newestSlopUpdate(releases);
  assert.ok(candidate, "the complete slop pair is selected");
  assert.equal(candidate.revision, "abc1234");
  assert.equal(
    decideUpdate(candidate, {
      version: "0.8.0",
      revision: "feed123",
      builtAt: "2026-12-04T10:00:00Z",
    }).available,
    true,
    "a newer commit of the same version is an update",
  );
  assert.equal(
    decideUpdate(candidate, {
      version: "0.8.0",
      revision: "abc1234",
      builtAt: "2026-12-04T10:00:00Z",
    }).available,
    false,
    "the same commit is not an update",
  );
  log("update feed: parses the slop tag, selects the pair, orders by revision/time");
}

async function withLocalAssets(run) {
  const bytes = encoder.encode("a stand-in unsigned installer");
  const sha = (await import("node:crypto")).createHash("sha256").update(bytes).digest("hex");
  const name = "Suite-Desk-Slop-Setup-0.8.0-slop.exe";
  const server = createServer((request, response) => {
    if (request.url === "/checksum") {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end(`${sha}  ${name}\n`);
      return;
    }
    if (request.url === "/installer") {
      response.writeHead(200, { "content-length": String(bytes.byteLength) });
      response.end(bytes);
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    await run({ base, bytes, sha, name });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function proveDownloadAndChecksum(root) {
  await withLocalAssets(async ({ base, bytes, sha, name }) => {
    const prepared = await prepareSlopUpdate({
      candidate: {
        tag: "suite-slop-2026.12.04-abc1234",
        revision: "abc1234",
        publishedAt: "2026-12-04T18:00:00Z",
        version: "0.8.0",
        installer: { name, url: `${base}/installer`, size: bytes.byteLength },
        checksum: { name: `${name}.sha256`, url: `${base}/checksum`, size: 100 },
      },
      dataRoot: join(root, "update"),
    });
    assert.equal(prepared.ok, true, prepared.ok ? "" : prepared.message);
    assert.equal(prepared.sha256, sha);
    assert.deepEqual(new Uint8Array(await readFile(prepared.path)), bytes);
    log(`downloaded installer matched its .sha256 (${sha.slice(0, 12)}…)`);
  });
}

async function proveUpdateCheckWithLocalFeed() {
  // A feed request against the same local server proves the request shape and
  // the parser without needing GitHub on every Windows run.
  const body = JSON.stringify([
    {
      tag_name: "suite-slop-2026.12.04-abc1234",
      published_at: "2026-12-04T18:00:00Z",
      draft: false,
      assets: [
        {
          name: "Suite-Desk-Slop-Setup-0.8.0-slop.exe",
          browser_download_url: "https://example.test/installer",
          size: 10,
        },
        {
          name: "Suite-Desk-Slop-Setup-0.8.0-slop.exe.sha256",
          browser_download_url: "https://example.test/checksum",
          size: 10,
        },
      ],
    },
  ]);
  await withLocalAssets(async () => {
    const server = createServer((request, response) => {
      if (request.url === "/feed") {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(body);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    try {
      const checked = await checkForSlopUpdate({
        current: { version: "0.7.0" },
        feedUrl: `http://127.0.0.1:${address.port}/feed`,
      });
      assert.equal(checked.ok, true, checked.ok ? "" : checked.message);
      assert.equal(checked.decision.available, true);
      log("update check: the release-list request and parser offer a newer build");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
}

async function main() {
  assert.deepEqual(silentInstallerArgs(), ["/S", "--updated", "--force-run"]);
  const root = await temporaryRoot();
  try {
    proveUpdateFeedDecision();
    await proveInstallAndUpdate(root);
    await proveUpdateCheckWithLocalFeed();
    await proveDownloadAndChecksum(root);
    if (process.env.SUITE_SMOKE_SKIP_INDEX !== "1") {
      await provePublishedCatalogue(root);
    } else {
      log("published catalogue check skipped by SUITE_SMOKE_SKIP_INDEX");
    }
    log("all Windows smoke checks passed");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`[windows-smoke] failed: ${error?.stack ?? error}\n`);
  process.exit(1);
});
