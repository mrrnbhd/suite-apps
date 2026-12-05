import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  digestMiniappFiles,
  MINIAPP_FORMAT,
  type MiniappManifest,
  type MiniappManifestCore,
  publicKeyFromSecret,
  signMiniappManifest,
} from "@suite/miniapp";
import { buildMiniappArchive } from "@suite/superapp-runtime/superapp";
import { afterEach, describe, expect, it } from "vitest";
import { BlobStores } from "./blobs.js";
import {
  installCatalogueMiniapp,
  loadCatalogue,
  type VerifiedCatalogueIndex,
} from "./catalogue.js";
import { DEFAULT_CONTAINER_ID } from "./container.js";
import { DocumentStore, declaredDocumentSchemaVersion } from "./documents.js";
import { ExportBundle } from "./exportBundle.js";
import {
  type InstalledMiniappInfo,
  installMiniappArchive,
  loadInstalledMiniapps,
  type MiniappTrustOptions,
} from "./installedMiniapps.js";
import { documentScopeLabel, documentsRootFor } from "./miniappIdentity.js";
import { miniappAllows, miniappUrl, resolveMiniappRequest } from "./miniapps.js";
import type { DocumentRecord, DocumentSummary } from "./shared.js";

/**
 * One miniapp through a superapp that has no window.
 *
 * This is the committed counterpart to the hand-run proof in #334: a small,
 * really-signed archive is installed into a temporary data root, opened, written
 * through the superapp document envelope, exported and imported again. The miniapp's
 * own entry bodies are the only doubles here; install, the document store, the
 * export bundle and the archive reader are the superapp code the window would use.
 *
 * The Electron `Session` (its partition and protocol handler) is not created:
 * that needs a running Electron process. What the superapp can reach headlessly is
 * the miniapp's declared entry and its document scope, which is what this drives.
 */

const encoder = new TextEncoder();

const MINIAPP_ID = "session-demo";

/**
 * A test-only signing key, pinned in this file.
 *
 * It is not the release key and cannot install anywhere that trusts the release
 * pin. Pinning it keeps the archive reproducible and proves the same manifest,
 * files and signature on every run and on every machine.
 */
const PINNED_TEST_SECRET = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";
const PINNED_TEST_PUBLIC = publicKeyFromSecret(PINNED_TEST_SECRET);

const roots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-desk-miniapp-e2e-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface BuiltMiniapp {
  readonly manifest: MiniappManifest;
  readonly payload: Record<string, Uint8Array>;
  readonly archive: Uint8Array;
}

interface BuildOptions {
  readonly version?: string;
  /** The bytes the archive carries, when they must differ from the signed manifest. */
  readonly archiveFiles?: Record<string, Uint8Array>;
}

/** The miniapp's payload: an entry, the declared export entry and nothing else. */
function payloadFor(version: string): Record<string, Uint8Array> {
  return {
    "index.html": encoder.encode(`<!doctype html><title>${MINIAPP_ID} ${version}</title>`),
    "export.html": encoder.encode(`<!doctype html><title>${MINIAPP_ID} export ${version}</title>`),
  };
}

/**
 * Build and sign a small miniapp the way the release signer does.
 *
 * `digestMiniappFiles` hashes every payload file into the manifest, the Ed25519
 * signature covers the canonical manifest bytes and `buildMiniappArchive` writes
 * the archive the installer reads. The miniapp declares one document at schema 1
 * and one export entry, so the superapp has a format to stamp and an entry to call.
 */
async function buildMiniapp(options: BuildOptions = {}): Promise<BuiltMiniapp> {
  const version = options.version ?? "1.0.0";
  const payload = payloadFor(version);
  const core: MiniappManifestCore = {
    format: MINIAPP_FORMAT,
    id: MINIAPP_ID,
    name: "Session demo",
    version,
    entry: "index.html",
    contractVersion: 1,
    publisher: { id: "suite", key: PINNED_TEST_PUBLIC },
    capabilities: ["documents"],
    documents: [{ id: "note", format: "suite.note", version: 1, mode: "single" }],
    export: { entry: "export.html" },
    files: await digestMiniappFiles(payload),
  };
  const manifest: MiniappManifest = {
    ...core,
    signature: signMiniappManifest(core, PINNED_TEST_SECRET),
  };
  return {
    manifest,
    payload,
    archive: buildMiniappArchive(manifest, options.archiveFiles ?? payload),
  };
}

/** The trust a superapp preinstalled with this test's pinned key would carry. */
function trust(): MiniappTrustOptions {
  return {
    publishers: [{ id: "suite", key: PINNED_TEST_PUBLIC, source: "preinstalled" }],
    superappContractVersion: 1,
    superappVersion: 1,
    superappCapabilities: ["documents", "files", "network"],
  };
}

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * The headless half of a miniapp session.
 *
 * `main.ts` builds one `DocumentStore` per publisher (`documentsFor`) and its
 * document IPC handlers add the capability and declared-schema rules; this is
 * those same lines without Electron. The container and miniapp ids are fixed by
 * the superapp, never supplied by a miniapp, exactly as the sender mapping does it.
 */
interface MiniappSession {
  readonly store: DocumentStore;
  create(id: string): Promise<DocumentSummary>;
  save(id: string, bytes: Uint8Array): Promise<DocumentSummary>;
  open(id: string): Promise<DocumentRecord | null>;
}

function openMiniappSession(miniapp: InstalledMiniappInfo, dataRoot: string): MiniappSession {
  if (!miniappAllows(miniapp, "documents")) {
    throw new Error(`${miniapp.id} does not hold the documents capability`);
  }
  const publisherId = miniapp.publisher.id;
  const store = new DocumentStore(
    documentsRootFor(dataRoot, publisherId),
    publisherId,
    documentScopeLabel(publisherId),
  );
  const schemaFor = (id: string): number => declaredDocumentSchemaVersion(miniapp.documents, id);

  return {
    store,
    create: (id) =>
      store.create(DEFAULT_CONTAINER_ID, miniapp.id, id, { schemaVersion: schemaFor(id) }),
    save: (id, bytes) =>
      store.save(DEFAULT_CONTAINER_ID, miniapp.id, id, bytes, { schemaVersion: schemaFor(id) }),
    open: (id) =>
      store.open(DEFAULT_CONTAINER_ID, miniapp.id, id, { schemaVersion: schemaFor(id) }),
  };
}

describe("a miniapp end to end, headlessly", () => {
  it("installs, opens, writes through the envelope, exports and imports the same content", async () => {
    // spec: S6.1, S6.8
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const built = await buildMiniapp();

    const installed = await installMiniappArchive(built.archive, miniappsRoot, trust());
    expect(installed).toMatchObject({
      id: MINIAPP_ID,
      version: "1.0.0",
      source: "installed",
      publisher: { id: "suite" },
    });
    expect(installed.documents).toEqual([
      { id: "note", format: "suite.note", version: 1, mode: "single" },
    ]);

    // The loaded scan is what a session opens from, not the install return.
    const scan = await loadInstalledMiniapps(miniappsRoot, trust());
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps.map((miniapp) => miniapp.version)).toEqual(["1.0.0"]);
    const opened = scan.miniapps[0];
    if (opened === undefined) throw new Error("the installed miniapp did not load");

    // Open: the entry resolves from the installed version, the way the
    // `suite-miniapp://` handler resolves it before a view loads it.
    const request = resolveMiniappRequest(miniappUrl(opened.id, opened.entry), [opened]);
    expect(request).not.toBeNull();
    if (request === null) throw new Error("the installed entry did not resolve");
    expect(await readFile(request.file, "utf8")).toContain(`${MINIAPP_ID} 1.0.0`);

    const session = openMiniappSession(opened, dataRoot);
    const payload = encoder.encode(
      JSON.stringify({ title: "A note", body: "the first miniapp end to end", tags: ["proof"] }),
    );

    await session.create("note");
    await session.save("note", payload);

    // The write crossed the superapp envelope, not a raw miniapp file: the header names
    // the superapp's publisher, the miniapp, the declared schema and the payload hash.
    const header = await session.store.header(DEFAULT_CONTAINER_ID, MINIAPP_ID, "note");
    expect(header).toMatchObject({
      publisher: "suite",
      miniappId: MINIAPP_ID,
      documentId: "note",
      schemaVersion: 1,
      payloadLength: payload.byteLength,
      payloadChecksum: `sha256:${digest(payload)}`,
    });
    const envelope = new Uint8Array(
      await readFile(join(dataRoot, "documents", DEFAULT_CONTAINER_ID, MINIAPP_ID, "note")),
    );
    expect(new TextDecoder().decode(envelope.subarray(0, 8))).toBe("SUITEDOC");
    expect((await session.open("note"))?.bytes).toEqual(payload);

    // Export: the miniapp's export entry writes the document it holds; the superapp
    // writes the bundle manifest and verifies the bytes it recorded.
    const exportRoot = await temporaryRoot();
    const bundle = join(exportRoot, "bundle");
    const exportEntry = built.manifest.export;
    if (exportEntry === undefined) throw new Error("the fixture miniapp declares no export entry");
    const exported = await new ExportBundle(new BlobStores(join(exportRoot, "blobs"))).export(
      { containerId: DEFAULT_CONTAINER_ID, miniappId: MINIAPP_ID },
      { id: opened.id, version: opened.version, export: exportEntry },
      bundle,
      {
        export: async (entry, save) => {
          expect(entry).toBe(exportEntry.entry);
          const record = await session.open("note");
          if (record === null) throw new Error("the note vanished before export");
          await save.write("note.json", record.bytes);
        },
      },
    );
    expect(exported.miniappExport).toBe(exportEntry.entry);
    expect(exported.documents).toEqual([
      { path: "note.json", sha256: digest(payload), bytes: payload.byteLength },
    ]);
    const exportedBytes = new Uint8Array(await readFile(join(bundle, "note.json")));
    expect(exportedBytes).toEqual(payload);

    // Import: a second install and a second data root. The miniapp's import entry
    // would read the bundle and write through the same superapp handle; this is that
    // write, with no display in between.
    const importRoot = await temporaryRoot();
    const imported = await installMiniappArchive(
      built.archive,
      join(importRoot, "miniapps"),
      trust(),
    );
    const importSession = openMiniappSession(imported, importRoot);
    await importSession.create("note");
    await importSession.save("note", exportedBytes);

    const reimported = await importSession.open("note");
    expect(reimported?.bytes).toEqual(payload);
    expect(
      await importSession.store.header(DEFAULT_CONTAINER_ID, MINIAPP_ID, "note"),
    ).toMatchObject({
      publisher: "suite",
      miniappId: MINIAPP_ID,
      documentId: "note",
      schemaVersion: 1,
    });
  });

  it("keeps the previous version installed when an update fails verification", async () => {
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const first = await buildMiniapp({ version: "1.0.0" });
    await installMiniappArchive(first.archive, miniappsRoot, trust());

    // A correctly signed 1.1.0 manifest over different bytes: the signature is
    // valid, the file hashes are not, so the archive must be refused.
    const update = await buildMiniapp({ version: "1.1.0" });
    const tampered = buildMiniappArchive(update.manifest, {
      ...update.payload,
      "index.html": encoder.encode("<!doctype html><title>not what was signed</title>"),
    });

    await expect(installMiniappArchive(tampered, miniappsRoot, trust())).rejects.toMatchObject({
      reason: "files",
      id: MINIAPP_ID,
      version: "1.1.0",
    });

    const scan = await loadInstalledMiniapps(miniappsRoot, trust());
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps.map((miniapp) => miniapp.version)).toEqual(["1.0.0"]);
    expect(scan.versions.map((version) => version.version)).toEqual(["1.0.0"]);
    expect(await readdir(join(miniappsRoot, MINIAPP_ID))).toEqual(["1.0.0", "publisher.json"]);
    expect(await readFile(join(miniappsRoot, MINIAPP_ID, "1.0.0", "index.html"), "utf8")).toContain(
      `${MINIAPP_ID} 1.0.0`,
    );
  });

  it("refuses an archive whose SHA-256 no longer matches its index entry, before extraction", async () => {
    // spec: S12.7
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    await mkdir(miniappsRoot);
    const built = await buildMiniapp();

    // The index was verified against this archive, so the catalogue lists it.
    let served = built.archive;
    const index: VerifiedCatalogueIndex = {
      miniapps: [
        {
          id: MINIAPP_ID,
          name: "Session demo",
          version: "1.0.0",
          description: null,
          capabilities: ["documents"],
          sizeBytes: built.archive.byteLength,
          sha256: digest(built.archive),
          readArchive: async () => served,
        },
      ],
    };
    const entries = await loadCatalogue(join(dataRoot, "catalogue"), trust(), index);
    const entry = entries[0];
    if (entry === undefined) throw new Error("the index entry did not list");
    expect(entry).toMatchObject({ id: MINIAPP_ID, version: "1.0.0", trusted: true });

    // The bytes behind the entry change after the listing, as a replaced or
    // damaged file would. The installer must compare the digest again.
    served = (await buildMiniapp({ version: "9.9.9" })).archive;
    await expect(installCatalogueMiniapp(entry, miniappsRoot, trust())).rejects.toMatchObject({
      reason: "invalid",
      message: expect.stringContaining("no longer matches"),
    });

    // Nothing was extracted: no version directory and no temporary sibling.
    expect(await readdir(miniappsRoot)).toEqual([]);
  });
});
