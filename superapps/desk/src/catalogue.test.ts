import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  digestMiniappFiles,
  GO_SUPERAPP,
  generateMiniappKeyPair,
  MINIAPP_FORMAT,
  type MiniappCapability,
  type MiniappManifest,
  type MiniappManifestCore,
  signMiniappManifest,
} from "@suite/miniapp";
import { buildMiniappArchive } from "@suite/superapp-runtime/superapp";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  catalogueEntry,
  catalogueRootFor,
  installCatalogueMiniapp,
  loadCatalogue,
  type VerifiedCatalogueIndex,
  type VerifiedIndexMiniapp,
} from "./catalogue.js";
import {
  type InstalledMiniappInfo,
  loadInstalledMiniapps,
  type MiniappTrustOptions,
  uninstallMiniappVersion,
} from "./installedMiniapps.js";

const encoder = new TextEncoder();
const roots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-desk-catalogue-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface FixtureOptions {
  readonly id?: string;
  readonly version?: string;
  readonly description?: string;
  /** Change the payload while keeping the same id and version. */
  readonly title?: string;
  readonly keys?: { readonly secretKeyBase64: string; readonly publicKeyBase64: string };
  /** What the archive actually contains, when it should not match the manifest. */
  readonly archivePayload?: Record<string, Uint8Array>;
  readonly unsigned?: boolean;
  readonly capabilities?: readonly MiniappCapability[];
  readonly platforms?: readonly string[];
}

interface Fixture {
  readonly archive: Uint8Array;
  readonly publicKey: string;
}

async function fixture(options: FixtureOptions = {}): Promise<Fixture> {
  const keys = options.keys ?? (await generateMiniappKeyPair());
  const payload = {
    "index.html": encoder.encode(
      `<!doctype html><title>${options.title ?? options.id ?? "demo"}</title>`,
    ),
  };
  const core: MiniappManifestCore = {
    format: MINIAPP_FORMAT,
    id: options.id ?? "demo",
    name: options.id ?? "Demo",
    version: options.version ?? "1.0.0",
    entry: "index.html",
    contractVersion: 1,
    publisher: { id: "suite", key: keys.publicKeyBase64 },
    capabilities: options.capabilities ?? [],
    files: await digestMiniappFiles(payload),
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.platforms === undefined ? {} : { platforms: options.platforms }),
  };
  const manifest = {
    ...core,
    ...(options.unsigned === true
      ? {}
      : { signature: signMiniappManifest(core, keys.secretKeyBase64) }),
  } as MiniappManifest;
  return {
    archive: buildMiniappArchive(manifest, options.archivePayload ?? payload),
    publicKey: keys.publicKeyBase64,
  };
}

function trust(publicKey: string): MiniappTrustOptions {
  return {
    publishers: [{ id: "suite", key: publicKey, source: "preinstalled" }],
    superappContractVersion: 1,
    superappVersion: 1,
    // The desktop superapp's real surface, so a miniapp refused here is refused by the
    // platform comparison rather than by a narrower test harness.
    superappCapabilities: [
      "documents",
      "files",
      "identity.miniapp",
      "network",
      "notifications",
      "recents",
    ],
  };
}

async function writeArchive(root: string, name: string, archive: Uint8Array): Promise<void> {
  await writeFile(join(root, name), archive);
}

async function installFromCatalogue(
  catalogueRoot: string,
  miniappsRoot: string,
  publicKey: string,
  id: string,
  version: string,
  replace = false,
): Promise<InstalledMiniappInfo> {
  const entries = await loadCatalogue(catalogueRoot, trust(publicKey));
  const entry = entries.find((candidate) => candidate.id === id && candidate.version === version);
  if (entry === undefined) throw new Error(`missing catalogue entry ${id} ${version}`);
  return installCatalogueMiniapp(entry, miniappsRoot, trust(publicKey), { replace });
}

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** A verified-index result as `indexTrust.ts` hands it over; this test never parses an index. */
function indexFor(
  archive: Uint8Array,
  overrides: Partial<VerifiedIndexMiniapp> = {},
): VerifiedCatalogueIndex {
  return {
    miniapps: [
      {
        id: "demo",
        name: "Demo",
        version: "1.0.0",
        description: null,
        capabilities: [],
        sizeBytes: archive.byteLength,
        sha256: digest(archive),
        readArchive: async () => archive,
        ...overrides,
      },
    ],
  };
}

async function writeData(dataRoot: string): Promise<{ document: string; miniappFile: string }> {
  const document = join(dataRoot, "documents", "default", "demo", "note.json");
  const miniappFile = join(dataRoot, "files", "default", "demo", "notes.txt");
  await mkdir(join(dataRoot, "documents", "default", "demo"), { recursive: true });
  await mkdir(join(dataRoot, "files", "default", "demo"), { recursive: true });
  await writeFile(document, '{"kept":true}');
  await writeFile(miniappFile, "kept");
  return { document, miniappFile };
}

describe("the catalogue root", () => {
  it("defaults to the data root and honours the override", () => {
    expect(catalogueRootFor("/data/desk", {})).toBe("/data/desk/catalogue");
    expect(catalogueRootFor("/data/desk", { SUITE_DESK_CATALOGUE: "/media/miniapps" })).toBe(
      "/media/miniapps",
    );
    expect(catalogueRootFor("/data/desk", { SUITE_DESK_CATALOGUE: "   " })).toBe(
      "/data/desk/catalogue",
    );
  });
});

describe("catalogue scanning", () => {
  it("lists a valid signed archive as trusted", async () => {
    const root = await temporaryRoot();
    const fixtureMiniapp = await fixture({ description: "A catalogue demo." });
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(fixtureMiniapp.publicKey));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: "demo",
      name: "Demo",
      version: "1.0.0",
      description: "A catalogue demo.",
      entry: "index.html",
      trusted: true,
      refusal: null,
      reason: null,
    });

    const view = catalogueEntry(entries[0] as NonNullable<(typeof entries)[0]>);
    expect(view.trusted).toBe(true);
    expect(view).not.toHaveProperty("file");
    expect(view).not.toHaveProperty("reason");
  });

  // spec: S3.5
  it("treats a manifest without platforms as unknown, never supported", async () => {
    const root = await temporaryRoot();
    const fixtureMiniapp = await fixture();
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(fixtureMiniapp.publicKey));
    expect(entries[0]?.platform.state).toBe("unknown");
    expect(entries[0]?.platform.reason).toContain("declares no platforms");
  });

  // spec: S4.8
  it("lists a desktop-only miniapp Go cannot run and refuses its install with the reason", async () => {
    const root = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    // A desktop-only declaration is the stable case: the capability table may
    // grow, but a miniapp that says it is for `desktop` is never offered on a
    // phone. `files` used to stand here until Suite Go grew a scoped file store.
    const fixtureMiniapp = await fixture({
      capabilities: ["documents"],
      platforms: ["desktop"],
    });
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(fixtureMiniapp.publicKey), null, GO_SUPERAPP);
    expect(entries[0]?.platform).toEqual({
      state: "unavailable",
      reason: "not available on Go — built for `desktop`",
    });

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing entry");
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(fixtureMiniapp.publicKey)),
    ).rejects.toMatchObject({
      reason: "platform",
      message: "not available on Go — built for `desktop`",
    });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });

  // spec: S3.5
  it("refuses a miniapp that does not declare this superapp's kind", async () => {
    const root = await temporaryRoot();
    const fixtureMiniapp = await fixture({ platforms: ["desktop"] });
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(fixtureMiniapp.publicKey), null, GO_SUPERAPP);
    expect(entries[0]?.platform).toEqual({
      state: "unavailable",
      reason: "not available on Go — built for `desktop`",
    });
  });

  it("lists an archive signed by another key as refused and will not install it", async () => {
    const root = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const trusted = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const fixtureMiniapp = await fixture({ keys: other });
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(trusted.publicKeyBase64));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: "demo", version: "1.0.0", trusted: false });
    expect(entries[0]?.refusal).toContain("trust store");

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing entry");
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(trusted.publicKeyBase64)),
    ).rejects.toMatchObject({ reason: "publisher" });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });

  it("lists a tampered archive as refused and leaves no files behind", async () => {
    const root = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const fixtureMiniapp = await fixture({
      archivePayload: {
        "index.html": encoder.encode("<!doctype html><title>Tampered</title>"),
      },
    });
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(fixtureMiniapp.publicKey));
    expect(entries[0]).toMatchObject({ trusted: false, reason: "files" });
    expect(entries[0]?.refusal).toContain("failed");

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing entry");
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(fixtureMiniapp.publicKey)),
    ).rejects.toMatchObject({ reason: "files" });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });

  it("refuses an unsigned manifest", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const fixtureMiniapp = await fixture({ unsigned: true });
    await writeArchive(root, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const entries = await loadCatalogue(root, trust(keys.publicKeyBase64));
    expect(entries[0]).toMatchObject({ trusted: false, reason: "invalid" });
  });
});

describe("catalogue installation and lifecycle", () => {
  it("installs a trusted archive and then lists it as an installed miniapp", async () => {
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const fixtureMiniapp = await fixture();
    await writeArchive(catalogueRoot, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);

    const installed = await installFromCatalogue(
      catalogueRoot,
      miniappsRoot,
      fixtureMiniapp.publicKey,
      "demo",
      "1.0.0",
    );
    expect(installed.root).toBe(join(miniappsRoot, "demo", "1.0.0"));
    expect(await readFile(join(installed.root, "index.html"), "utf8")).toContain("demo");

    const scan = await loadInstalledMiniapps(miniappsRoot, trust(fixtureMiniapp.publicKey));
    expect(scan.miniapps.map((miniapp) => miniapp.version)).toEqual(["1.0.0"]);
  });

  it("reports download, verify, extract, consent and done in order", async () => {
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const fixtureMiniapp = await fixture();
    await writeArchive(catalogueRoot, "demo-1.0.0.suiteminiapp", fixtureMiniapp.archive);
    const entries = await loadCatalogue(catalogueRoot, trust(fixtureMiniapp.publicKey));
    const entry = entries[0];
    if (entry === undefined) throw new Error("missing catalogue entry");

    const reports: { stage: string; receivedBytes?: number; totalBytes?: number }[] = [];
    await installCatalogueMiniapp(
      entry,
      miniappsRoot,
      trust(fixtureMiniapp.publicKey),
      {},
      (progress) => {
        reports.push(progress);
      },
    );

    expect([...new Set(reports.map((progress) => progress.stage))]).toEqual([
      "download",
      "verify",
      "extract",
      "consent",
      "done",
    ]);
    expect(reports[0]).toMatchObject({
      stage: "download",
      receivedBytes: 0,
      totalBytes: fixtureMiniapp.archive.byteLength,
    });
    // The total was known before the first chunk, so the bar was never indeterminate.
    const downloads = reports.filter((progress) => progress.stage === "download");
    expect(
      downloads.every((progress) => progress.totalBytes === fixtureMiniapp.archive.byteLength),
    ).toBe(true);
    expect(downloads.at(-1)?.receivedBytes).toBe(fixtureMiniapp.archive.byteLength);
  });

  it("names a download failure and does not reach verify", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const miniapp = await fixture();
    let reads = 0;
    const index = indexFor(miniapp.archive, {
      readArchive: async () => {
        reads += 1;
        if (reads > 1) throw new Error("the archive superapp is offline");
        return miniapp.archive;
      },
    });
    const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");

    const stages: { stage: string; failedStage?: string }[] = [];
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey), {}, (progress) => {
        stages.push(progress);
      }),
    ).rejects.toMatchObject({ reason: "io" });

    expect(stages).toContainEqual({
      stage: "failed",
      failedStage: "download",
      detail: "The archive could not be read from the catalogue.",
    });
    expect(stages.some((progress) => progress.stage === "verify")).toBe(false);
    warn.mockRestore();
  });

  it.each([
    ["EACCES", "EACCES: permission denied, open '/home/aurora/private/demo.suiteminiapp'"],
    ["ENOENT", "ENOENT: no such file or directory, open '/var/tmp/secret/demo.suiteminiapp'"],
  ])("keeps a hostile %s message out of the download failure", async (_kind, hostile) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const catalogueRoot = await temporaryRoot();
      const miniappsRoot = await temporaryRoot();
      const miniapp = await fixture();
      let reads = 0;
      const index = indexFor(miniapp.archive, {
        readArchive: async () => {
          reads += 1;
          if (reads > 1) throw new Error(hostile);
          return miniapp.archive;
        },
      });
      const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
      const entry = entries[0];
      if (entry === undefined) throw new Error("missing index entry");

      const reports: { stage: string; detail?: string }[] = [];
      await expect(
        installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey), {}, (progress) => {
          reports.push(progress);
        }),
      ).rejects.toMatchObject({ reason: "io" });

      const failed = reports.at(-1);
      expect(failed).toMatchObject({
        stage: "failed",
        failedStage: "download",
        detail: "The archive could not be read from the catalogue.",
      });
      expect(failed?.detail).not.toContain("EACCES");
      expect(failed?.detail).not.toContain("ENOENT");
      expect(failed?.detail).not.toContain("/home/");
      expect(failed?.detail).not.toContain("/var/");
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("names a digest failure at verify", async () => {
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const miniapp = await fixture();
    const changed = new TextEncoder().encode("not the displayed archive");
    let reads = 0;
    const index = indexFor(miniapp.archive, {
      readArchive: async () => {
        reads += 1;
        return reads === 1 ? miniapp.archive : changed;
      },
    });
    const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");

    const stages: { stage: string; failedStage?: string }[] = [];
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey), {}, (progress) => {
        stages.push(progress);
      }),
    ).rejects.toMatchObject({ reason: "invalid" });

    expect(stages.some((progress) => progress.stage === "verify")).toBe(true);
    expect(stages.at(-1)).toMatchObject({ stage: "failed", failedStage: "verify" });
    expect(stages.at(-1)).toHaveProperty("detail");
  });

  it("names an extraction failure when the install root cannot be written", async () => {
    const catalogueRoot = await temporaryRoot();
    const blocked = join(await temporaryRoot(), "not-a-directory");
    await writeFile(blocked, "in the way");
    const miniapp = await fixture();
    const index = indexFor(miniapp.archive);
    const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");

    const stages: { stage: string; failedStage?: string }[] = [];
    await expect(
      installCatalogueMiniapp(entry, blocked, trust(miniapp.publicKey), {}, (progress) => {
        stages.push(progress);
      }),
    ).rejects.toMatchObject({ reason: "io" });

    expect(stages.some((progress) => progress.stage === "extract")).toBe(true);
    expect(stages.at(-1)).toMatchObject({ stage: "failed", failedStage: "extract" });
  });

  it("installs a new version beside the old one and removes only the retired version", async () => {
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const older = await fixture({ version: "1.0.0", keys });
    const newer = await fixture({ version: "1.1.0", keys });
    await writeArchive(catalogueRoot, "demo-1.0.0.suiteminiapp", older.archive);
    await writeArchive(catalogueRoot, "demo-1.1.0.suiteminiapp", newer.archive);

    await installFromCatalogue(catalogueRoot, miniappsRoot, newer.publicKey, "demo", "1.0.0");
    await installFromCatalogue(catalogueRoot, miniappsRoot, newer.publicKey, "demo", "1.1.0");

    const both = await loadInstalledMiniapps(miniappsRoot, trust(newer.publicKey));
    expect(both.miniapps.map((miniapp) => miniapp.version)).toEqual(["1.1.0"]);
    expect(both.versions.map((version) => version.version)).toEqual(["1.0.0", "1.1.0"]);

    await uninstallMiniappVersion(miniappsRoot, "demo", "1.0.0");
    const after = await loadInstalledMiniapps(miniappsRoot, trust(newer.publicKey));
    expect(after.miniapps.map((miniapp) => miniapp.version)).toEqual(["1.1.0"]);
    expect(after.versions.map((version) => version.version)).toEqual(["1.1.0"]);
  });
});

describe("catalogue availability", () => {
  it("shows size and marks only versions newer than the active install as updates", async () => {
    const catalogueRoot = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const older = await fixture({ version: "1.0.0", keys });
    const newer = await fixture({ version: "1.1.0", keys });
    await writeArchive(catalogueRoot, "demo-1.0.0.suiteminiapp", older.archive);
    await writeArchive(catalogueRoot, "demo-1.1.0.suiteminiapp", newer.archive);

    const entries = await loadCatalogue(catalogueRoot, trust(newer.publicKey));
    const one = entries.find((entry) => entry.version === "1.0.0");
    const two = entries.find((entry) => entry.version === "1.1.0");
    if (one === undefined || two === undefined) throw new Error("missing catalogue entries");

    expect(one.sizeBytes).toBe(older.archive.byteLength);
    expect(two.sizeBytes).toBe(newer.archive.byteLength);
    expect(catalogueEntry(one, "1.0.0").updateAvailable).toBe(false);
    expect(catalogueEntry(two, "1.0.0").updateAvailable).toBe(true);
    expect(catalogueEntry(two, null).updateAvailable).toBe(false);
  });
});

describe("the verified index", () => {
  it("lists and installs an index entry without a local archive", async () => {
    // spec: S12.7
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const miniapp = await fixture({ description: "From the index." });
    const index = indexFor(miniapp.archive, { description: "From the index." });

    const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: "demo",
      name: "Demo",
      version: "1.0.0",
      trusted: true,
      sizeBytes: miniapp.archive.byteLength,
    });

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");
    const installed = await installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey));
    expect(await readFile(join(installed.root, "index.html"), "utf8")).toContain("demo");
  });

  it("refuses an index entry whose archive digest changed", async () => {
    // spec: S12.7
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const miniapp = await fixture();
    const index = indexFor(miniapp.archive, { sha256: "0".repeat(64) });

    const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
    expect(entries[0]).toMatchObject({ trusted: false, reason: "invalid" });
    expect(entries[0]?.refusal).toContain("does not match");

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey)),
    ).rejects.toMatchObject({ reason: "invalid" });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });

  it("refuses an index entry whose archive names another version", async () => {
    // spec: S12.7
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const miniapp = await fixture();
    const index = indexFor(miniapp.archive, { version: "2.0.0" });

    const entries = await loadCatalogue(catalogueRoot, trust(miniapp.publicKey), index);
    expect(entries[0]).toMatchObject({ version: "2.0.0", trusted: false, reason: "identity" });
    expect(entries[0]?.refusal).toContain("does not match");

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey)),
    ).rejects.toMatchObject({ reason: "identity" });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });

  it("still verifies an indexed archive against the trust store", async () => {
    // spec: S12.7
    const catalogueRoot = await temporaryRoot();
    const miniappsRoot = await temporaryRoot();
    const trusted = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const miniapp = await fixture({ keys: other });

    const entries = await loadCatalogue(
      catalogueRoot,
      trust(trusted.publicKeyBase64),
      indexFor(miniapp.archive),
    );
    expect(entries[0]).toMatchObject({ trusted: false, reason: "publisher" });

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing index entry");
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(trusted.publicKeyBase64)),
    ).rejects.toMatchObject({ reason: "publisher" });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });
});

describe("catalogue reinstall and rollback", () => {
  it("reinstalls the same version and keeps its documents and files", async () => {
    // spec: S12.6
    const dataRoot = await temporaryRoot();
    const catalogueRoot = join(dataRoot, "catalogue");
    const miniappsRoot = join(dataRoot, "miniapps");
    await mkdir(catalogueRoot);
    const keys = await generateMiniappKeyPair();
    await writeArchive(
      catalogueRoot,
      "demo-1.0.0.suiteminiapp",
      (await fixture({ keys, title: "first" })).archive,
    );
    await installFromCatalogue(catalogueRoot, miniappsRoot, keys.publicKeyBase64, "demo", "1.0.0");
    const kept = await writeData(dataRoot);

    await writeArchive(
      catalogueRoot,
      "demo-1.0.0.suiteminiapp",
      (await fixture({ keys, title: "second" })).archive,
    );
    await installFromCatalogue(
      catalogueRoot,
      miniappsRoot,
      keys.publicKeyBase64,
      "demo",
      "1.0.0",
      true,
    );

    expect(await readFile(join(miniappsRoot, "demo", "1.0.0", "index.html"), "utf8")).toContain(
      "second",
    );
    const scan = await loadInstalledMiniapps(miniappsRoot, trust(keys.publicKeyBase64));
    expect(scan.versions.map((version) => version.version)).toEqual(["1.0.0"]);
    expect(await readFile(kept.document, "utf8")).toBe('{"kept":true}');
    expect(await readFile(kept.miniappFile, "utf8")).toBe("kept");
  });

  it("leaves the previous install intact when a reinstall is refused", async () => {
    // spec: S12.6
    const dataRoot = await temporaryRoot();
    const catalogueRoot = join(dataRoot, "catalogue");
    const miniappsRoot = join(dataRoot, "miniapps");
    await mkdir(catalogueRoot);
    const keys = await generateMiniappKeyPair();
    await writeArchive(
      catalogueRoot,
      "demo-1.0.0.suiteminiapp",
      (await fixture({ keys, title: "first" })).archive,
    );
    await installFromCatalogue(catalogueRoot, miniappsRoot, keys.publicKeyBase64, "demo", "1.0.0");

    // The same version is offered again, but the payload no longer matches its
    // signed hashes, so the entry is refused before the directory is touched.
    const tampered = await fixture({
      keys,
      title: "second",
      archivePayload: { "index.html": encoder.encode("<!doctype html><title>tampered</title>") },
    });
    await writeArchive(catalogueRoot, "demo-1.0.0.suiteminiapp", tampered.archive);

    const entries = await loadCatalogue(catalogueRoot, trust(keys.publicKeyBase64));
    const entry = entries.find((candidate) => candidate.version === "1.0.0");
    if (entry === undefined) throw new Error("missing catalogue entry");
    expect(entry.trusted).toBe(false);
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(keys.publicKeyBase64), { replace: true }),
    ).rejects.toMatchObject({ reason: "files" });

    expect(await readFile(join(miniappsRoot, "demo", "1.0.0", "index.html"), "utf8")).toContain(
      "first",
    );
  });

  it("keeps the active version when a newer archive is refused", async () => {
    // spec: S12.6
    const dataRoot = await temporaryRoot();
    const catalogueRoot = join(dataRoot, "catalogue");
    const miniappsRoot = join(dataRoot, "miniapps");
    await mkdir(catalogueRoot);
    const keys = await generateMiniappKeyPair();
    await writeArchive(
      catalogueRoot,
      "demo-1.0.0.suiteminiapp",
      (await fixture({ keys, title: "first" })).archive,
    );
    await installFromCatalogue(catalogueRoot, miniappsRoot, keys.publicKeyBase64, "demo", "1.0.0");

    const tampered = await fixture({
      keys,
      version: "1.1.0",
      archivePayload: { "index.html": encoder.encode("<!doctype html><title>tampered</title>") },
    });
    await writeArchive(catalogueRoot, "demo-1.1.0.suiteminiapp", tampered.archive);

    const entries = await loadCatalogue(catalogueRoot, trust(keys.publicKeyBase64));
    const entry = entries.find((candidate) => candidate.version === "1.1.0");
    if (entry === undefined) throw new Error("missing catalogue entry");
    expect(entry.trusted).toBe(false);
    await expect(
      installCatalogueMiniapp(entry, miniappsRoot, trust(keys.publicKeyBase64)),
    ).rejects.toMatchObject({ reason: "files" });

    const scan = await loadInstalledMiniapps(miniappsRoot, trust(keys.publicKeyBase64));
    expect(scan.miniapps.map((miniapp) => miniapp.version)).toEqual(["1.0.0"]);
    expect(await readFile(join(miniappsRoot, "demo", "1.0.0", "index.html"), "utf8")).toContain(
      "first",
    );
  });

  it("removes only the install and leaves documents and files", async () => {
    // spec: S12.1
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const miniapp = await fixture();
    await writeArchive(dataRoot, "demo.suiteminiapp", miniapp.archive);
    const entries = await loadCatalogue(dataRoot, trust(miniapp.publicKey));
    const entry = entries.find((candidate) => candidate.trusted);
    if (entry === undefined) throw new Error("missing catalogue entry");
    await installCatalogueMiniapp(entry, miniappsRoot, trust(miniapp.publicKey));
    const kept = await writeData(dataRoot);

    await uninstallMiniappVersion(miniappsRoot, "demo", "1.0.0");

    expect(await readdir(join(miniappsRoot, "demo"))).toEqual(["publisher.json"]);
    expect(await readFile(kept.document, "utf8")).toBe('{"kept":true}');
    expect(await readFile(kept.miniappFile, "utf8")).toBe("kept");
  });
});
