import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  digestMiniappFiles,
  generateMiniappKeyPair,
  MINIAPP_FORMAT,
  type MiniappManifest,
  type MiniappManifestCore,
  publisherKeyFingerprint,
  signMiniappManifest,
  type TrustedPublisher,
} from "@suite/miniapp";
import { buildMiniappArchive } from "@suite/superapp-runtime/superapp";
import { afterEach, describe, expect, it } from "vitest";
import {
  type InstalledMiniappInfo,
  installMiniappArchive,
  loadInstalledMiniapps,
  type MiniappTrustOptions,
} from "./installedMiniapps.js";
import {
  importRevocationAdvisory,
  openRevocations,
  REVOCATION_KIND,
  type RevocationAdvisoryCore,
  signRevocationAdvisory,
} from "./miniappRevocation.js";
import { addTrustedPublisher, openPublisherTrust } from "./publisherTrust.js";

const encoder = new TextEncoder();
const roots: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-desk-revocation-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface Fixture {
  readonly archive: Uint8Array;
  readonly publicKey: string;
}

async function fixture(options: {
  readonly version: string;
  readonly publisherId: string;
  readonly keys: { readonly secretKeyBase64: string; readonly publicKeyBase64: string };
}): Promise<Fixture> {
  const payload = { "index.html": encoder.encode("<!doctype html><title>Demo</title>") };
  const core: MiniappManifestCore = {
    format: MINIAPP_FORMAT,
    id: "demo",
    name: "Demo",
    version: options.version,
    entry: "index.html",
    contractVersion: 1,
    publisher: { id: options.publisherId, key: options.keys.publicKeyBase64 },
    capabilities: [],
    files: await digestMiniappFiles(payload),
  };
  const manifest: MiniappManifest = {
    ...core,
    signature: signMiniappManifest(core, options.keys.secretKeyBase64),
  };
  return {
    archive: buildMiniappArchive(manifest, payload),
    publicKey: options.keys.publicKeyBase64,
  };
}

function trustOptions(
  publishers: readonly TrustedPublisher[],
  revocations?: MiniappTrustOptions["revocations"],
): MiniappTrustOptions {
  return {
    publishers,
    superappContractVersion: 1,
    superappVersion: 1,
    superappCapabilities: ["documents", "files", "network"],
    ...(revocations === undefined ? {} : { revocations }),
  };
}

async function addPublisher(root: string, id: string, key: string): Promise<void> {
  const result = await addTrustedPublisher(root, {
    id,
    key,
    fingerprint: await publisherKeyFingerprint(key),
  });
  expect(result.ok).toBe(true);
}

function bytes(advisory: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(advisory));
}

describe("signed miniapp revocation", () => {
  // spec: S2.4
  it("blocks a new install but leaves the installed miniapp running", async () => {
    const root = await temporaryRoot();
    const trustRoot = join(root, "trust");
    const installRoot = join(root, "miniapps");
    const keys = await generateMiniappKeyPair();
    await addPublisher(trustRoot, "acme", keys.publicKeyBase64);
    const store = await openPublisherTrust(trustRoot);

    const installed: InstalledMiniappInfo = await installMiniappArchive(
      (await fixture({ version: "1.0.0", publisherId: "acme", keys })).archive,
      installRoot,
      trustOptions(store.publishers),
    );
    expect(installed.version).toBe("1.0.0");

    const advisory = signRevocationAdvisory(
      {
        kind: REVOCATION_KIND,
        publisher: "acme",
        miniapp: "demo",
        issuer: { kind: "publisher", id: "acme" },
        reason: "The signing key was lost.",
      } satisfies RevocationAdvisoryCore,
      keys.secretKeyBase64,
    );
    const imported = await importRevocationAdvisory(trustRoot, bytes(advisory), {
      publishers: store.publishers,
    });
    expect(imported.ok).toBe(true);

    const recorded = await openRevocations(trustRoot);
    expect(recorded.revocations).toHaveLength(1);
    expect(recorded.revocations[0]).toMatchObject({
      publisher: "acme",
      miniapp: "demo",
      issuer: { kind: "publisher", id: "acme" },
    });

    const newer = await fixture({ version: "1.0.1", publisherId: "acme", keys });
    await expect(
      installMiniappArchive(
        newer.archive,
        installRoot,
        trustOptions(store.publishers, recorded.revocations),
      ),
    ).rejects.toMatchObject({ reason: "revocation" });

    // The installed version is still loaded: a revocation is not a kill switch.
    const scan = await loadInstalledMiniapps(
      installRoot,
      trustOptions(store.publishers, recorded.revocations),
    );
    expect(scan.miniapps).toHaveLength(1);
    expect(scan.miniapps[0]?.version).toBe("1.0.0");
  });

  // spec: S2.4
  it("refuses one publisher's advisory against another publisher's miniapp", async () => {
    const root = await temporaryRoot();
    const trustRoot = join(root, "trust");
    const acme = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    await addPublisher(trustRoot, "acme", acme.publicKeyBase64);
    await addPublisher(trustRoot, "other", other.publicKeyBase64);
    const store = await openPublisherTrust(trustRoot);

    // "other" signs an advisory against acme's miniapp.
    const crossPublisher = signRevocationAdvisory(
      {
        kind: REVOCATION_KIND,
        publisher: "acme",
        miniapp: "demo",
        issuer: { kind: "publisher", id: "other" },
      } satisfies RevocationAdvisoryCore,
      other.secretKeyBase64,
    );
    const refused = await importRevocationAdvisory(trustRoot, bytes(crossPublisher), {
      publishers: store.publishers,
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.reason).toBe("cross-publisher");

    // Claiming acme's id is not enough: the signature is still not acme's key.
    const forged = signRevocationAdvisory(
      {
        kind: REVOCATION_KIND,
        publisher: "acme",
        miniapp: "demo",
        issuer: { kind: "publisher", id: "acme" },
      } satisfies RevocationAdvisoryCore,
      other.secretKeyBase64,
    );
    const forgedRefusal = await importRevocationAdvisory(trustRoot, bytes(forged), {
      publishers: store.publishers,
    });
    expect(forgedRefusal.ok).toBe(false);
    if (forgedRefusal.ok) return;
    expect(forgedRefusal.reason).toBe("bad-signature");

    expect((await openRevocations(trustRoot)).revocations).toHaveLength(0);
  });

  // spec: S2.4
  it("records the person's own advisory and defers the catalogue operator", async () => {
    const root = await temporaryRoot();
    const trustRoot = join(root, "trust");
    const acme = await generateMiniappKeyPair();
    const operator = await generateMiniappKeyPair();
    await addPublisher(trustRoot, "acme", acme.publicKeyBase64);
    const store = await openPublisherTrust(trustRoot);

    const person = {
      kind: REVOCATION_KIND,
      publisher: "acme",
      miniapp: "demo",
      issuer: { kind: "person" },
      reason: "I do not want this miniapp any more.",
    } satisfies RevocationAdvisoryCore;

    // The unsigned person form is local, so the caller has to offer it.
    const withheld = await importRevocationAdvisory(trustRoot, bytes(person), {
      publishers: store.publishers,
    });
    expect(withheld.ok).toBe(false);
    if (!withheld.ok) expect(withheld.reason).toBe("person-issuer-refused");

    const local = await importRevocationAdvisory(trustRoot, bytes(person), {
      publishers: store.publishers,
      allowPersonIssuer: true,
    });
    expect(local.ok).toBe(true);
    expect((await openRevocations(trustRoot)).revocations).toHaveLength(1);

    const catalogue = signRevocationAdvisory(
      {
        kind: REVOCATION_KIND,
        publisher: "acme",
        miniapp: "demo",
        issuer: { kind: "catalogue", id: "ops", key: operator.publicKeyBase64 },
      } satisfies RevocationAdvisoryCore,
      operator.secretKeyBase64,
    );
    const deferred = await importRevocationAdvisory(trustRoot, bytes(catalogue), {
      publishers: store.publishers,
    });
    expect(deferred.ok).toBe(false);
    if (deferred.ok) return;
    expect(deferred.reason).toBe("deferred-issuer");
    expect((await openRevocations(trustRoot)).revocations).toHaveLength(1);
  });
});
