import {
  digestMiniappFiles,
  generateMiniappKeyPair,
  MINIAPP_FORMAT,
  type MiniappManifest,
  type MiniappManifestCore,
  parseMiniappManifest,
  sha256Hex,
  signMiniappManifest,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "@suite/miniapp";
import { zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import {
  buildMiniappArchive,
  MiniappArchiveError,
  type MiniappArchiveErrorCode,
  readMiniappArchive,
} from "./archive.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * A signed miniapp with a throwaway key.
 *
 * The real pin is never used here: a test that signed with it would need the release secret, and a
 * test that verified with it would pass only while the shipped key happened to be the one on the
 * machine. Generated keys keep the archive contract independent of the trust root.
 */
async function signedMiniapp(): Promise<{
  readonly manifest: MiniappManifest;
  readonly files: Record<string, Uint8Array>;
  readonly publicKey: string;
}> {
  const files: Record<string, Uint8Array> = {
    "index.html": encoder.encode("<!doctype html><title>Demo</title>"),
    "assets/app.js": encoder.encode("console.log('demo');"),
  };
  const keys = await generateMiniappKeyPair();
  const core: MiniappManifestCore = {
    format: MINIAPP_FORMAT,
    id: "demo",
    name: "Demo",
    version: "1.0.0",
    entry: "index.html",
    contractVersion: 1,
    capabilities: [] as const,
    files: await digestMiniappFiles(files),
  };
  return {
    manifest: { ...core, signature: signMiniappManifest(core, keys.secretKeyBase64) },
    files,
    publicKey: keys.publicKeyBase64,
  };
}

async function readCode(bytes: Uint8Array, limits?: Parameters<typeof readMiniappArchive>[1]) {
  try {
    await readMiniappArchive(bytes, limits);
    return undefined;
  } catch (error) {
    return error instanceof MiniappArchiveError ? error.code : undefined;
  }
}

function buildCode(
  manifest: MiniappManifest,
  files: Readonly<Record<string, Uint8Array>>,
): MiniappArchiveErrorCode | undefined {
  try {
    buildMiniappArchive(manifest, files);
    return undefined;
  } catch (error) {
    return error instanceof MiniappArchiveError ? error.code : undefined;
  }
}

/**
 * A zip whose local headers declare their sizes.
 *
 * `zipSync` takes a record, so it cannot write the same name twice. This writer can, which is the
 * only way to exercise the duplicate rule with a real archive. The central directory is present so
 * the reader's completeness check sees a finished archive; the CRC is zero because the reader does
 * not trust it either.
 */
function zipEntries(
  entries: readonly {
    readonly name: string;
    readonly bytes: Uint8Array;
    /** What the local header claims, when it should disagree with `bytes`. */
    readonly declaredSize?: number;
    /** A Unix file mode, to write into the central directory only. */
    readonly unixMode?: number;
    /**
     * The compression method both headers declare. `fflate` writes 0 (stored) and
     * cannot be asked for another, so a test renames the method of a real archive
     * rather than hand-assembling a deflate stream.
     */
    readonly method?: number;
  }[],
): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const local = new Uint8Array(30 + name.byteLength + entry.bytes.byteLength);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04_03_4b_50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, entry.method ?? 0, true);
    localView.setUint32(18, entry.bytes.byteLength, true);
    localView.setUint32(22, entry.declaredSize ?? entry.bytes.byteLength, true);
    localView.setUint16(26, name.byteLength, true);
    local.set(name, 30);
    local.set(entry.bytes, 30 + name.byteLength);
    locals.push(local);

    const central = new Uint8Array(46 + name.byteLength);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02_01_4b_50, true);
    // Unix made-by high byte plus the mode in the high half of the external attributes.
    centralView.setUint16(4, entry.unixMode === undefined ? 20 : 0x03_1e, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(10, entry.method ?? 0, true);
    centralView.setUint32(20, entry.bytes.byteLength, true);
    centralView.setUint32(24, entry.bytes.byteLength, true);
    centralView.setUint16(28, name.byteLength, true);
    if (entry.unixMode !== undefined) {
      centralView.setUint32(38, (entry.unixMode << 16) >>> 0, true);
    }
    centralView.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.byteLength;
  }

  const localSize = locals.reduce((total, part) => total + part.byteLength, 0);
  const centralSize = centrals.reduce((total, part) => total + part.byteLength, 0);
  const out = new Uint8Array(localSize + centralSize + 22);

  let cursor = 0;
  for (const part of [...locals, ...centrals]) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }

  const view = new DataView(out.buffer);
  view.setUint32(cursor, 0x06_05_4b_50, true);
  view.setUint16(cursor + 8, entries.length, true);
  view.setUint16(cursor + 10, entries.length, true);
  view.setUint32(cursor + 12, centralSize, true);
  view.setUint32(cursor + 16, localSize, true);

  return out;
}

describe("miniapp archives", () => {
  it("round-trips a signed manifest and its files", async () => {
    const { manifest, files, publicKey } = await signedMiniapp();
    const archive = buildMiniappArchive(manifest, files);
    const read = await readMiniappArchive(archive);

    const parsed = parseMiniappManifest(JSON.parse(decoder.decode(read.manifestBytes)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(await verifyMiniappSignature(parsed.value, publicKey)).toBe(true);
    expect(
      await verifyMiniappFiles(parsed.value, async (path) => read.files.get(path) ?? null),
    ).toEqual([]);
    expect([...read.files.keys()].sort()).toEqual(["assets/app.js", "index.html"]);
    expect(decoder.decode(read.files.get("index.html"))).toContain("Demo");
  });

  it("refuses paths that leave the miniapp", async () => {
    for (const path of ["../escape", "/absolute", "a/../../b", "a\\b", "dir/", "a\u0000b"]) {
      const archive = zipSync({ [path]: encoder.encode("no") });
      expect(await readCode(archive)).toBe("invalid-path");
    }
  });

  it("refuses a path that appears twice", async () => {
    const archive = zipEntries([
      { name: "miniapp.json", bytes: encoder.encode("{}") },
      { name: "index.html", bytes: encoder.encode("one") },
      { name: "index.html", bytes: encoder.encode("two") },
    ]);
    expect(await readCode(archive)).toBe("duplicate-path");
  });

  it("refuses a symlink or non-regular entry in the central directory", async () => {
    for (const unixMode of [0o12_07_77, 0o02_06_44, 0o14_06_44]) {
      const archive = zipEntries([
        { name: "miniapp.json", bytes: encoder.encode("{}"), unixMode: 0o10_06_44 },
        { name: "index.html", bytes: encoder.encode("no"), unixMode },
      ]);
      expect(await readCode(archive)).toBe("not-regular");
    }

    // A regular Unix mode is still accepted; the mode check is not "any mode at all".
    const regular = zipEntries([
      { name: "miniapp.json", bytes: encoder.encode("{}"), unixMode: 0o10_06_44 },
      { name: "index.html", bytes: encoder.encode("no"), unixMode: 0o10_06_44 },
    ]);
    expect(await readCode(regular)).toBeUndefined();
  });

  it("requires one manifest at the root", async () => {
    const missing = zipEntries([{ name: "index.html", bytes: encoder.encode("no manifest") }]);
    expect(await readCode(missing)).toBe("missing-manifest");

    const twice = zipEntries([
      { name: "miniapp.json", bytes: encoder.encode("{}") },
      { name: "miniapp.json", bytes: encoder.encode("{}") },
    ]);
    expect(await readCode(twice)).toBe("duplicate-path");
  });

  it("refuses a compression method it cannot read as a refusal, not a defect", async () => {
    // fflate registers only stored and deflate. A stored archive that another tool
    // renames to bzip2 or LZMA would reach an undefined decompressor and throw, which
    // used to escape as a defect and crash the fiber instead of refusing the file.
    for (const method of [12, 14]) {
      const archive = zipEntries([{ name: "miniapp.json", bytes: encoder.encode("{}"), method }]);
      await expect(readMiniappArchive(archive)).rejects.toMatchObject({
        code: "invalid-zip",
        message: "The archive uses a compression method this superapp cannot read.",
      });
    }

    // Stored is still read, so the refusal is about the method and not about the rename.
    const stored = zipEntries([{ name: "miniapp.json", bytes: encoder.encode("{}") }]);
    expect(await readCode(stored)).toBeUndefined();
  });

  it("gives a structural problem the damaged refusal, not a method one", async () => {
    // Declaring deflate without deflate bytes is a damaged entry, not a method this
    // build lacks. fflate reports that through `ondata`, so the sentence comes from the
    // entry handler; the method check never fires and no message claims a method it did
    // not observe.
    const archive = zipEntries([{ name: "miniapp.json", bytes: encoder.encode("{}"), method: 8 }]);
    await expect(readMiniappArchive(archive)).rejects.toMatchObject({
      code: "invalid-zip",
      message: "The archive is damaged.",
    });
  });

  it("refuses input that is not a zip", async () => {
    expect(await readCode(encoder.encode("not a zip"))).toBe("invalid-zip");
  });

  it("enforces the input, file, total and count limits", async () => {
    const { manifest, files } = await signedMiniapp();
    const archive = buildMiniappArchive(manifest, files);

    expect(await readCode(archive, { maxArchiveBytes: archive.byteLength - 1 })).toBe("too-large");
    expect(await readCode(archive, { maxFileBytes: 1 })).toBe("too-large");
    expect(await readCode(archive, { maxTotalBytes: 1 })).toBe("too-large");
    expect(await readCode(archive, { maxFiles: 2 })).toBe("too-many-files");
  });

  it("refuses an entry that grows past or ends before its declared size", async () => {
    // The reader checks the bytes it actually received against the local header,
    // not only the header's own limit.
    const grown = zipEntries([
      { name: "miniapp.json", bytes: encoder.encode("{}"), declaredSize: 1 },
    ]);
    expect(await readCode(grown)).toBe("invalid-zip");

    const short = zipEntries([
      { name: "miniapp.json", bytes: encoder.encode("{}"), declaredSize: 3 },
    ]);
    expect(await readCode(short)).toBe("invalid-zip");
  });

  it("refuses a miniapp.json payload when building", async () => {
    const { manifest, files } = await signedMiniapp();
    const withManifest = { ...files, "miniapp.json": encoder.encode("{}") };
    expect(buildCode(manifest, withManifest)).toBe("duplicate-path");
    expect(buildCode(manifest, { "../escape": encoder.encode("no") })).toBe("invalid-path");
  });

  it("builds the same bytes when the clock moves", async () => {
    const { manifest, files } = await signedMiniapp();
    let first: Uint8Array = new Uint8Array();
    let second: Uint8Array = new Uint8Array();

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2024-01-01T00:00:00Z"));
      first = buildMiniappArchive(manifest, files);
      vi.setSystemTime(new Date("2026-11-22T18:00:00Z"));
      second = buildMiniappArchive(manifest, files);
    } finally {
      vi.useRealTimers();
    }

    expect(second).toEqual(first);
    expect(await sha256Hex(second)).toBe(await sha256Hex(first));

    // The fixed timestamp is also still a readable archive.
    const read = await readMiniappArchive(first);
    expect([...read.files.keys()].sort()).toEqual(["assets/app.js", "index.html"]);
  });

  it("keeps a payload file named __proto__", async () => {
    const { manifest } = await signedMiniapp();
    const files: Record<string, Uint8Array> = Object.create(null);
    files["index.html"] = encoder.encode("<!doctype html><title>Demo</title>");
    Object.defineProperty(files, "__proto__", {
      value: encoder.encode("proto payload"),
      enumerable: true,
    });

    const read = await readMiniappArchive(buildMiniappArchive(manifest, files));
    expect([...read.files.keys()].filter((path) => path === "__proto__")).toEqual(["__proto__"]);
    expect(decoder.decode(read.files.get("__proto__"))).toBe("proto payload");
  });
});
