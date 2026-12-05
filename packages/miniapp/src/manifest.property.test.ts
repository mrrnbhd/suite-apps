import { describe, expect, it } from "@effect/vitest";
import { Result, Schema } from "effect";
import fc from "fast-check";
import { MINIAPP_CAPABILITIES } from "./capabilities.js";
import { parseWith } from "./contracts/parse.js";
import { miniappManifestSchema, parseMiniappManifest } from "./manifest.js";

const ID = /^[a-z][a-z0-9-]{0,10}$/u;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u;

const manifestArbitrary = fc
  .record({
    id: fc.stringMatching(ID),
    name: fc.string({ minLength: 1, maxLength: 64 }),
    version: fc.stringMatching(SEMVER),
    capabilities: fc.uniqueArray(fc.constantFrom(...MINIAPP_CAPABILITIES), { maxLength: 4 }),
    fileExtensions: fc.uniqueArray(fc.stringMatching(/^[a-z0-9]{1,8}$/u), { maxLength: 8 }),
  })
  .map((value) => ({
    format: "suite.miniapp",
    id: value.id,
    name: value.name,
    version: value.version,
    entry: "index.html",
    contractVersion: 1,
    capabilities: value.capabilities,
    contributions: {
      fileExtensions: value.fileExtensions.map((extension) => `.${extension}`),
    },
    files: [{ path: "index.html", sha256: "a".repeat(64), bytes: 12 }],
    signature: "c2lnbmF0dXJl",
  }));

describe("the manifest codec", () => {
  it("decodes and encodes a manifest as an identity", () => {
    fc.assert(
      fc.property(manifestArbitrary, (manifest) => {
        const decoded = parseWith(miniappManifestSchema, manifest);
        expect(decoded.ok).toBe(true);
        if (!decoded.ok) return;
        const encoded = Schema.encodeUnknownResult(miniappManifestSchema)(decoded.value, {
          onExcessProperty: "error",
        });
        expect(Result.isSuccess(encoded)).toBe(true);
        if (!Result.isSuccess(encoded)) return;
        expect(parseWith(miniappManifestSchema, encoded.success)).toEqual({
          ok: true,
          value: decoded.value,
        });
      }),
      { numRuns: 50 },
    );
  });

  it("refuses a manifest with a missing required field", () => {
    const manifest = {
      format: "suite.miniapp",
      name: "Canvas",
      version: "1.0.0",
      entry: "index.html",
      contractVersion: 1,
      capabilities: [],
      files: [{ path: "index.html", sha256: "a".repeat(64), bytes: 1 }],
      signature: "c2lnbmF0dXJl",
    };
    expect(parseMiniappManifest(manifest).ok).toBe(false);
  });

  it("treats an unknown field as a refusal, as it always has", () => {
    const manifest = {
      format: "suite.miniapp",
      id: "canvas",
      name: "Canvas",
      version: "1.0.0",
      entry: "index.html",
      contractVersion: 1,
      capabilities: [],
      files: [{ path: "index.html", sha256: "a".repeat(64), bytes: 1 }],
      signature: "c2lnbmF0dXJl",
      exec: "/usr/bin/canvas",
    };
    const parsed = parseMiniappManifest(manifest);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues.some((issue) => issue.path === "exec")).toBe(true);
  });
});
