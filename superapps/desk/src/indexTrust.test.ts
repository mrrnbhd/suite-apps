import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  canonicalMiniappIndexBytes,
  generateMiniappKeyPair,
  MINIAPP_INDEX_FORMAT,
  MINIAPP_INDEX_VERSION,
  type MiniappIndexCore,
  type MiniappIndexEntry,
  miniappIndexDigest,
  sha256Hex,
  signBytes,
  signMiniappIndex,
} from "@suite/miniapp";
import { afterEach, describe, expect, it } from "vitest";
import { installCatalogueMiniapp, loadCatalogue } from "./catalogue.js";
import {
  catalogueIndexUrlFor,
  DEFAULT_CATALOGUE_INDEX_URL,
  loadCatalogueIndex,
  readCatalogueIndexHead,
  writeCatalogueIndexHead,
} from "./indexTrust.js";
import type { MiniappTrustOptions } from "./installedMiniapps.js";

const encoder = new TextEncoder();
const roots: string[] = [];
const NOW = new Date("2026-11-24T00:00:00.000Z");
const INDEX_URL = "https://flatpak.suite.run/index.json";
const ARCHIVE_URL = "https://flatpak.suite.run/miniapps/demo-1.0.0.suiteminiapp";

const trust: MiniappTrustOptions = {
  publishers: [],
  superappContractVersion: 1,
  superappVersion: 1,
  superappCapabilities: [],
};

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "suite-desk-index-"));
  roots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface Fixture {
  readonly core: MiniappIndexCore;
  readonly archive: Uint8Array;
}

async function fixture(overrides: Partial<MiniappIndexCore> = {}): Promise<Fixture> {
  const archive = encoder.encode("a miniapp archive, not inspected by this module");
  const entry: MiniappIndexEntry = {
    id: "demo",
    name: "Demo",
    publisher: "suite",
    version: "1.0.0",
    ring: "stable",
    contractVersion: 1,
    capabilities: [],
    archive: {
      url: ARCHIVE_URL,
      size: archive.byteLength,
      sha256: await sha256Hex(archive),
    },
    signature: `${"A".repeat(86)}==`,
  };
  return {
    core: {
      format: MINIAPP_INDEX_FORMAT,
      version: MINIAPP_INDEX_VERSION,
      sequence: 1,
      generatedAt: "2026-11-20T00:00:00.000Z",
      expires: "2026-12-20T00:00:00.000Z",
      threshold: 1,
      entries: [entry],
      ...overrides,
    },
    archive,
  };
}

function fetcher(files: Readonly<Record<string, Uint8Array | string>>): typeof fetch {
  return async (input) => {
    const body = files[String(input)];
    if (body === undefined) return new Response("not found", { status: 404 });
    return new Response(body as unknown as BodyInit, { status: 200 });
  };
}

describe("the catalogue index source", () => {
  it("defaults to the published index and can be turned off for the local directory", () => {
    expect(catalogueIndexUrlFor({})).toBe(DEFAULT_CATALOGUE_INDEX_URL);
    expect(catalogueIndexUrlFor({ SUITE_DESK_INDEX: "none" })).toBeNull();
    expect(catalogueIndexUrlFor({ SUITE_DESK_INDEX: "local" })).toBeNull();
    expect(catalogueIndexUrlFor({ SUITE_DESK_INDEX: "https://example.test/index.json" })).toBe(
      "https://example.test/index.json",
    );
  });
});

describe("loading a verified index", () => {
  it("verifies a signed index, records its head and exposes its entries", async () => {
    // spec: S12.2
    const operator = await generateMiniappKeyPair();
    const { core, archive } = await fixture();
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const headRoot = await temporaryRoot();

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot,
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index), [ARCHIVE_URL]: archive }),
    });

    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.sequence).toBe(1);
    expect(loaded.index.miniapps).toHaveLength(1);
    expect(loaded.index.miniapps[0]).toMatchObject({
      id: "demo",
      name: "Demo",
      version: "1.0.0",
      sizeBytes: archive.byteLength,
    });
    expect(await loaded.index.miniapps[0]?.readArchive()).toEqual(archive);
    expect(await readCatalogueIndexHead(headRoot)).toEqual({
      sequence: 1,
      digest: await miniappIndexDigest(index),
    });
  });

  it("verifies an index published before the superapp/miniapp rename", async () => {
    // spec: S12.9 — the entry carries its floor as `minHost`; the reader accepts
    // it as `minSuperapp` and verifies over the bytes that spelling covers.
    const operator = await generateMiniappKeyPair();
    const built = await fixture();
    const core: MiniappIndexCore = {
      ...built.core,
      entries: built.core.entries.map((entry) => ({ ...entry, minSuperapp: 1 })),
    };
    const archive = built.archive;
    const entriesWithHost = core.entries.map((entry) => {
      const { minSuperapp, ...rest } = entry;
      return minSuperapp === undefined ? rest : { ...rest, minHost: minSuperapp };
    });
    const index = {
      ...core,
      entries: entriesWithHost,
      signatures: [
        {
          key: operator.publicKeyBase64,
          signature: signBytes(
            canonicalMiniappIndexBytes(core, "minHost"),
            operator.secretKeyBase64,
          ),
        },
      ],
    };

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index), [ARCHIVE_URL]: archive }),
    });

    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.index.miniapps).toHaveLength(1);
    // The digest is over the published bytes, so a later index can name it.
    expect(loaded.digest).toBe(
      await miniappIndexDigest({ ...core, entries: core.entries }, "minHost"),
    );
  });

  it("refuses an index whose bytes changed after signing", async () => {
    // spec: S12.2
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture();
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const tampered = {
      ...index,
      entries: [{ ...index.entries[0], name: "Changed after signing" }],
    };

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(tampered) }),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "refused" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("changed after it was signed");
  });

  it("refuses an unsigned index", async () => {
    // spec: S12.2
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture();
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const unsigned = { ...index, signatures: [] };

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(unsigned) }),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "refused" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("unsigned");
  });

  it("refuses an index signed by an operator key this superapp does not pin", async () => {
    // spec: S12.2
    const pinned = await generateMiniappKeyPair();
    const other = await generateMiniappKeyPair();
    const { core } = await fixture();
    const index = signMiniappIndex(core, [other.secretKeyBase64]);

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      operatorKeys: [pinned.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index) }),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "refused" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("does not pin");
  });

  it("refuses an expired index", async () => {
    // spec: S12.2
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture({
      generatedAt: "2026-10-01T00:00:00.000Z",
      expires: "2026-10-02T00:00:00.000Z",
    });
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index) }),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "refused" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("expired");
  });

  it("refuses a lower sequence than the trusted head", async () => {
    // spec: S12.2
    const operator = await generateMiniappKeyPair();
    const previous = "a".repeat(64);
    const { core } = await fixture({ sequence: 2, previous });
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const headRoot = await temporaryRoot();
    await writeCatalogueIndexHead(headRoot, { sequence: 3, digest: previous });

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot,
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index) }),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "refused" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("cannot move backwards");
  });

  it("accepts a refetch of the index it already trusts", async () => {
    // spec: S12.2 — the same sequence with the same bytes is a relaunch, not a
    // replay. Refusing it makes the catalogue work once and then fail.
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture({ sequence: 4, previous: "a".repeat(64) });
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const headRoot = await temporaryRoot();
    const load = () =>
      loadCatalogueIndex({
        url: INDEX_URL,
        headRoot,
        operatorKeys: [operator.publicKeyBase64],
        now: NOW,
        fetch: fetcher({ [INDEX_URL]: JSON.stringify(index) }),
      });

    const first = await load();
    expect(first).toMatchObject({ ok: true });
    const second = await load();
    expect(second).toMatchObject({ ok: true });
  });

  it("refuses the same sequence with different bytes as an equivocation", async () => {
    // spec: S12.2 — a publisher rewriting a sequence is refused, and the refusal
    // has to reach the person with the reason, not the generic chain sentence.
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture({ sequence: 4, previous: "a".repeat(64) });
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const headRoot = await temporaryRoot();
    await writeCatalogueIndexHead(headRoot, { sequence: 4, digest: "b".repeat(64) });

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot,
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index) }),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "refused" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("cannot rewrite a sequence");
  });

  it("accepts a forward index whose previous names one this superapp never held", async () => {
    // spec: S12.2 — a catalogue is published more often than a person opens the
    // app, so a gap must not strand the client. The signature and the increasing
    // sequence carry the trust; `previous` is the audit link.
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture({ sequence: 5, previous: "c".repeat(64) });
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const headRoot = await temporaryRoot();
    await writeCatalogueIndexHead(headRoot, { sequence: 1, digest: "b".repeat(64) });

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot,
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index) }),
    });

    expect(loaded).toMatchObject({ ok: true, sequence: 5 });
    expect(await readCatalogueIndexHead(headRoot)).toEqual({
      sequence: 5,
      digest: await miniappIndexDigest(index),
    });
  });

  it("refuses an archive whose bytes do not match the verified entry before extraction", async () => {
    // spec: S12.7
    const operator = await generateMiniappKeyPair();
    const { core } = await fixture();
    const index = signMiniappIndex(core, [operator.secretKeyBase64]);
    const changed = encoder.encode("archive bytes that are not what the index names");
    const miniappsRoot = await temporaryRoot();

    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      fetch: fetcher({ [INDEX_URL]: JSON.stringify(index), [ARCHIVE_URL]: changed }),
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const entries = await loadCatalogue(await temporaryRoot(), trust, loaded.index);
    expect(entries[0]).toMatchObject({ trusted: false, reason: "invalid" });
    expect(entries[0]?.refusal).toContain("does not match");

    const entry = entries[0];
    if (entry === undefined) throw new Error("missing catalogue entry");
    await expect(installCatalogueMiniapp(entry, miniappsRoot, trust)).rejects.toMatchObject({
      reason: "invalid",
    });
    expect(await readdir(miniappsRoot)).toEqual([]);
  });

  it("reports an unreachable index without refusing the local directory", async () => {
    // spec: S12.1
    const loaded = await loadCatalogueIndex({
      url: INDEX_URL,
      headRoot: await temporaryRoot(),
      now: NOW,
      fetch: fetcher({}),
    });

    expect(loaded).toMatchObject({ ok: false, reason: "unreachable" });
    if (loaded.ok) return;
    expect(loaded.message).toContain("could not be fetched");
  });
});
