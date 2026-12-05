import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import {
  canonicalMiniappIndexBytes,
  generateMiniappKeyPair,
  MAX_INDEX_BYTES,
  MINIAPP_INDEX_FORMAT,
  MINIAPP_INDEX_VERSION,
  type MiniappIndex,
  type MiniappIndexCore,
  type MiniappIndexEntry,
  miniappIndexDigest,
  parseMiniappIndex,
  parseMiniappIndexJson,
  SUITE_INDEX_PUBLIC_KEY,
  SUITE_MINIAPP_PUBLIC_KEY,
  signMiniappIndex,
  verifyMiniappIndex,
  verifyMiniappIndexJson,
} from "./index.js";

/**
 * The real index the store published as sequence 13.
 *
 * It was generated before the superapp/miniapp rename, so every entry carries
 * `minHost`. It is kept verbatim: the point of the fixture is its bytes, which
 * the operator signature covers.
 */
const SEQUENCE_13 = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "fixtures", "catalogue-sequence-13.json"),
  "utf8",
);

/** The digest `index-release.json` recorded for the live sequence-13 file. */
const SEQUENCE_13_DIGEST = "a028f1f5b929d13f9a71b0e4514b8a2dc0be7262ab173ecf3c6a5bf2f38fd14a";

/** 2026-06-01: the verification time every test uses unless it is testing expiry. */
const NOW = new Date("2026-06-01T00:00:00.000Z");

const MANIFEST_SIGNATURE = `${"A".repeat(86)}==`;

function entry(overrides: Partial<MiniappIndexEntry> = {}): MiniappIndexEntry {
  return {
    id: "canvas",
    name: "Canvas",
    publisher: "suite",
    version: "0.2.0",
    ring: "stable",
    contractVersion: 1,
    description: "A whiteboard for the Suite.",
    capabilities: ["files", "relay"],
    archive: {
      url: "https://miniapps.suite.run/canvas-0.2.0.suiteminiapp",
      size: 12_345,
      sha256: "a".repeat(64),
    },
    signature: MANIFEST_SIGNATURE,
    ...overrides,
  };
}

function core(overrides: Partial<MiniappIndexCore> = {}): MiniappIndexCore {
  return {
    format: MINIAPP_INDEX_FORMAT,
    version: MINIAPP_INDEX_VERSION,
    sequence: 1,
    generatedAt: "2026-01-01T00:00:00.000Z",
    expires: "2027-01-01T00:00:00.000Z",
    threshold: 1,
    entries: [entry()],
    ...overrides,
  };
}

describe("catalogue index", () => {
  // spec: S12.2
  it("signs an index with an operator key and verifies it", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);

    expect(signed.signatures).toHaveLength(1);
    expect(signed.signatures[0]?.key).toBe(operator.publicKeyBase64);

    const verified = await verifyMiniappIndex(signed, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.digest).toBe(await miniappIndexDigest(signed));
  });

  // spec: S12.2
  it("refuses an index signed by a key that is not a pinned operator", async () => {
    const operator = await generateMiniappKeyPair();
    const stranger = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [stranger.secretKeyBase64]);

    const verified = await verifyMiniappIndex(signed, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
    });
    expect(verified).toEqual({
      ok: false,
      reason: "threshold",
      message: "The index carries 0 valid signature(s) from a pinned operator key; 1 required.",
    });
  });

  // spec: S12.2
  it("does not fall back to the miniapp publisher key as a trust root", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);

    // The pinned miniapp key is a different trust root. Passing it as the operator
    // set is the only way it could verify, and this module never does that itself.
    expect(operator.publicKeyBase64).not.toBe(SUITE_MINIAPP_PUBLIC_KEY);
    const asMiniappKey = await verifyMiniappIndex(signed, {
      operatorKeys: [SUITE_MINIAPP_PUBLIC_KEY],
      now: NOW,
    });
    expect(asMiniappKey.ok).toBe(false);
    expect((asMiniappKey as { reason: string }).reason).toBe("threshold");
  });

  // spec: S12.2
  it("refuses an entry changed after signing", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);
    const tampered: MiniappIndex = {
      ...signed,
      entries: [{ ...entry(), archive: { ...entry().archive, size: 12_346 } }],
    };

    const verified = await verifyMiniappIndex(tampered, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
    });
    expect(verified).toEqual({
      ok: false,
      reason: "signature",
      message: "An operator signature over the index does not verify; the bytes were changed.",
    });
  });

  // spec: S12.2
  it("refuses an unknown format or version before it verifies anything", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);

    const wrongFormat = parseMiniappIndex({ ...signed, format: "suite.other" });
    expect(wrongFormat.ok).toBe(false);
    if (!wrongFormat.ok) {
      expect(wrongFormat.issues.some((issue) => issue.path === "format")).toBe(true);
    }

    const wrongVersion = parseMiniappIndex({ ...signed, version: 3 });
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.issues.some((issue) => issue.path === "version")).toBe(true);
    }

    // A caller that skipped parsing still refuses a newer format.
    const verified = await verifyMiniappIndex(
      { ...signed, version: 3 } as unknown as MiniappIndex,
      {
        operatorKeys: [operator.publicKeyBase64],
        now: NOW,
      },
    );
    expect(verified.ok).toBe(false);
    expect((verified as { reason: string }).reason).toBe("version");
  });

  // spec: S12.2
  it("refuses duplicate id and version entries and duplicate operator keys", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);

    const duplicateEntry = parseMiniappIndex({
      ...signed,
      entries: [entry(), entry({ archive: { ...entry().archive, sha256: "b".repeat(64) } })],
    });
    expect(duplicateEntry.ok).toBe(false);
    if (!duplicateEntry.ok) {
      expect(duplicateEntry.issues.map((issue) => issue.path)).toContain("entries.1.version");
    }

    const duplicateKey = parseMiniappIndex({
      ...signed,
      signatures: [signed.signatures[0], signed.signatures[0]],
    });
    expect(duplicateKey.ok).toBe(false);
    if (!duplicateKey.ok) {
      expect(duplicateKey.issues.map((issue) => issue.path)).toContain("signatures.1.key");
    }
  });

  // spec: S12.2
  it("requires the threshold of distinct operator signatures", async () => {
    const first = await generateMiniappKeyPair();
    const second = await generateMiniappKeyPair();
    const twoOfTwo = signMiniappIndex(core({ threshold: 2 }), [
      first.secretKeyBase64,
      second.secretKeyBase64,
    ]);

    const accepted = await verifyMiniappIndex(twoOfTwo, {
      operatorKeys: [first.publicKeyBase64, second.publicKeyBase64],
      now: NOW,
    });
    expect(accepted.ok).toBe(true);

    const oneOfTwo = signMiniappIndex(core({ threshold: 2 }), [first.secretKeyBase64]);
    const refused = await verifyMiniappIndex(oneOfTwo, {
      operatorKeys: [first.publicKeyBase64, second.publicKeyBase64],
      now: NOW,
    });
    expect(refused.ok).toBe(false);
    expect((refused as { reason: string }).reason).toBe("threshold");

    // Lowering the threshold after signing changes the signed bytes.
    const lowered = { ...twoOfTwo, threshold: 1 };
    const tampered = await verifyMiniappIndex(lowered, {
      operatorKeys: [first.publicKeyBase64, second.publicKeyBase64],
      now: NOW,
    });
    expect(tampered.ok).toBe(false);
    expect((tampered as { reason: string }).reason).toBe("signature");
  });

  // spec: S12.2
  it("refuses an index whose expires has passed", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);

    const verified = await verifyMiniappIndex(signed, {
      operatorKeys: [operator.publicKeyBase64],
      now: new Date("2027-01-01T00:00:00.000Z"),
    });
    expect(verified).toEqual({
      ok: false,
      reason: "expired",
      message: "This index expired at 2027-01-01T00:00:00.000Z; a stale catalogue is refused.",
    });
  });

  // spec: S12.2
  it("refuses a rolled-back or unchained index", async () => {
    const operator = await generateMiniappKeyPair();
    const first = signMiniappIndex(core({ sequence: 2 }), [operator.secretKeyBase64]);
    const head = { sequence: 2, digest: await miniappIndexDigest(first) };

    // The index this superapp already trusts, fetched again: a relaunch, not a
    // replay. It must not be refused, or the catalogue works once and then
    // fails until the publisher cuts a new sequence.
    const refetched = await verifyMiniappIndex(first, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      head,
    });
    expect(refetched.ok).toBe(true);

    const rewritten = signMiniappIndex(
      core({ sequence: 2, previous: head.digest, generatedAt: "2026-02-01T00:00:00.000Z" }),
      [operator.secretKeyBase64],
    );
    const reusedSequence = await verifyMiniappIndex(rewritten, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      head,
    });
    expect(reusedSequence.ok).toBe(false);
    expect((reusedSequence as { reason: string }).reason).toBe("chain");
    expect((reusedSequence as { message: string }).message).toContain("cannot rewrite a sequence");

    const older = signMiniappIndex(core({ sequence: 1 }), [operator.secretKeyBase64]);
    const rolledBack = await verifyMiniappIndex(older, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      head,
    });
    expect(rolledBack.ok).toBe(false);
    expect((rolledBack as { reason: string }).reason).toBe("rollback");

    const next = signMiniappIndex(
      core({ sequence: 3, previous: head.digest, generatedAt: "2026-03-01T00:00:00.000Z" }),
      [operator.secretKeyBase64],
    );
    const advanced = await verifyMiniappIndex(next, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      head,
    });
    expect(advanced.ok).toBe(true);

    // A superapp that missed publications accepts the next signed index even though
    // `previous` names one it never held; requiring equality would strand a
    // client that skipped a publish until its head file was deleted by hand.
    const skipped = signMiniappIndex(
      core({
        sequence: 5,
        previous: "b".repeat(64),
        generatedAt: "2026-03-01T00:00:00.000Z",
      }),
      [operator.secretKeyBase64],
    );
    const caughtUp = await verifyMiniappIndex(skipped, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
      head,
    });
    expect(caughtUp.ok).toBe(true);

    const noParent = parseMiniappIndex({
      ...next,
      sequence: 4,
      previous: undefined,
    });
    expect(noParent.ok).toBe(false);
    if (!noParent.ok) {
      expect(noParent.issues.some((issue) => issue.path === "previous")).toBe(true);
    }
  });

  // spec: S12.2
  it("refuses unsafe ids, versions, hashes and archive URLs", () => {
    const cases: readonly [string, MiniappIndexEntry][] = [
      ["id", entry({ id: "../canvas" })],
      ["publisher", entry({ publisher: "Suite" })],
      ["version", entry({ version: "0.2" })],
      ["signature", entry({ signature: "not-a-signature" })],
      ["archive.sha256", entry({ archive: { ...entry().archive, sha256: "A".repeat(64) } })],
      [
        "archive.url",
        entry({ archive: { ...entry().archive, url: "http://miniapps.suite.run/c.suiteminiapp" } }),
      ],
      [
        "archive.url",
        entry({
          archive: {
            ...entry().archive,
            url: "https://user:pass@miniapps.suite.run/canvas.suiteminiapp",
          },
        }),
      ],
      [
        "archive.url",
        entry({
          archive: {
            ...entry().archive,
            url: "https://miniapps.suite.run/canvas.suiteminiapp#frag",
          },
        }),
      ],
    ];

    for (const [path, invalid] of cases) {
      const parsed = parseMiniappIndex(core({ entries: [invalid] }));
      expect(parsed.ok, `${path} ${JSON.stringify(invalid)}`).toBe(false);
      if (!parsed.ok) {
        expect(parsed.issues.map((issue) => issue.path)).toContain(`entries.0.${path}`);
      }
    }
  });

  // spec: S12.2
  it("reuses the canonical rules: sorted arrays, omitted optional fields, code-unit order", async () => {
    const first = core({
      entries: [entry({ capabilities: ["relay", "files"] })],
    });
    const second = core({
      entries: [
        entry({ capabilities: ["files", "relay"], description: "A whiteboard for the Suite." }),
      ],
    });

    // Capability order is sorted, not authored, so both produce the same bytes.
    expect(canonicalMiniappIndexBytes(second)).toEqual(canonicalMiniappIndexBytes(first));

    const canonical = JSON.parse(new TextDecoder().decode(canonicalMiniappIndexBytes(first))) as {
      entries: Record<string, unknown>[];
    };
    expect(Object.keys(canonical.entries[0] ?? {})).toEqual([
      "archive",
      "capabilities",
      "contractVersion",
      "description",
      "id",
      "name",
      "publisher",
      "ring",
      "signature",
      "version",
    ]);
    expect(canonical.entries[0]?.capabilities).toEqual(["files", "relay"]);

    // A platform declaration is signed as part of the entry, in code-unit order.
    const withPlatforms = JSON.parse(
      new TextDecoder().decode(
        canonicalMiniappIndexBytes(
          core({ entries: [entry({ platforms: ["mobile", "desktop"] })] }),
        ),
      ),
    ) as { entries: Record<string, unknown>[] };
    expect(withPlatforms.entries[0]?.platforms).toEqual(["desktop", "mobile"]);

    // An absent optional field contributes no key at all.
    const text = new TextDecoder().decode(canonicalMiniappIndexBytes(core({ entries: [entry()] })));
    expect(JSON.parse(text).entries[0].description).toBe("A whiteboard for the Suite.");
    const noDescription: MiniappIndexEntry = {
      id: "canvas",
      name: "Canvas",
      publisher: "suite",
      version: "0.2.0",
      ring: "stable",
      contractVersion: 1,
      capabilities: ["files", "relay"],
      archive: {
        url: "https://miniapps.suite.run/canvas-0.2.0.suiteminiapp",
        size: 12_345,
        sha256: "a".repeat(64),
      },
      signature: MANIFEST_SIGNATURE,
    };
    const absent = new TextDecoder().decode(
      canonicalMiniappIndexBytes(core({ entries: [noDescription] })),
    );
    expect(JSON.parse(absent).entries[0]).not.toHaveProperty("description");

    // Entry and signature order do not change the signed bytes.
    const withTwo = core({
      entries: [entry({ id: "zeta" }), entry({ id: "alpha" })],
    });
    const withTwoReversed = core({
      entries: [entry({ id: "alpha" }), entry({ id: "zeta" })],
    });
    expect(canonicalMiniappIndexBytes(withTwo)).toEqual(
      canonicalMiniappIndexBytes(withTwoReversed),
    );
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(withTwo, [operator.secretKeyBase64]);
    expect(canonicalMiniappIndexBytes(signed)).toEqual(canonicalMiniappIndexBytes(withTwo));
  });

  // spec: S12.9
  it("reads a version 1 index as contract 1 and stable without changing its bytes", async () => {
    const operator = await generateMiniappKeyPair();
    const normalized = core({
      version: 1,
      entries: [entry({ ring: "preview", contractVersion: 7, minSuperapp: 9 })],
    });
    const signed = signMiniappIndex(normalized, [operator.secretKeyBase64]);

    // A real v1 index has the flat archive fields and none of the v2 facts. The
    // signature above covers that v1 canonical form, not the normalised object.
    const v1Json = {
      ...signed,
      entries: signed.entries.map((value) => ({
        id: value.id,
        name: value.name,
        publisher: value.publisher,
        version: value.version,
        description: value.description,
        capabilities: value.capabilities,
        size: value.archive.size,
        sha256: value.archive.sha256,
        url: value.archive.url,
      })),
    };

    const parsed = parseMiniappIndexJson(JSON.stringify(v1Json));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.version).toBe(1);
    expect(parsed.value.entries[0]).toMatchObject({
      ring: "stable",
      contractVersion: 1,
      archive: {
        url: "https://miniapps.suite.run/canvas-0.2.0.suiteminiapp",
        size: 12_345,
        sha256: "a".repeat(64),
      },
    });
    expect(parsed.value.entries[0]).not.toHaveProperty("signature");

    // Verification still uses the v1 canonical bytes, so the old signature holds.
    const verified = await verifyMiniappIndex(parsed.value, {
      operatorKeys: [operator.publicKeyBase64],
      now: NOW,
    });
    expect(verified.ok).toBe(true);
  });

  // spec: S12.2
  it("refuses a duplicate JSON key before parsing and caps the index size", () => {
    const operatorSigned = {
      ...core(),
      signatures: [{ key: "a".repeat(32), signature: "c2ln" }],
    };
    const text = JSON.stringify(operatorSigned).replace(
      '"threshold":1',
      '"threshold":1,"threshold":1',
    );
    const duplicate = parseMiniappIndexJson(text);
    expect(duplicate).toEqual({
      ok: false,
      issues: [{ path: "threshold", message: 'duplicate key "threshold"' }],
    });

    const tooLarge = `{"padding":"${"a".repeat(MAX_INDEX_BYTES)}"}`;
    const large = parseMiniappIndexJson(tooLarge);
    expect(large.ok).toBe(false);
    if (!large.ok) expect(large.issues[0]?.message).toContain("larger");
  });
});

/**
 * The index published before the superapp/miniapp rename (S12.9).
 *
 * It carries `minHost` where a current index writes `minSuperapp`. The field is
 * the same fact, but it sits in a different sorted position, so the operator
 * signature covers different bytes. Reading it must accept the old spelling and
 * remember it; a corrected index must sign over the new one.
 */
describe("a catalogue index published before the rename", () => {
  // spec: S12.9
  it("parses, verifies and digests the live sequence-13 document under minHost", async () => {
    const parsed = parseMiniappIndexJson(SEQUENCE_13);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // The document is read, not rewritten: the caller sees one entry type with
    // the current field name, and the parse records the spelling it saw.
    expect(parsed.floorSpelling).toBe("minHost");
    expect(parsed.value.version).toBe(2);
    expect(parsed.value.sequence).toBe(13);
    expect(parsed.value.entries).toHaveLength(4);
    expect(parsed.value.entries[0]?.minSuperapp).toBe(1);
    expect(parsed.value.entries[0]).not.toHaveProperty("minHost");

    const verified = await verifyMiniappIndex(parsed.value, {
      operatorKeys: [SUITE_INDEX_PUBLIC_KEY],
      now: new Date(parsed.value.generatedAt),
      floorSpelling: parsed.floorSpelling,
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;

    // The digest names the bytes that were actually published, which is what
    // the next index must carry as `previous`.
    expect(verified.digest).toBe(SEQUENCE_13_DIGEST);
    expect(await miniappIndexDigest(parsed.value, parsed.floorSpelling)).toBe(SEQUENCE_13_DIGEST);
    expect(new TextDecoder().decode(canonicalMiniappIndexBytes(parsed.value, "minHost"))).toContain(
      '"minHost":1',
    );

    // Text in, one call: the same parse's spelling reaches verification.
    const verifiedJson = await verifyMiniappIndexJson(SEQUENCE_13, {
      operatorKeys: [SUITE_INDEX_PUBLIC_KEY],
      now: new Date(parsed.value.generatedAt),
    });
    expect(verifiedJson.ok).toBe(true);
    if (verifiedJson.ok) expect(verifiedJson.digest).toBe(SEQUENCE_13_DIGEST);
  });

  // spec: S12.9
  it("signs and verifies a corrected index over minSuperapp", async () => {
    const live = parseMiniappIndexJson(SEQUENCE_13);
    expect(live.ok).toBe(true);
    if (!live.ok) return;

    const operator = await generateMiniappKeyPair();
    const corrected: MiniappIndexCore = {
      format: live.value.format,
      version: live.value.version,
      sequence: live.value.sequence,
      generatedAt: live.value.generatedAt,
      ...(live.value.previous === undefined ? {} : { previous: live.value.previous }),
      expires: live.value.expires,
      threshold: 1,
      entries: live.value.entries,
    };
    const signed = signMiniappIndex(corrected, [operator.secretKeyBase64]);

    // A corrected index writes the current spelling, and its entries do not
    // gain the old key.
    expect(signed.entries[0]?.minSuperapp).toBe(1);
    const text = new TextDecoder().decode(canonicalMiniappIndexBytes(signed));
    expect(text).toContain('"minSuperapp":1');
    expect(text).not.toContain('"minHost"');

    const verified = await verifyMiniappIndex(signed, {
      operatorKeys: [operator.publicKeyBase64],
      now: new Date(corrected.generatedAt),
    });
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;

    // Renaming the key really does change the bytes: the corrected document
    // cannot name the legacy digest as its own.
    expect(verified.digest).not.toBe(SEQUENCE_13_DIGEST);
    // Nor does the legacy spelling verify a corrected signature.
    const asLegacyBytes = await verifyMiniappIndex(signed, {
      operatorKeys: [operator.publicKeyBase64],
      now: new Date(corrected.generatedAt),
      floorSpelling: "minHost",
    });
    expect(asLegacyBytes.ok).toBe(false);
    if (!asLegacyBytes.ok) expect(asLegacyBytes.reason).toBe("signature");
  });

  // spec: S12.9
  it("refuses an index that carries both floor spellings", async () => {
    const operator = await generateMiniappKeyPair();
    const signed = signMiniappIndex(core(), [operator.secretKeyBase64]);

    // Both on one entry: the reader would have to choose which value the
    // signature covers.
    const plannerHost = { ...entry({ id: "planner" }), minHost: 1 };
    const perEntry = parseMiniappIndex({
      ...signed,
      entries: [{ ...entry({ minSuperapp: 1 }), minHost: 1 }],
    });
    expect(perEntry.ok).toBe(false);
    if (!perEntry.ok) {
      expect(perEntry.issues.map((issue) => issue.path)).toContain("entries.0.minSuperapp");
    }

    // One entry each: one index records one spelling, so a mixed document is
    // refused rather than half-written by canonicalisation.
    const mixed = parseMiniappIndex({
      ...signed,
      entries: [entry({ id: "canvas", minSuperapp: 1 }), plannerHost],
    });
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) {
      expect(mixed.issues.map((issue) => issue.path)).toContain("entries");
    }

    // And through JSON, where the duplicate-key scan cannot see two different
    // keys carrying the same fact.
    const mixedText = JSON.parse(JSON.stringify(signed)) as {
      entries: Record<string, unknown>[];
      signatures: unknown[];
    };
    mixedText.entries = [{ ...entry({ id: "canvas", minSuperapp: 1 }) }, { ...plannerHost }];
    expect(parseMiniappIndexJson(JSON.stringify(mixedText)).ok).toBe(false);
  });
});
