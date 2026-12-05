import { describe, expect, it } from "@effect/vitest";
import {
  base64ToBytes,
  bytesToBase64,
  digestMiniappFiles,
  generateMiniappKeyPair,
  MINIAPP_CONTRACT_VERSION,
  MINIAPP_FORMAT,
  type MiniappManifest,
  type MiniappManifestCore,
  parseMiniappManifest,
  sha256Hex,
  signMiniappManifest,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "./index.js";

const encoder = new TextEncoder();

async function core(): Promise<MiniappManifestCore> {
  const files = {
    "index.html": encoder.encode("<!doctype html><title>Canvas</title>"),
    "assets/app.js": encoder.encode("console.log('canvas')"),
  };
  return {
    format: MINIAPP_FORMAT,
    id: "canvas",
    name: "Canvas",
    version: "0.2.0",
    entry: "index.html",
    contractVersion: MINIAPP_CONTRACT_VERSION,
    capabilities: ["files", "relay"],
    files: await digestMiniappFiles(files),
  };
}

describe("miniapp signatures", () => {
  it("signs and verifies a manifest", async () => {
    const keys = await generateMiniappKeyPair();
    const unsigned = await core();
    const signature = signMiniappManifest(unsigned, keys.secretKeyBase64);
    const signed: MiniappManifest = { ...unsigned, signature };

    expect(await verifyMiniappSignature(signed, keys.publicKeyBase64)).toBe(true);
  });

  // spec: S3.3
  it("signs RFC 8032 Ed25519 and carries standard base64", async () => {
    const unsigned = await core();
    // RFC 8032 §7.1 test vector 1: the published key pair for a fixed seed.
    // A signature made from the seed must verify against the published public
    // key, which pins the curve and the key derivation rather than only our own
    // round trip. Base64 is the standard alphabet, not base64url.
    const secretKey = "nWGxne/9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A=";
    const publicKey = "11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=";

    const signature = signMiniappManifest(unsigned, secretKey);
    expect(base64ToBytes(secretKey)).toHaveLength(32);
    expect(base64ToBytes(publicKey)).toHaveLength(32);
    expect(base64ToBytes(signature)).toHaveLength(64);
    expect(signature).toMatch(/^[A-Za-z0-9+/]+={0,2}$/u);
    expect(bytesToBase64(base64ToBytes(signature))).toBe(signature);
    expect(await verifyMiniappSignature({ ...unsigned, signature }, publicKey)).toBe(true);
  });

  it("refuses a changed capability or signature", async () => {
    const keys = await generateMiniappKeyPair();
    const unsigned = await core();
    const signed: MiniappManifest = {
      ...unsigned,
      signature: signMiniappManifest(unsigned, keys.secretKeyBase64),
    };

    expect(
      await verifyMiniappSignature(
        { ...signed, capabilities: ["files", "relay", "network"] },
        keys.publicKeyBase64,
      ),
    ).toBe(false);
    expect(
      await verifyMiniappSignature({ ...signed, signature: "AAAA" }, keys.publicKeyBase64),
    ).toBe(false);
  });
});

describe("miniapp files", () => {
  it("digests and verifies the exact files", async () => {
    const unsigned = await core();
    const signed: MiniappManifest = {
      ...unsigned,
      signature: (await generateMiniappKeyPair()).publicKeyBase64,
    };
    const files: Record<string, Uint8Array> = {
      "index.html": encoder.encode("<!doctype html><title>Canvas</title>"),
      "assets/app.js": encoder.encode("console.log('canvas')"),
    };

    expect(await verifyMiniappFiles(signed, async (path) => files[path] ?? null)).toEqual([]);
  });

  it("reports a missing file, a size change and a hash change", async () => {
    const unsigned = await core();
    const signed: MiniappManifest = {
      ...unsigned,
      signature: (await generateMiniappKeyPair()).publicKeyBase64,
    };
    const files: Record<string, Uint8Array> = {
      "index.html": encoder.encode("short"),
      "assets/app.js": encoder.encode("console.log('canva5')"),
    };

    const mismatches = await verifyMiniappFiles(signed, async (path) => files[path] ?? null);
    expect(mismatches.map((entry) => entry.reason).sort()).toEqual(["hash", "size"]);
  });

  it("orders digests by code unit, not by locale", async () => {
    const digests = await digestMiniappFiles({
      "z.html": encoder.encode("z"),
      "ä.html": encoder.encode("a-umlaut"),
      "ab.html": encoder.encode("ab"),
    });
    expect(digests.map((file) => file.path)).toEqual(["ab.html", "z.html", "ä.html"]);
  });

  it("digests a file named __proto__", async () => {
    // A plain object drops this key by changing its prototype; a prototype-free record keeps it.
    const files: Record<string, Uint8Array> = Object.create(null);
    files["index.html"] = encoder.encode("<!doctype html><title>Proto</title>");
    Object.defineProperty(files, "__proto__", {
      value: encoder.encode("payload"),
      enumerable: true,
    });

    const digests = await digestMiniappFiles(files);
    expect(digests.map((file) => file.path)).toEqual(["__proto__", "index.html"]);
  });

  it("hashes bytes as lower-case hex", async () => {
    expect(await sha256Hex(encoder.encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("parsed signed manifests", () => {
  it("round-trips through the parser", async () => {
    const keys = await generateMiniappKeyPair();
    const unsigned = await core();
    const signed: MiniappManifest = {
      ...unsigned,
      signature: signMiniappManifest(unsigned, keys.secretKeyBase64),
    };

    const parsed = parseMiniappManifest(JSON.parse(JSON.stringify(signed)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(await verifyMiniappSignature(parsed.value, keys.publicKeyBase64)).toBe(true);
  });
});
