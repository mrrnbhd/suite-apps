import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  digestMiniappFiles,
  generateMiniappKeyPair,
  MINIAPP_CAPABILITIES,
  MINIAPP_FORMAT,
  type MiniappManifest,
  type MiniappManifestCore,
  publisherKeyFingerprint,
  signMiniappManifest,
  type TrustedPublisher,
} from "@suite/miniapp";
import { buildMiniappArchive } from "@suite/superapp-runtime/superapp";
import { afterEach, describe, expect, it } from "vitest";
import { DocumentStore } from "./documents.js";
import { filesScope, MiniappFilesService } from "./files.js";
import {
  compareMiniappVersions,
  describeMiniappInstall,
  type InstalledMiniappInfo,
  installMiniappArchive,
  loadInstalledMiniapps,
  type MiniappTrustOptions,
  miniappInstallSummary,
  uninstallMiniappVersion,
} from "./installedMiniapps.js";
import { documentScopeLabel, documentsRootFor } from "./miniappIdentity.js";
import { miniappPartition } from "./miniapps.js";
import { ROTATION_KIND, signRotationStatement } from "./publisherRotation.js";
import {
  addTrustedPublisher,
  applyPublisherRotation,
  openPublisherTrust,
} from "./publisherTrust.js";
import type { MiniappCapability } from "./shared.js";

const encoder = new TextEncoder();
const roots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-desk-installed-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface FixtureOptions {
  readonly id?: string;
  readonly name?: string;
  readonly description?: string;
  readonly version?: string;
  readonly contractVersion?: number;
  readonly minSuperapp?: number;
  readonly minimumSuperappVersion?: number;
  readonly ring?: MiniappManifest["ring"];
  readonly capabilities?: readonly MiniappCapability[];
  readonly optionalCapabilities?: readonly MiniappCapability[];
  /** Documents the manifest declares. */
  readonly documents?: MiniappManifest["documents"];
  /** What the signed manifest lists. */
  readonly payload?: Record<string, Uint8Array>;
  /** What the archive actually contains. Defaults to the payload. */
  readonly archiveFiles?: Record<string, Uint8Array>;
  /** Reuse one key pair when several versions should share a trust root. */
  readonly keys?: { readonly secretKeyBase64: string; readonly publicKeyBase64: string };
  /** The publisher id the manifest claims. Defaults to the first-party id. */
  readonly publisherId?: string;
  /** Sign a manifest from before S2.1, with no publisher field at all. */
  readonly legacyPublisher?: boolean;
}

interface Fixture {
  readonly manifest: MiniappManifest;
  readonly payload: Record<string, Uint8Array>;
  readonly archive: Uint8Array;
  readonly publicKey: string;
}

/**
 * A signed miniapp built with a throwaway key. The real pin is deliberately never
 * imported here: generated keys keep the loader's policy testable on any machine.
 */
async function fixture(options: FixtureOptions = {}): Promise<Fixture> {
  const keys = options.keys ?? (await generateMiniappKeyPair());
  const payload = options.payload ?? {
    "index.html": encoder.encode("<!doctype html><title>Demo</title>"),
  };
  const core: MiniappManifestCore = {
    format: MINIAPP_FORMAT,
    id: options.id ?? "demo",
    name: options.name ?? "Demo",
    version: options.version ?? "1.0.0",
    entry: "index.html",
    ...(options.ring === undefined ? {} : { ring: options.ring }),
    contractVersion: options.contractVersion ?? 1,
    ...(options.minSuperapp === undefined ? {} : { minSuperapp: options.minSuperapp }),
    ...(options.legacyPublisher === true
      ? {}
      : { publisher: { id: options.publisherId ?? "suite", key: keys.publicKeyBase64 } }),
    capabilities: options.capabilities ?? [],
    ...(options.optionalCapabilities === undefined
      ? {}
      : { optionalCapabilities: options.optionalCapabilities }),
    files: await digestMiniappFiles(payload),
    ...(options.documents === undefined ? {} : { documents: options.documents }),
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.minimumSuperappVersion === undefined
      ? {}
      : { minimumSuperappVersion: options.minimumSuperappVersion }),
  };
  const manifest: MiniappManifest = {
    ...core,
    signature: signMiniappManifest(core, keys.secretKeyBase64),
  };
  return {
    manifest,
    payload,
    archive: buildMiniappArchive(manifest, options.archiveFiles ?? payload),
    publicKey: keys.publicKeyBase64,
  };
}

function trust(
  publicKey: string,
  overrides: Partial<MiniappTrustOptions> = {},
): MiniappTrustOptions {
  return {
    publishers: [{ id: "suite", key: publicKey, source: "preinstalled" }],
    superappContractVersion: 1,
    superappVersion: 1,
    superappCapabilities: ["documents", "files", "network"],
    ...overrides,
  };
}

function trustFor(
  publishers: readonly TrustedPublisher[],
  overrides: Partial<MiniappTrustOptions> = {},
): MiniappTrustOptions {
  return {
    publishers,
    superappContractVersion: 1,
    superappVersion: 1,
    superappCapabilities: ["documents", "files", "network"],
    ...overrides,
  };
}

async function install(
  root: string,
  miniapp: Fixture,
  overrides: Partial<MiniappTrustOptions> = {},
): Promise<InstalledMiniappInfo> {
  return installMiniappArchive(miniapp.archive, root, trust(miniapp.publicKey, overrides));
}

describe("installed miniapp verification", () => {
  it("loads a valid signed miniapp with its files", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({ description: "A demo for the superapp boundary." });
    const installed = await install(root, miniapp);

    expect(installed).toMatchObject({
      id: "demo",
      name: "Demo",
      version: "1.0.0",
      description: "A demo for the superapp boundary.",
      entry: "index.html",
      capabilities: [],
      source: "installed",
      root: join(root, "demo", "1.0.0"),
    });
    expect(await readFile(join(installed.root, "index.html"), "utf8")).toContain("Demo");

    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps).toHaveLength(1);
    expect(scan.miniapps[0]).toMatchObject({
      id: "demo",
      version: "1.0.0",
      description: "A demo for the superapp boundary.",
      source: "installed",
    });
  });

  it("keeps the required capabilities apart from the optional grants", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({
      capabilities: ["documents"],
      optionalCapabilities: ["relay", "recents"],
    });
    const installed = await install(root, miniapp);

    expect(installed.requiredCapabilities).toEqual(["documents"]);
    expect(installed.capabilities).toEqual(["documents", "relay", "recents"]);
  });

  it("refuses a miniapp signed by a different key", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture();
    await install(root, miniapp);

    const other = await generateMiniappKeyPair();
    const scan = await loadInstalledMiniapps(root, trust(other.publicKeyBase64));
    expect(scan.miniapps).toEqual([]);
    expect(scan.issues).toHaveLength(1);
    expect(scan.issues[0]).toMatchObject({ id: "demo", version: "1.0.0", reason: "publisher" });
  });

  it("refuses a file that changed after it was signed", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture();
    const installed = await install(root, miniapp);
    await writeFile(join(installed.root, "index.html"), "tampered");

    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.miniapps).toEqual([]);
    expect(scan.issues[0]).toMatchObject({ id: "demo", version: "1.0.0", reason: "files" });
  });

  it("refuses a manifest without a signature", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const files = { "index.html": encoder.encode("<!doctype html><title>Unsigned</title>") };
    const core: MiniappManifestCore = {
      format: MINIAPP_FORMAT,
      id: "unsigned",
      name: "Unsigned",
      version: "1.0.0",
      entry: "index.html",
      contractVersion: 1,
      capabilities: [],
      files: await digestMiniappFiles(files),
    };
    const directory = join(root, "unsigned", "1.0.0");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "miniapp.json"), JSON.stringify(core));
    await writeFile(join(directory, "index.html"), files["index.html"] as Uint8Array);

    const scan = await loadInstalledMiniapps(root, trust(keys.publicKeyBase64));
    expect(scan.miniapps).toEqual([]);
    expect(scan.issues[0]).toMatchObject({ id: "unsigned", version: "1.0.0", reason: "invalid" });
  });

  it("refuses a capability this superapp does not implement", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({ capabilities: ["storage"] });

    await expect(install(root, miniapp)).rejects.toMatchObject({
      id: "demo",
      version: "1.0.0",
      reason: "capability",
    });

    // Install it under a superapp that implements everything, then scan with the real policy.
    await installMiniappArchive(
      miniapp.archive,
      root,
      trust(miniapp.publicKey, { superappCapabilities: [...MINIAPP_CAPABILITIES] }),
    );
    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.miniapps).toEqual([]);
    expect(scan.issues[0]).toMatchObject({ id: "demo", version: "1.0.0", reason: "capability" });
  });

  it("refuses a newer contract or a newer minimum superapp", async () => {
    const root = await temporaryRoot();
    const futureContract = await fixture({ contractVersion: 2 });
    await expect(install(root, futureContract)).rejects.toMatchObject({
      id: "demo",
      version: "1.0.0",
      reason: "superapp",
    });

    const futureSuperapp = await fixture({ version: "1.0.1", minimumSuperappVersion: 2 });
    await expect(install(root, futureSuperapp)).rejects.toMatchObject({
      id: "demo",
      version: "1.0.1",
      reason: "superapp",
    });
    expect(await readdir(root)).toEqual([]);
  });

  // spec: S3.12
  it("refuses a preview miniapp by default and installs it when the superapp offers preview", async () => {
    const root = await temporaryRoot();
    const preview = await fixture({ ring: "preview" });

    await expect(install(root, preview)).rejects.toMatchObject({
      id: "demo",
      version: "1.0.0",
      reason: "superapp",
    });
    expect(await readdir(root)).toEqual([]);

    const installedMiniapp = await install(root, preview, { rings: ["stable", "preview"] });
    expect(installedMiniapp.ring).toBe("preview");
  });

  // spec: S3.11
  it("treats minSuperapp and minimumSuperappVersion as the same floor", async () => {
    const root = await temporaryRoot();
    const modern = await fixture({ version: "1.0.1", minSuperapp: 2 });
    const legacy = await fixture({ version: "1.0.2", minimumSuperappVersion: 2 });

    await expect(install(root, modern)).rejects.toMatchObject({ reason: "superapp" });
    await expect(install(root, legacy)).rejects.toMatchObject({ reason: "superapp" });
    expect(await readdir(root)).toEqual([]);
  });

  it("refuses an archive with a file the manifest does not list", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({
      archiveFiles: {
        "index.html": encoder.encode("<!doctype html><title>Demo</title>"),
        "extra.js": encoder.encode("console.log('extra');"),
      },
    });

    await expect(install(root, miniapp)).rejects.toMatchObject({ reason: "extra-files" });
    expect(await readdir(root)).toEqual([]);
  });

  it("refuses an archive missing a file the manifest lists", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({
      payload: {
        "index.html": encoder.encode("<!doctype html><title>Demo</title>"),
        "assets/app.js": encoder.encode("console.log('app');"),
      },
      archiveFiles: {
        "index.html": encoder.encode("<!doctype html><title>Demo</title>"),
      },
    });

    await expect(install(root, miniapp)).rejects.toMatchObject({ reason: "files" });
    expect(await readdir(root)).toEqual([]);
  });
  it("ignores crash-left temporary directories", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture();
    await install(root, miniapp);
    await mkdir(join(root, ".tmp-orphan"));
    await mkdir(join(root, "demo", ".tmp-leftover"));

    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps).toHaveLength(1);
    expect(scan.miniapps[0]?.version).toBe("1.0.0");
  });
});

describe("installed miniapp selection", () => {
  it("chooses the highest valid version of a miniapp", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const older = await fixture({ version: "1.0.0", keys });
    const newer = await fixture({ version: "1.10.0", keys });
    await install(root, older);
    await install(root, newer);

    const scan = await loadInstalledMiniapps(root, trust(newer.publicKey));
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps).toHaveLength(1);
    expect(scan.miniapps[0]?.version).toBe("1.10.0");
  });

  it("falls back to an older valid version and reports the corrupt newest", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const older = await fixture({ version: "1.0.0", keys });
    const newer = await fixture({ version: "1.1.0", keys });
    await install(root, older);
    const installed = await install(root, newer);
    await rm(join(installed.root, "index.html"));

    const scan = await loadInstalledMiniapps(root, trust(newer.publicKey));
    expect(scan.miniapps).toHaveLength(1);
    expect(scan.miniapps[0]?.version).toBe("1.0.0");
    expect(scan.issues).toContainEqual(
      expect.objectContaining({ id: "demo", version: "1.1.0", reason: "files" }),
    );
  });
});

describe("installed miniapp installation", () => {
  it("writes the version directory and leaves no temporary directory", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture();
    await install(root, miniapp);

    expect(await readdir(join(root, "demo"))).toEqual(["1.0.0", "publisher.json"]);
    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.miniapps[0]?.root).toBe(join(root, "demo", "1.0.0"));
  });

  it("refuses to overwrite a version that is already installed", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture();
    await install(root, miniapp);
    await expect(install(root, miniapp)).rejects.toMatchObject({
      reason: "io",
      message: expect.stringContaining("already installed"),
    });

    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps).toHaveLength(1);
  });

  it("refuses an id that is not safe and writes nothing", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({ id: "../escape" });
    await expect(install(root, miniapp)).rejects.toMatchObject({ reason: "invalid" });
    expect(await readdir(root)).toEqual([]);
  });

  it("ignores a version directory that is not a safe path segment", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture();
    await install(root, miniapp);
    // `parseMiniappManifest` refuses a slash in a version before an archive can
    // reach the install guard, but a directory can exist under the install root
    // with a name the scan must not join into a path.
    await mkdir(join(root, "demo", "1.0.0\\..\\escape"), { recursive: true });

    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.miniapps).toHaveLength(1);
    expect(scan.miniapps[0]?.version).toBe("1.0.0");
    expect(scan.issues).toContainEqual(
      expect.objectContaining({
        reason: "invalid",
        version: "1.0.0\\..\\escape",
      }),
    );
  });

  it("refuses a symlinked id root and writes nothing outside", async () => {
    const root = await temporaryRoot();
    const outside = await temporaryRoot();
    const miniapp = await fixture();
    await symlink(outside, join(root, "demo"));

    await expect(install(root, miniapp)).rejects.toMatchObject({
      reason: "io",
      message: expect.stringContaining("symbolic link"),
    });

    expect(await readdir(outside)).toEqual([]);
    expect(await readdir(root)).toEqual(["demo"]);
    expect(await readdir(join(root, "demo"))).toEqual([]);
  });

  it("refuses a symlinked version directory and writes nothing outside", async () => {
    const root = await temporaryRoot();
    const outside = await temporaryRoot();
    const miniapp = await fixture();
    await mkdir(join(root, "demo"));
    await symlink(outside, join(root, "demo", "1.0.0"));

    await expect(install(root, miniapp)).rejects.toMatchObject({
      reason: "io",
      message: expect.stringContaining("symbolic link"),
    });

    expect(await readdir(outside)).toEqual([]);
    expect(await readdir(join(root, "demo"))).toEqual(["1.0.0"]);
  });
});

describe("installed miniapp uninstall", () => {
  it("removes only the named version and leaves the other one", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    await install(root, await fixture({ version: "1.0.0", keys }));
    await install(root, await fixture({ version: "1.1.0", keys }));

    await uninstallMiniappVersion(root, "demo", "1.0.0");
    expect(await readdir(join(root, "demo"))).toEqual(["1.1.0", "publisher.json"]);

    const scan = await loadInstalledMiniapps(root, trust(keys.publicKeyBase64));
    expect(scan.versions.map((version) => version.version)).toEqual(["1.1.0"]);
  });

  it("never touches the miniapp's documents or files", async () => {
    const dataRoot = await temporaryRoot();
    const root = join(dataRoot, "miniapps");
    const miniapp = await fixture();
    await install(root, miniapp);

    const document = join(dataRoot, "documents", "default", "demo", "note.json");
    const miniappFile = join(dataRoot, "files", "default", "demo", "notes.txt");
    await mkdir(join(dataRoot, "documents", "default", "demo"), { recursive: true });
    await mkdir(join(dataRoot, "files", "default", "demo"), { recursive: true });
    await writeFile(document, "{}");
    await writeFile(miniappFile, "kept");

    await uninstallMiniappVersion(root, "demo", "1.0.0");
    expect(await readFile(document, "utf8")).toBe("{}");
    expect(await readFile(miniappFile, "utf8")).toBe("kept");
  });

  it("refuses a symlinked install root without following it", async () => {
    const actual = await temporaryRoot();
    const outside = await temporaryRoot();
    const miniapp = await fixture();
    await install(actual, miniapp);
    const link = join(outside, "miniapps-link");
    await symlink(actual, link);

    await expect(uninstallMiniappVersion(link, "demo", "1.0.0")).rejects.toMatchObject({
      reason: "io",
      message: expect.stringContaining("symbolic link"),
    });
    expect(await readdir(join(actual, "demo"))).toEqual(["1.0.0", "publisher.json"]);
  });

  it("refuses a symlinked version directory without following it", async () => {
    const root = await temporaryRoot();
    const outside = await temporaryRoot();
    await mkdir(join(root, "demo"), { recursive: true });
    await mkdir(join(outside, "kept"), { recursive: true });
    await symlink(join(outside, "kept"), join(root, "demo", "1.0.0"));

    await expect(uninstallMiniappVersion(root, "demo", "1.0.0")).rejects.toMatchObject({
      reason: "io",
      message: expect.stringContaining("symbolic link"),
    });
    expect(await readdir(join(outside, "kept"))).toEqual([]);
  });

  it("refuses a version that is not a safe path segment", async () => {
    const root = await temporaryRoot();
    await expect(uninstallMiniappVersion(root, "demo", "../escape")).rejects.toMatchObject({
      reason: "invalid",
    });
  });

  it("refuses a version that is not installed", async () => {
    const root = await temporaryRoot();
    await expect(uninstallMiniappVersion(root, "demo", "1.0.0")).rejects.toMatchObject({
      reason: "io",
    });
  });
});

describe("miniapp version comparison", () => {
  it("puts a release above its prereleases", () => {
    expect(compareMiniappVersions("1.0.0", "1.0.0-beta.2")).toBe(1);
    expect(compareMiniappVersions("1.0.0-beta.2", "1.0.0")).toBe(-1);
  });

  it("compares numeric prerelease identifiers numerically", () => {
    expect(compareMiniappVersions("1.0.0-beta.10", "1.0.0-beta.2")).toBe(1);
    expect(compareMiniappVersions("1.0.0-beta.2", "1.0.0-beta.10")).toBe(-1);
  });

  it("ignores build metadata", () => {
    expect(compareMiniappVersions("1.0.0+build.1", "1.0.0+build.2")).toBe(0);
    expect(compareMiniappVersions("1.0.0-rc.1+one", "1.0.0-rc.1+two")).toBe(0);
  });

  it("compares numeric core parts as numbers", () => {
    expect(compareMiniappVersions("1.10.0", "1.2.0")).toBe(1);
    expect(compareMiniappVersions("2.0.0", "10.0.0")).toBe(-1);
  });
});

describe("publisher trust at install", () => {
  // spec: S2.1
  it("refuses an archive signed by an unknown publisher and names its fingerprint", async () => {
    const root = await temporaryRoot();
    const stranger = await generateMiniappKeyPair();
    const trusted = await generateMiniappKeyPair();
    const miniapp = await fixture({ keys: stranger, publisherId: "acme" });
    const fingerprint = await publisherKeyFingerprint(stranger.publicKeyBase64);

    const failure = installMiniappArchive(miniapp.archive, root, trust(trusted.publicKeyBase64));
    await expect(failure).rejects.toMatchObject({
      reason: "publisher",
      fingerprint,
      message: expect.stringContaining(fingerprint),
    });
    await expect(failure).rejects.toThrow(/trust store/u);
    expect(await readdir(root)).toEqual([]);
  });

  // spec: S2.1
  it("installs once the person has added the publisher key", async () => {
    const root = await temporaryRoot();
    const stranger = await generateMiniappKeyPair();
    const miniapp = await fixture({ keys: stranger, publisherId: "acme" });
    const options = trustFor([
      {
        id: "suite",
        key: (await generateMiniappKeyPair()).publicKeyBase64,
        source: "preinstalled",
      },
      { id: "acme", key: stranger.publicKeyBase64, source: "added" },
    ]);

    const installed = await installMiniappArchive(miniapp.archive, root, options);
    expect(installed.publisher).toMatchObject({
      id: "acme",
      fingerprint: await publisherKeyFingerprint(stranger.publicKeyBase64),
    });
  });

  // spec: S2.5
  it("reports the publisher fingerprint, miniapp id, version and capabilities", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const miniapp = await fixture({
      keys,
      publisherId: "acme",
      capabilities: ["documents", "files"],
    });
    const options = trustFor([
      {
        id: "suite",
        key: (await generateMiniappKeyPair()).publicKeyBase64,
        source: "preinstalled",
      },
      { id: "acme", key: keys.publicKeyBase64, source: "added" },
    ]);
    const installed = await installMiniappArchive(miniapp.archive, root, options);

    const summary = miniappInstallSummary(miniapp.manifest, {
      id: installed.publisher.id,
      key: keys.publicKeyBase64,
      fingerprint: installed.publisher.fingerprint,
    });
    expect(summary).toEqual({
      id: "demo",
      name: "Demo",
      version: "1.0.0",
      capabilities: ["documents", "files"],
      publisher: {
        id: "acme",
        fingerprint: await publisherKeyFingerprint(keys.publicKeyBase64),
      },
    });

    const sentence = describeMiniappInstall(summary, "update");
    for (const fact of [
      "Update",
      "Demo",
      "demo",
      "1.0.0",
      "acme",
      installed.publisher.fingerprint,
      "documents, files",
    ]) {
      expect(sentence).toContain(fact);
    }
    expect(describeMiniappInstall({ ...summary, capabilities: [] }, "install")).toContain(
      "no capabilities",
    );
  });

  // spec: S2.5, S6.3
  it("installs the Budget miniapp with its declared document and shows the four install facts", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const miniapp = await fixture({
      keys,
      id: "budget",
      name: "Suite Budget",
      version: "0.4.1",
      capabilities: ["documents", "files"],
      documents: [{ id: "budget", format: "suite.budget.snapshot", version: 1, mode: "multi" }],
      payload: {
        "index.html": encoder.encode(
          '<!doctype html><script type="module" src="./prelude.js"></script>',
        ),
        "prelude.js": encoder.encode("globalThis.suiteBudget = {};"),
        "assets/app.js": encoder.encode("console.log('budget');"),
      },
    });
    const installed = await install(root, miniapp);

    expect(installed).toMatchObject({
      id: "budget",
      name: "Suite Budget",
      version: "0.4.1",
      capabilities: ["documents", "files"],
      documents: [{ id: "budget", format: "suite.budget.snapshot", version: 1, mode: "multi" }],
    });
    expect(await readFile(join(installed.root, "prelude.js"), "utf8")).toContain("suiteBudget");

    const summary = miniappInstallSummary(miniapp.manifest, {
      id: installed.publisher.id,
      key: keys.publicKeyBase64,
      fingerprint: installed.publisher.fingerprint,
    });
    expect(summary).toEqual({
      id: "budget",
      name: "Suite Budget",
      version: "0.4.1",
      capabilities: ["documents", "files"],
      publisher: { id: "suite", fingerprint: await publisherKeyFingerprint(keys.publicKeyBase64) },
    });
    const sentence = describeMiniappInstall(summary, "install");
    for (const fact of [
      "Suite Budget",
      "budget",
      "0.4.1",
      "suite",
      installed.publisher.fingerprint,
      "documents, files",
    ]) {
      expect(sentence).toContain(fact);
    }
  });

  // spec: S2.5, S6.3
  it("installs the Planner miniapp with its declared workspace and shows the four install facts", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const miniapp = await fixture({
      keys,
      id: "planner",
      name: "Suite Planner",
      version: "0.5.1",
      capabilities: ["documents", "files"],
      documents: [{ id: "workspace", format: "suite.planner", version: 2, mode: "multi" }],
      payload: {
        "index.html": encoder.encode(
          '<!doctype html><div id="root"></div><script type="module" src="./assets/app.js"></script>',
        ),
        "assets/app.js": encoder.encode("console.log('planner');"),
      },
    });
    const installed = await install(root, miniapp);

    expect(installed).toMatchObject({
      id: "planner",
      name: "Suite Planner",
      version: "0.5.1",
      capabilities: ["documents", "files"],
      documents: [{ id: "workspace", format: "suite.planner", version: 2, mode: "multi" }],
    });
    expect(await readFile(join(installed.root, "assets", "app.js"), "utf8")).toContain("planner");

    const summary = miniappInstallSummary(miniapp.manifest, {
      id: installed.publisher.id,
      key: keys.publicKeyBase64,
      fingerprint: installed.publisher.fingerprint,
    });
    expect(summary).toEqual({
      id: "planner",
      name: "Suite Planner",
      version: "0.5.1",
      capabilities: ["documents", "files"],
      publisher: { id: "suite", fingerprint: await publisherKeyFingerprint(keys.publicKeyBase64) },
    });
    const sentence = describeMiniappInstall(summary, "install");
    for (const fact of [
      "Suite Planner",
      "planner",
      "0.5.1",
      "suite",
      installed.publisher.fingerprint,
      "documents, files",
    ]) {
      expect(sentence).toContain(fact);
    }
  });

  // spec: S2.5, S6.3
  it("installs the Canvas miniapp with its declared .canvas workspace and shows the four install facts", async () => {
    const root = await temporaryRoot();
    const keys = await generateMiniappKeyPair();
    const miniapp = await fixture({
      keys,
      id: "canvas",
      name: "Suite Canvas",
      version: "0.1.12",
      capabilities: ["documents", "files"],
      documents: [{ id: "canvas", format: "suite.canvas", version: 6, mode: "multi" }],
      payload: {
        "index.html": encoder.encode(
          '<!doctype html><div id="root"></div><script type="module" src="./assets/app.js"></script>',
        ),
        "assets/app.js": encoder.encode("console.log('canvas');"),
      },
    });
    const installed = await install(root, miniapp);

    expect(installed).toMatchObject({
      id: "canvas",
      name: "Suite Canvas",
      version: "0.1.12",
      capabilities: ["documents", "files"],
      documents: [{ id: "canvas", format: "suite.canvas", version: 6, mode: "multi" }],
    });
    expect(await readFile(join(installed.root, "assets", "app.js"), "utf8")).toContain("canvas");

    const summary = miniappInstallSummary(miniapp.manifest, {
      id: installed.publisher.id,
      key: keys.publicKeyBase64,
      fingerprint: installed.publisher.fingerprint,
    });
    expect(summary).toEqual({
      id: "canvas",
      name: "Suite Canvas",
      version: "0.1.12",
      capabilities: ["documents", "files"],
      publisher: { id: "suite", fingerprint: await publisherKeyFingerprint(keys.publicKeyBase64) },
    });
    const sentence = describeMiniappInstall(summary, "install");
    for (const fact of [
      "Suite Canvas",
      "canvas",
      "0.1.12",
      "suite",
      installed.publisher.fingerprint,
      "documents, files",
    ]) {
      expect(sentence).toContain(fact);
    }
  });

  // spec: S2.1
  it("loads a pre-S2.1 install without a publisher only under the first-party key", async () => {
    const root = await temporaryRoot();
    const miniapp = await fixture({ legacyPublisher: true });

    // A new install must name its publisher; the old shape is not an install path.
    await expect(install(root, miniapp)).rejects.toMatchObject({ reason: "publisher" });
    expect(await readdir(root)).toEqual([]);

    // An install from before this seam still loads, because its bytes verify
    // against the one key every superapp preinstalls.
    const directory = join(root, "demo", "1.0.0");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "miniapp.json"), JSON.stringify(miniapp.manifest));
    await writeFile(join(directory, "index.html"), miniapp.payload["index.html"] as Uint8Array);

    const scan = await loadInstalledMiniapps(root, trust(miniapp.publicKey));
    expect(scan.issues).toEqual([]);
    expect(scan.miniapps[0]?.publisher.id).toBe("suite");

    // A file signed by another key is never accepted under the legacy rule.
    const other = await generateMiniappKeyPair();
    const wrong = await loadInstalledMiniapps(root, trust(other.publicKeyBase64));
    expect(wrong.miniapps).toEqual([]);
    expect(wrong.issues[0]).toMatchObject({ reason: "untrusted" });
  });
});

describe("publisher install identity", () => {
  // spec: S2.2
  it("refuses a different publisher under an existing id without a migration", async () => {
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const alphaKeys = await generateMiniappKeyPair();
    const betaKeys = await generateMiniappKeyPair();
    const options = trustFor([
      { id: "alpha", key: alphaKeys.publicKeyBase64, source: "added" },
      { id: "beta", key: betaKeys.publicKeyBase64, source: "added" },
    ]);

    await installMiniappArchive(
      (await fixture({ keys: alphaKeys, publisherId: "alpha" })).archive,
      miniappsRoot,
      options,
    );
    const beta = await fixture({ keys: betaKeys, publisherId: "beta", version: "2.0.0" });

    await expect(installMiniappArchive(beta.archive, miniappsRoot, options)).rejects.toMatchObject({
      reason: "publisher",
      message: expect.stringContaining("explicit migration"),
    });

    const identity = JSON.parse(
      await readFile(join(miniappsRoot, "demo", "publisher.json"), "utf8"),
    ) as { id: string };
    expect(identity.id).toBe("alpha");
    const scan = await loadInstalledMiniapps(miniappsRoot, options);
    expect(scan.miniapps[0]?.publisher.id).toBe("alpha");
  });

  // spec: S2.2
  it("does not let a new publisher take an id installed before the identity record", async () => {
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const suiteKeys = await generateMiniappKeyPair();
    const betaKeys = await generateMiniappKeyPair();
    const legacy = await fixture({ keys: suiteKeys, legacyPublisher: true });

    // An install from before S2.2: a version directory, no publisher record.
    const directory = join(miniappsRoot, "demo", "1.0.0");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "miniapp.json"), JSON.stringify(legacy.manifest));
    await writeFile(join(directory, "index.html"), legacy.payload["index.html"] as Uint8Array);

    const options = trustFor([
      { id: "suite", key: suiteKeys.publicKeyBase64, source: "preinstalled" },
      { id: "beta", key: betaKeys.publicKeyBase64, source: "added" },
    ]);
    const beta = await fixture({ keys: betaKeys, publisherId: "beta", version: "2.0.0" });

    await expect(installMiniappArchive(beta.archive, miniappsRoot, options)).rejects.toMatchObject({
      reason: "publisher",
      message: expect.stringContaining("explicit migration"),
    });
    expect((await loadInstalledMiniapps(miniappsRoot, options)).miniapps[0]?.publisher.id).toBe(
      "suite",
    );
  });

  // spec: S2.2
  it("migrates only when asked and inherits no documents, files or session storage", async () => {
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const alphaKeys = await generateMiniappKeyPair();
    const betaKeys = await generateMiniappKeyPair();
    const options = trustFor([
      { id: "alpha", key: alphaKeys.publicKeyBase64, source: "added" },
      { id: "beta", key: betaKeys.publicKeyBase64, source: "added" },
    ]);

    await installMiniappArchive(
      (await fixture({ keys: alphaKeys, publisherId: "alpha" })).archive,
      miniappsRoot,
      options,
    );

    const bytes = new TextEncoder().encode("alpha's note");
    const alphaDocuments = new DocumentStore(
      documentsRootFor(dataRoot, "alpha"),
      "alpha",
      documentScopeLabel("alpha"),
    );
    await alphaDocuments.create("default", "demo", "note");
    await alphaDocuments.save("default", "demo", "note", bytes);

    const files = new MiniappFilesService(join(dataRoot, "files"));
    const alphaScope = filesScope({
      containerId: "default",
      miniappId: "demo",
      tabId: "tab-alpha",
      miniapp: { capabilities: ["documents", "files"], publisher: { id: "alpha" } },
    });
    if (alphaScope === null) throw new Error("alpha should have a files scope");
    await files.write(alphaScope, "notes.txt", bytes);

    await installMiniappArchive(
      (await fixture({ keys: betaKeys, publisherId: "beta", version: "2.0.0" })).archive,
      miniappsRoot,
      { ...options, allowPublisherMigration: true },
    );

    // The new publisher starts empty, in every store the superapp owns.
    const betaDocuments = new DocumentStore(
      documentsRootFor(dataRoot, "beta"),
      "beta",
      documentScopeLabel("beta"),
    );
    expect(await betaDocuments.list("default", "demo")).toEqual([]);
    const betaScope = filesScope({
      containerId: "default",
      miniappId: "demo",
      tabId: "tab-beta",
      miniapp: { capabilities: ["documents", "files"], publisher: { id: "beta" } },
    });
    if (betaScope === null) throw new Error("beta should have a files scope");
    expect(await files.list(betaScope)).toEqual([]);
    await expect(files.read(betaScope, "notes.txt")).rejects.toThrow();
    expect(miniappPartition("demo", "default", "alpha")).not.toBe(
      miniappPartition("demo", "default", "beta"),
    );

    // The previous publisher's data is untouched.
    expect(await alphaDocuments.list("default", "demo")).toHaveLength(1);
    expect((await alphaDocuments.open("default", "demo", "note"))?.bytes).toEqual(bytes);
    expect((await files.list(alphaScope)).map((entry) => entry.path)).toEqual(["notes.txt"]);

    // The identity record now names beta; alpha's version is reported, not loaded.
    const identity = JSON.parse(
      await readFile(join(miniappsRoot, "demo", "publisher.json"), "utf8"),
    ) as { id: string };
    expect(identity.id).toBe("beta");
    const scan = await loadInstalledMiniapps(miniappsRoot, options);
    expect(scan.miniapps[0]?.publisher.id).toBe("beta");
    expect(scan.issues).toContainEqual(
      expect.objectContaining({ id: "demo", version: "1.0.0", reason: "identity" }),
    );
  });

  // spec: S2.3
  it("keeps an installed version running across a rotation and installs the next one with the new key", async () => {
    const dataRoot = await temporaryRoot();
    const miniappsRoot = join(dataRoot, "miniapps");
    const trustRoot = join(dataRoot, "trust");
    const outgoing = await generateMiniappKeyPair();
    const incoming = await generateMiniappKeyPair();

    const added = await addTrustedPublisher(trustRoot, {
      id: "acme",
      key: outgoing.publicKeyBase64,
      fingerprint: await publisherKeyFingerprint(outgoing.publicKeyBase64),
    });
    expect(added.ok).toBe(true);

    const first = await fixture({ version: "1.0.0", keys: outgoing, publisherId: "acme" });
    await installMiniappArchive(
      first.archive,
      miniappsRoot,
      trustFor((await openPublisherTrust(trustRoot)).publishers),
    );

    const rotation = signRotationStatement(
      {
        kind: ROTATION_KIND,
        publisher: "acme",
        sequence: 1,
        previousKey: outgoing.publicKeyBase64,
        newKey: incoming.publicKeyBase64,
      },
      outgoing.secretKeyBase64,
    );
    const applied = await applyPublisherRotation(trustRoot, {
      statement: rotation,
      fingerprint: await publisherKeyFingerprint(incoming.publicKeyBase64),
    });
    expect(applied.ok).toBe(true);

    const rotated = await openPublisherTrust(trustRoot);
    const kept = await loadInstalledMiniapps(miniappsRoot, trustFor(rotated.publishers));
    expect(kept.miniapps).toHaveLength(1);
    expect(kept.miniapps[0]).toMatchObject({ id: "demo", version: "1.0.0" });
    expect(kept.issues).toHaveLength(0);

    const second = await fixture({ version: "1.1.0", keys: incoming, publisherId: "acme" });
    await installMiniappArchive(second.archive, miniappsRoot, trustFor(rotated.publishers));

    const scan = await loadInstalledMiniapps(miniappsRoot, trustFor(rotated.publishers));
    expect(scan.miniapps[0]).toMatchObject({ id: "demo", version: "1.1.0" });
    expect(scan.versions.map((entry) => entry.version)).toEqual(["1.0.0", "1.1.0"]);

    const identity = JSON.parse(
      await readFile(join(miniappsRoot, "demo", "publisher.json"), "utf8"),
    ) as { id: string; key: string };
    expect(identity.id).toBe("acme");
    expect(identity.key).toBe(incoming.publicKeyBase64);
  });
});
