import { describe, expect, it } from "@effect/vitest";
import type { MiniappCapability } from "./capabilities.js";
import {
  canonicalManifestBytes,
  DEFAULT_MINIAPP_RING,
  isSafeMiniappPath,
  MINIAPP_CONTRACT_VERSION,
  MINIAPP_FORMAT,
  type MiniappManifest,
  type MiniappManifestCore,
  miniappAllows,
  miniappFitsSuperapp,
  miniappMinimumSuperapp,
  miniappRing,
  parseMiniappManifest,
  parseMiniappManifestJson,
} from "./manifest.js";
import {
  digestMiniappFiles,
  generateMiniappKeyPair,
  sha256Hex,
  signMiniappManifest,
  verifyMiniappSignature,
} from "./signature.js";

const decoder = new TextDecoder();
const encoder = new TextEncoder();

function manifest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: MINIAPP_FORMAT,
    id: "canvas",
    name: "Canvas",
    version: "0.2.0",
    entry: "index.html",
    contractVersion: MINIAPP_CONTRACT_VERSION,
    capabilities: ["files", "relay"],
    contributions: {
      commands: [{ id: "canvas.new-card", title: "New card", keybinding: "CmdOrCtrl+N" }],
      menus: [{ menu: "file", command: "canvas.new-card" }],
      fileExtensions: [".canvas"],
      deepLinks: ["canvas"],
    },
    files: [
      { path: "index.html", sha256: "a".repeat(64), bytes: 10 },
      { path: "assets/app.js", sha256: "b".repeat(64), bytes: 20 },
    ],
    signature: "c2lnbmF0dXJl",
    ...overrides,
  };
}

/** One value for every optional field family in `manifest.schema.json`. */
function everyOptionalField(): Record<string, unknown> {
  return {
    description: "A local-first chart miniapp.",
    ring: "preview",
    minSuperapp: 2,
    publisher: { key: "A".repeat(44), id: "suite" },
    optionalCapabilities: ["notifications"],
    documents: [
      {
        id: "chart",
        format: "suite.chart",
        version: 3,
        mode: "single",
        migrations: [{ from: 1, to: 2, entry: "migrate-1-2.html" }],
        projection: "project.html",
        criticalFields: ["title"],
      },
    ],
    blobs: [{ store: "assets", class: "asset" }],
    sync: { documents: ["chart"], blobs: ["assets"] },
    network: { allow: ["https://api.example.com"] },
    platforms: ["desktop", "mobile"],
    input: ["pointer", "keyboard"],
    defaultLocale: "en",
    locales: ["en", "fr"],
    contributions: {
      commands: [
        {
          id: "canvas.new-card",
          title: "New card",
          subtitle: "Canvas",
          keywords: ["card", "new"],
          scope: "global",
          provider: "commands",
        },
      ],
      providers: [
        { kind: "commands", entry: "commands", scopes: ["global"] },
        { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
      ],
      menus: [{ menu: "file", command: "canvas.new-card" }],
      fileExtensions: [".canvas"],
      deepLinks: ["canvas"],
    },
    widgets: [
      {
        id: "summary",
        title: "Summary",
        size: "2x1",
        capabilities: ["capture"],
        action: {
          kind: "capture",
          fields: [{ id: "note", label: "Note", type: "text" }],
        },
      },
    ],
    codeWidgets: [
      {
        id: "chart-card",
        title: "Chart card",
        size: "1x1",
        capabilities: ["capture"],
        action: { kind: "capture" },
        settings: [],
        entry: "widget.html",
        sha256: "e".repeat(64),
        fallback: {
          id: "chart-card",
          title: "Chart card",
          size: "1x1",
          capabilities: ["capture"],
          action: { kind: "capture" },
        },
      },
    ],
    components: [{ kind: "map", fallback: "web" }],
    subpackages: [{ id: "reports", entry: "reports/index.html" }],
    addons: [{ id: "chart-export", version: "1.0.0", sha256: "b".repeat(64) }],
    export: { entry: "export.html" },
    license: "MIT",
    source: "https://example.com/chart",
    deprecated: false,
    replacement: "chart-pro",
    sunset: "2027-01-01",
  };
}

/** Whether a parsed JSON value carries `null` anywhere. */
function hasNull(value: unknown): boolean {
  if (value === null) return true;
  if (Array.isArray(value)) return value.some((item) => hasNull(item));
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((item) => hasNull(item));
  }
  return false;
}

function canonicalJson(value: MiniappManifest): Record<string, unknown> {
  return JSON.parse(decoder.decode(canonicalManifestBytes(value))) as Record<string, unknown>;
}

describe("the miniapp manifest", () => {
  it("accepts a complete manifest", () => {
    const parsed = parseMiniappManifest(manifest());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.id).toBe("canvas");
    expect(parsed.value.capabilities).toEqual(["files", "relay"]);
    expect(parsed.value.contributions?.fileExtensions).toEqual([".canvas"]);
  });

  // spec: S3.5
  it("accepts every optional field family the spec names", () => {
    const parsed = parseMiniappManifest(manifest(everyOptionalField()));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.publisher?.id).toBe("suite");
    expect(parsed.value.documents?.[0]?.id).toBe("chart");
    expect(parsed.value.codeWidgets?.[0]?.fallback.id).toBe("chart-card");
    expect(parsed.value.addons?.[0]?.version).toBe("1.0.0");
  });

  it("requires every file to be unique and the entry to be listed", () => {
    const parsed = parseMiniappManifest(
      manifest({
        entry: "missing.html",
        files: [
          { path: "index.html", sha256: "a".repeat(64), bytes: 10 },
          { path: "index.html", sha256: "b".repeat(64), bytes: 20 },
        ],
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path.includes("entry"))).toBe(true);
    expect(parsed.issues.some((issue) => issue.message.includes("duplicate"))).toBe(true);
  });

  // spec: S3.5
  it("accepts a superapp kind this tree has never heard of", () => {
    const parsed = parseMiniappManifest(manifest({ platforms: ["desktop", "tv", "watch"] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.platforms).toEqual(["desktop", "tv", "watch"]);
  });

  // spec: S3.5
  it("still refuses a malformed platform value or a duplicate", () => {
    const malformed = parseMiniappManifest(manifest({ platforms: ["Desktop"] }));
    expect(malformed.ok).toBe(false);
    const duplicate = parseMiniappManifest(manifest({ platforms: ["desktop", "desktop"] }));
    expect(duplicate.ok).toBe(false);
  });

  it("refuses an unknown capability and an unknown field", () => {
    const parsed = parseMiniappManifest(manifest({ capabilities: ["files", "root"], extra: true }));
    expect(parsed.ok).toBe(false);
  });

  it("refuses a duplicate command and a bad file extension", () => {
    const parsed = parseMiniappManifest(
      manifest({
        contributions: {
          commands: [
            { id: "canvas.new", title: "New" },
            { id: "canvas.new", title: "Again" },
          ],
          fileExtensions: ["canvas"],
        },
      }),
    );
    expect(parsed.ok).toBe(false);
  });

  it("accepts the command and provider declarations the Command Surface uses", () => {
    const parsed = parseMiniappManifest(
      manifest({
        contributions: {
          commands: [
            {
              id: "canvas.new-card",
              title: "New card",
              subtitle: "Canvas",
              keywords: ["card", "new"],
              icon: "assets/app.js",
              scope: "global",
              provider: "commands",
            },
          ],
          providers: [
            { kind: "commands", entry: "commands", scopes: ["global"] },
            { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
          ],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.contributions?.providers).toEqual([
      { kind: "commands", entry: "commands", scopes: ["global"] },
      { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
    ]);
  });

  it("refuses an undeclared provider, a bad kind and an icon not in files", () => {
    const undeclared = parseMiniappManifest(
      manifest({
        contributions: {
          commands: [{ id: "canvas.new", title: "New", provider: "missing" }],
          providers: [{ kind: "commands", entry: "commands" }],
        },
      }),
    );
    expect(undeclared.ok).toBe(false);

    const badKind = parseMiniappManifest(
      manifest({
        contributions: {
          providers: [{ kind: "telemetry", entry: "metrics" }],
        },
      }),
    );
    expect(badKind.ok).toBe(false);

    const icon = parseMiniappManifest(
      manifest({
        contributions: {
          commands: [{ id: "canvas.new", title: "New", icon: "missing.png" }],
        },
      }),
    );
    expect(icon.ok).toBe(false);
  });

  it("refuses duplicate providers and duplicate scopes", () => {
    const duplicateProvider = parseMiniappManifest(
      manifest({
        contributions: {
          providers: [
            { kind: "commands", entry: "commands" },
            { kind: "commands", entry: "commands" },
          ],
        },
      }),
    );
    expect(duplicateProvider.ok).toBe(false);

    const duplicateScope = parseMiniappManifest(
      manifest({
        contributions: {
          providers: [{ kind: "scopes", entry: "scopes", scopes: ["today", "today"] }],
        },
      }),
    );
    expect(duplicateScope.ok).toBe(false);
  });

  it("refuses a non-HTML entry", () => {
    const parsed = parseMiniappManifest(
      manifest({
        entry: "index.js",
        files: [{ path: "index.js", sha256: "a".repeat(64), bytes: 10 }],
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path === "entry")).toBe(true);
  });

  it("refuses a traversal in a file path", () => {
    const parsed = parseMiniappManifest(
      manifest({
        files: [
          { path: "index.html", sha256: "a".repeat(64), bytes: 10 },
          { path: "../outside", sha256: "b".repeat(64), bytes: 20 },
        ],
      }),
    );
    expect(parsed.ok).toBe(false);
  });

  it("refuses a version that is not semver", () => {
    // The install path never needs its own segment check for an archive: the
    // schema refuses the slash before a path can be joined.
    const parsed = parseMiniappManifest(manifest({ version: "1.0.0/../../escape" }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path === "version")).toBe(true);
  });

  it("refuses a description longer than the launcher can show", () => {
    expect(parseMiniappManifest(manifest({ description: "x".repeat(201) })).ok).toBe(false);
    expect(parseMiniappManifest(manifest({ description: "" })).ok).toBe(false);
  });

  // spec: S6.3
  it("accepts the noun a superapp shows for a document", () => {
    const parsed = parseMiniappManifest(
      manifest({
        documents: [
          {
            id: "canvas",
            format: "suite.canvas",
            version: 6,
            name: { singular: "Canvas", plural: "Canvases" },
          },
        ],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.documents?.[0]?.name).toEqual({
      singular: "Canvas",
      plural: "Canvases",
    });

    // A manifest is signed as written, so a padded word is refused before it can be stored
    // trimmed: the bytes that verify must be the bytes that were signed.
    const padded = parseMiniappManifest(
      manifest({
        documents: [
          {
            id: "canvas",
            format: "suite.canvas",
            version: 6,
            name: { singular: " Canvas ", plural: " Canvases " },
          },
        ],
      }),
    );
    expect(padded.ok).toBe(false);
  });

  // spec: S6.3
  it("refuses a noun that is blank, incomplete, too long or carries another key", () => {
    const withName = (name: unknown) =>
      manifest({
        documents: [{ id: "canvas", format: "suite.canvas", version: 6, name }],
      });

    expect(parseMiniappManifest(withName({ singular: " ", plural: "Canvases" })).ok).toBe(false);
    expect(parseMiniappManifest(withName({ singular: "Canvas" })).ok).toBe(false);
    expect(parseMiniappManifest(withName({ plural: "Canvases" })).ok).toBe(false);
    expect(
      parseMiniappManifest(withName({ singular: "Canvas", plural: "Canvases", short: "C" })).ok,
    ).toBe(false);
    expect(
      parseMiniappManifest(withName({ singular: "C".repeat(41), plural: "Canvases" })).ok,
    ).toBe(false);
  });

  // spec: S6.3
  it("leaves the noun absent when a miniapp declares none", () => {
    const parsed = parseMiniappManifest(
      manifest({ documents: [{ id: "canvas", format: "suite.canvas", version: 6 }] }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.documents?.[0]).not.toHaveProperty("name");
  });
});

describe("canonical manifest bytes", () => {
  // spec: S3.3
  it("does not depend on the order of capabilities or files", () => {
    const first = parseMiniappManifest(manifest({ capabilities: ["relay", "files"] }));
    const second = parseMiniappManifest(
      manifest({
        capabilities: ["files", "relay"],
        files: [
          { path: "assets/app.js", sha256: "b".repeat(64), bytes: 20 },
          { path: "index.html", sha256: "a".repeat(64), bytes: 10 },
        ],
      }),
    );
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(canonicalManifestBytes(first.value)).toEqual(canonicalManifestBytes(second.value));
    expect(canonicalJson(first.value).capabilities).toEqual(["files", "relay"]);
  });

  // spec: S3.3
  it("sorts file paths by code unit, not by the superapp's locale", () => {
    // `en-US` collation orders these `ab.html`, `ä.html`, `z.html`; `sv-SE` moves `ä` after `z`.
    // Code unit order is `ab.html`, `index.html`, `z.html`, `ä.html` in every locale, which is the
    // only order a signature made on one machine can rely on another machine to reproduce.
    const parsed = parseMiniappManifest(
      manifest({
        files: [
          { path: "z.html", sha256: "c".repeat(64), bytes: 30 },
          { path: "ä.html", sha256: "d".repeat(64), bytes: 40 },
          { path: "ab.html", sha256: "e".repeat(64), bytes: 50 },
          { path: "index.html", sha256: "a".repeat(64), bytes: 10 },
        ],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const canonical = JSON.parse(decoder.decode(canonicalManifestBytes(parsed.value))) as {
      files: { path: string }[];
    };
    expect(canonical.files.map((file) => file.path)).toEqual([
      "ab.html",
      "index.html",
      "z.html",
      "ä.html",
    ]);

    // The bytes are the same however the manifest happens to list the files.
    const reordered = parseMiniappManifest(
      manifest({
        files: [
          { path: "ä.html", sha256: "d".repeat(64), bytes: 40 },
          { path: "index.html", sha256: "a".repeat(64), bytes: 10 },
          { path: "ab.html", sha256: "e".repeat(64), bytes: 50 },
          { path: "z.html", sha256: "c".repeat(64), bytes: 30 },
        ],
      }),
    );
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) return;
    expect(canonicalManifestBytes(reordered.value)).toEqual(canonicalManifestBytes(parsed.value));
  });

  it("keeps menu order as authored", () => {
    const first = parseMiniappManifest(
      manifest({
        contributions: {
          menus: [
            { menu: "file", command: "canvas.new-card" },
            { menu: "edit", command: "canvas.new-card" },
          ],
        },
      }),
    );
    const second = parseMiniappManifest(
      manifest({
        contributions: {
          menus: [
            { menu: "edit", command: "canvas.new-card" },
            { menu: "file", command: "canvas.new-card" },
          ],
        },
      }),
    );
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(canonicalManifestBytes(first.value)).not.toEqual(canonicalManifestBytes(second.value));
  });

  it("keeps provider order and scope order as authored", () => {
    const first = parseMiniappManifest(
      manifest({
        contributions: {
          providers: [
            { kind: "commands", entry: "commands", scopes: ["global"] },
            { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
          ],
        },
      }),
    );
    const second = parseMiniappManifest(
      manifest({
        contributions: {
          providers: [
            { kind: "commands", entry: "commands", scopes: ["global"] },
            { kind: "scopes", entry: "scopes", scopes: ["inbox", "today"] },
          ],
        },
      }),
    );
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(canonicalManifestBytes(first.value)).not.toEqual(canonicalManifestBytes(second.value));
    expect(canonicalJson(first.value).contributions).toEqual({
      providers: [
        { kind: "commands", entry: "commands", scopes: ["global"] },
        { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
      ],
    });
  });

  // spec: S3.3
  it("adds a description to the canonical bytes only when it is present", () => {
    const plain = parseMiniappManifest(manifest());
    const described = parseMiniappManifest(manifest({ description: "Notes for the launcher." }));
    expect(plain.ok && described.ok).toBe(true);
    if (!plain.ok || !described.ok) return;

    const absent = JSON.parse(decoder.decode(canonicalManifestBytes(plain.value))) as Record<
      string,
      unknown
    >;
    const present = JSON.parse(decoder.decode(canonicalManifestBytes(described.value))) as Record<
      string,
      unknown
    >;
    // Absent means the key is absent, so a manifest signed before the field
    // existed still produces the bytes its signature covers.
    expect(absent).not.toHaveProperty("description");
    expect(present.description).toBe("Notes for the launcher.");
  });

  // spec: S3.3
  it("covers every manifest field in the schema's order", () => {
    const parsed = parseMiniappManifest(manifest(everyOptionalField()));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const canonical = canonicalJson(parsed.value);
    // The schema's properties, minus `signature`. A field added above the schema
    // without a place here would fail this list; a field added to both without
    // reaching canonical bytes would fail it too.
    expect(Object.keys(canonical)).toEqual([
      "format",
      "id",
      "name",
      "description",
      "version",
      "ring",
      "entry",
      "contractVersion",
      "minSuperapp",
      "publisher",
      "capabilities",
      "optionalCapabilities",
      "documents",
      "blobs",
      "sync",
      "network",
      "platforms",
      "input",
      "defaultLocale",
      "locales",
      "widgets",
      "codeWidgets",
      "components",
      "contributions",
      "subpackages",
      "addons",
      "export",
      "license",
      "source",
      "deprecated",
      "replacement",
      "sunset",
      "files",
    ]);
    // A required field the fixture does not carry is still signed, so the list
    // above is the whole of a manifest rather than a subset of one.
    expect(canonical.files).toHaveLength(2);
    expect(hasNull(canonical)).toBe(false);
  });

  // spec: S3.3
  it("omits an absent optional field instead of emitting null", () => {
    const parsed = parseMiniappManifest(manifest());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const canonical = canonicalJson(parsed.value);
    for (const field of [
      "description",
      "ring",
      "minSuperapp",
      "minimumSuperappVersion",
      "publisher",
      "optionalCapabilities",
      "documents",
      "blobs",
      "sync",
      "network",
      "platforms",
      "input",
      "defaultLocale",
      "locales",
      "widgets",
      "codeWidgets",
      "components",
      "subpackages",
      "addons",
      "export",
      "license",
      "source",
      "deprecated",
      "replacement",
      "sunset",
    ]) {
      expect(canonical).not.toHaveProperty(field);
    }
    expect(hasNull(canonical)).toBe(false);
  });

  // spec: S3.3
  it("does not depend on the key order of a nested object", () => {
    const first = parseMiniappManifest(
      manifest({ documents: [{ id: "chart", format: "suite.chart", version: 3 }] }),
    );
    const second = parseMiniappManifest(
      manifest({ documents: [{ version: 3, format: "suite.chart", id: "chart" }] }),
    );
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(canonicalManifestBytes(first.value)).toEqual(canonicalManifestBytes(second.value));
  });
});

describe("manifest JSON text", () => {
  // spec: S3.3
  it("refuses duplicate keys before parsing", () => {
    const text = JSON.stringify(manifest());
    expect(parseMiniappManifestJson(text).ok).toBe(true);

    // `JSON.parse` keeps the last value without a word. The scan has to see the
    // second `id` first, because a verifier and a reader that disagree on which
    // one wins are verifying different documents.
    const topLevel = parseMiniappManifestJson(
      text.replace('"id":"canvas"', '"id":"canvas","id":"evil"'),
    );
    expect(topLevel.ok).toBe(false);
    if (topLevel.ok) return;
    expect(topLevel.issues).toEqual([{ path: "id", message: 'duplicate key "id"' }]);

    const nested = parseMiniappManifestJson(
      text.replace(
        '"files":[{"path":"index.html"',
        '"files":[{"path":"index.html","path":"evil.html"',
      ),
    );
    expect(nested.ok).toBe(false);
    if (nested.ok) return;
    expect(nested.issues[0]?.path).toBe("files.0.path");
  });

  // spec: S3.3
  it("refuses text that is not JSON", () => {
    const parsed = parseMiniappManifestJson("{");
    expect(parsed.ok).toBe(false);
  });

  // spec: S3.10
  it("two builds of the same tree produce the same canonical bytes, hash and signature", async () => {
    const tree: Record<string, Uint8Array> = {
      "index.html": encoder.encode("<!doctype html><title>Deterministic</title>"),
      "assets/app.js": encoder.encode("console.log('deterministic')"),
    };
    const keys = await generateMiniappKeyPair();

    // `readdir` order is not promised, so a second build may feed the files in
    // another order; the source manifest may list capabilities in another order.
    // Neither may reach the signature.
    const build = async (order: readonly string[], capabilities: readonly string[]) => {
      const files = Object.fromEntries(order.map((path) => [path, tree[path] as Uint8Array]));
      const core: MiniappManifestCore = {
        format: MINIAPP_FORMAT,
        id: "deterministic",
        name: "Deterministic",
        version: "1.0.0",
        entry: "index.html",
        contractVersion: MINIAPP_CONTRACT_VERSION,
        capabilities: capabilities as readonly MiniappCapability[],
        files: await digestMiniappFiles(files),
      };
      return { core, signature: signMiniappManifest(core, keys.secretKeyBase64) };
    };

    const first = await build(["index.html", "assets/app.js"], ["files", "relay"]);
    const second = await build(["assets/app.js", "index.html"], ["relay", "files"]);

    const firstBytes = canonicalManifestBytes(first.core);
    const secondBytes = canonicalManifestBytes(second.core);
    expect(secondBytes).toEqual(firstBytes);
    expect(await sha256Hex(secondBytes)).toBe(await sha256Hex(firstBytes));
    // Ed25519 is deterministic per RFC 8032: the same bytes and key are the same signature.
    expect(second.signature).toBe(first.signature);
  });
});

describe("rings and the superapp floor", () => {
  // spec: S3.11
  it("defaults an absent ring to stable and an absent floor to none", () => {
    const value = parseMiniappManifest(manifest());
    expect(value.ok).toBe(true);
    if (!value.ok) return;

    // The default is read, never written: a manifest that carries neither field
    // signs the same bytes it would have before the fields existed.
    expect(value.value.ring).toBeUndefined();
    expect(value.value.minSuperapp).toBeUndefined();
    expect(miniappRing(value.value)).toBe(DEFAULT_MINIAPP_RING);
    expect(miniappMinimumSuperapp(value.value)).toBeUndefined();
    expect(DEFAULT_MINIAPP_RING).toBe("stable");

    const canonical = canonicalJson(value.value);
    expect(canonical).not.toHaveProperty("ring");
    expect(canonical).not.toHaveProperty("minSuperapp");
  });

  // spec: S3.11
  it("refuses an unknown ring, including a superapp channel name", () => {
    for (const ring of ["nightly", "slop", "beta", "Stable", ""]) {
      const value = parseMiniappManifest(manifest({ ring }));
      expect(value.ok, ring).toBe(false);
      if (value.ok) continue;
      expect(value.issues.map((issue) => issue.path)).toContain("ring");
      expect(value.issues[0]?.message).toContain('"stable" or "preview"');
      expect(value.issues[0]?.message).toContain("superapp property");
      // The refusal echoes the value the author wrote, so it can be found.
      expect(value.issues[0]?.message).toContain(JSON.stringify(ring));
    }
  });

  // spec: S3.11
  it("accepts either spelling of the superapp floor and refuses both together", () => {
    const current = parseMiniappManifest(manifest({ minSuperapp: 3 }));
    expect(current.ok).toBe(true);
    if (current.ok) expect(miniappMinimumSuperapp(current.value)).toBe(3);

    const legacy = parseMiniappManifest(manifest({ minimumSuperappVersion: 3 }));
    expect(legacy.ok).toBe(true);
    if (legacy.ok) expect(miniappMinimumSuperapp(legacy.value)).toBe(3);

    for (const spelling of ["minSuperapp", "minimumSuperappVersion"] as const) {
      for (const floor of [0, -1, 1.5, "3"]) {
        const value = parseMiniappManifest(manifest({ [spelling]: floor }));
        expect(value.ok, `${spelling} ${String(floor)}`).toBe(false);
        if (value.ok) continue;
        expect(value.issues.map((issue) => issue.path)).toContain(spelling);
        expect(value.issues[0]?.message).toContain(JSON.stringify(floor));
        expect(value.issues[0]?.message).toContain("1 or more");
      }
    }

    const both = parseMiniappManifest(manifest({ minSuperapp: 3, minimumSuperappVersion: 3 }));
    expect(both.ok).toBe(false);
    if (both.ok) return;
    expect(both.issues.map((issue) => issue.path)).toContain("minSuperapp");
    expect(both.issues[0]?.message).toContain("carry one spelling, not both");
    expect(both.issues[0]?.message).toContain("(3)");
  });

  // spec: S3.11
  it("refuses a duplicate ring or floor key before parsing it", () => {
    const withRing = JSON.stringify(manifest({ ring: "stable" })).replace(
      '"ring":"stable"',
      '"ring":"stable","ring":"preview"',
    );
    expect(parseMiniappManifestJson(withRing)).toEqual({
      ok: false,
      issues: [{ path: "ring", message: 'duplicate key "ring"' }],
    });

    const withFloor = JSON.stringify(manifest({ minSuperapp: 1 })).replace(
      '"minSuperapp":1',
      '"minSuperapp":1,"minSuperapp":2',
    );
    expect(parseMiniappManifestJson(withFloor)).toEqual({
      ok: false,
      issues: [{ path: "minSuperapp", message: 'duplicate key "minSuperapp"' }],
    });
  });

  // spec: S3.12
  it("refuses a superapp below the floor and a ring the superapp does not offer", () => {
    const floored = parseMiniappManifest(manifest({ minSuperapp: 3 }));
    expect(floored.ok).toBe(true);
    if (!floored.ok) return;
    expect(miniappFitsSuperapp(floored.value, { contractVersion: 1, superappVersion: 2 })).toEqual({
      ok: false,
      reason: "superapp",
      message: "Canvas needs superapp 3; this superapp is 2.",
    });
    expect(miniappFitsSuperapp(floored.value, { contractVersion: 1, superappVersion: 3 })).toEqual({
      ok: true,
    });

    const preview = parseMiniappManifest(manifest({ ring: "preview" }));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(miniappFitsSuperapp(preview.value, { contractVersion: 1, superappVersion: 1 })).toEqual({
      ok: false,
      reason: "ring",
      message: "Canvas is a preview ring miniapp; this superapp offers stable.",
    });
    expect(
      miniappFitsSuperapp(preview.value, {
        contractVersion: 1,
        superappVersion: 1,
        rings: ["stable", "preview"],
      }),
    ).toEqual({ ok: true });

    const stable = parseMiniappManifest(manifest());
    expect(stable.ok).toBe(true);
    if (stable.ok) {
      expect(
        miniappFitsSuperapp(stable.value, {
          contractVersion: 1,
          superappVersion: 1,
          rings: ["preview"],
        }),
      ).toEqual({
        ok: false,
        reason: "ring",
        message: "Canvas is a stable ring miniapp; this superapp offers preview.",
      });

      // A superapp that offers nothing refuses everything, with a readable sentence.
      expect(
        miniappFitsSuperapp(stable.value, { contractVersion: 1, superappVersion: 1, rings: [] }),
      ).toEqual({
        ok: false,
        reason: "ring",
        message: "Canvas is a stable ring miniapp; this superapp offers no ring.",
      });
    }
  });

  // spec: S3.12
  it("checks the contract, then the floor, then the ring", () => {
    const all = parseMiniappManifest(
      manifest({ contractVersion: 9, minSuperapp: 9, ring: "preview" }),
    );
    expect(all.ok).toBe(true);
    if (!all.ok) return;

    expect(miniappFitsSuperapp(all.value, { contractVersion: 1, superappVersion: 1 })).toEqual({
      ok: false,
      reason: "contract",
      message: "Canvas needs miniapp contract 9; this superapp implements 1.",
    });
    expect(miniappFitsSuperapp(all.value, { contractVersion: 9, superappVersion: 1 })).toEqual({
      ok: false,
      reason: "superapp",
      message: "Canvas needs superapp 9; this superapp is 1.",
    });
    expect(
      miniappFitsSuperapp(all.value, { contractVersion: 9, superappVersion: 9, rings: ["stable"] }),
    ).toEqual({
      ok: false,
      reason: "ring",
      message: "Canvas is a preview ring miniapp; this superapp offers stable.",
    });
    expect(
      miniappFitsSuperapp(all.value, {
        contractVersion: 9,
        superappVersion: 9,
        rings: ["stable", "preview"],
      }),
    ).toEqual({ ok: true });
  });

  // spec: S3.3
  // spec: S3.11
  it("signs a manifest with a ring and a floor, and a changed ring breaks the signature", async () => {
    const keys = await generateMiniappKeyPair();
    const parsed = parseMiniappManifest(
      manifest({
        ring: "preview",
        minSuperapp: 2,
        publisher: { key: keys.publicKeyBase64, id: "suite" },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { signature: _unsigned, ...core } = parsed.value;
    const signature = signMiniappManifest(core, keys.secretKeyBase64);
    const text = JSON.stringify({ ...core, signature });

    const signed = parseMiniappManifestJson(text);
    expect(signed.ok).toBe(true);
    if (!signed.ok) return;
    expect(signed.value.ring).toBe("preview");
    expect(miniappMinimumSuperapp(signed.value)).toBe(2);
    expect(await verifyMiniappSignature(signed.value, keys.publicKeyBase64)).toBe(true);

    // The ring is inside the signed bytes: promoting it under the same version
    // is a different document and the old signature no longer verifies.
    const promoted = parseMiniappManifestJson(
      JSON.stringify({ ...core, ring: "stable", signature }),
    );
    expect(promoted.ok).toBe(true);
    if (!promoted.ok) return;
    expect(await verifyMiniappSignature(promoted.value, keys.publicKeyBase64)).toBe(false);

    const raised = parseMiniappManifestJson(JSON.stringify({ ...core, minSuperapp: 3, signature }));
    expect(raised.ok).toBe(true);
    if (!raised.ok) return;
    expect(await verifyMiniappSignature(raised.value, keys.publicKeyBase64)).toBe(false);

    // The older spelling signs and verifies the same way, under its own key.
    const legacyCore = { ...core, minimumSuperappVersion: 2 } as typeof core;
    delete (legacyCore as { minSuperapp?: number }).minSuperapp;
    const legacySignature = signMiniappManifest(legacyCore, keys.secretKeyBase64);
    const legacy = parseMiniappManifestJson(
      JSON.stringify({ ...legacyCore, signature: legacySignature }),
    );
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    expect(miniappMinimumSuperapp(legacy.value)).toBe(2);
    expect(await verifyMiniappSignature(legacy.value, keys.publicKeyBase64)).toBe(true);
  });

  // spec: S3.3
  // spec: S3.11
  it("keeps the canonical bytes of a manifest without a ring or floor unchanged", async () => {
    const parsed = parseMiniappManifest(manifest());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const bytes = canonicalManifestBytes(parsed.value);
    // The digest this fixture produced before `ring` and `minSuperapp` existed. An
    // optional field that is absent contributes no key, so the signature of a
    // miniapp signed earlier still verifies.
    expect(await sha256Hex(bytes)).toBe(
      "bbb8f0077af9fa3dddf42e136ee89700cf63d1c4f4a61e298eecc3611446f7c6",
    );

    // The fields are signed in the schema's order when present, and the rest of
    // the document does not move around them.
    const withFields = parseMiniappManifest(manifest({ ring: "preview", minSuperapp: 2 }));
    expect(withFields.ok).toBe(true);
    if (!withFields.ok) return;
    const canonical = canonicalJson(withFields.value);
    const keys = Object.keys(canonical);
    expect(keys[keys.indexOf("version") + 1]).toBe("ring");
    expect(keys[keys.indexOf("contractVersion") + 1]).toBe("minSuperapp");
    expect(canonical.ring).toBe("preview");
    expect(canonical.minSuperapp).toBe(2);
    expect(await sha256Hex(canonicalManifestBytes(withFields.value))).not.toBe(
      await sha256Hex(bytes),
    );

    // The older spelling is signed in its own slot, after `minSuperapp`.
    const legacy = parseMiniappManifest(manifest({ minimumSuperappVersion: 2 }));
    expect(legacy.ok).toBe(true);
    if (!legacy.ok) return;
    const legacyKeys = Object.keys(canonicalJson(legacy.value));
    expect(legacyKeys[legacyKeys.indexOf("contractVersion") + 1]).toBe("minimumSuperappVersion");
    expect(legacyKeys).not.toContain("minSuperapp");
  });
});

describe("superapp fit", () => {
  it("refuses a newer contract or superapp", () => {
    const value = parseMiniappManifest(manifest({ contractVersion: 2, minimumSuperappVersion: 5 }));
    expect(value.ok).toBe(true);
    if (!value.ok) return;

    expect(miniappFitsSuperapp(value.value, { contractVersion: 1, superappVersion: 1 })).toEqual({
      ok: false,
      reason: "contract",
      message: expect.stringContaining("contract 2"),
    });

    const newerSuperapp = parseMiniappManifest(
      manifest({ contractVersion: 1, minimumSuperappVersion: 5 }),
    );
    expect(newerSuperapp.ok).toBe(true);
    if (!newerSuperapp.ok) return;
    expect(
      miniappFitsSuperapp(newerSuperapp.value, { contractVersion: 1, superappVersion: 1 }),
    ).toEqual({
      ok: false,
      reason: "superapp",
      message: expect.stringContaining("superapp 5"),
    });
  });

  it("grants only the declared capabilities", () => {
    const value = parseMiniappManifest(manifest({ capabilities: ["files"] }));
    expect(value.ok).toBe(true);
    if (!value.ok) return;
    expect(miniappAllows(value.value, "files")).toBe(true);
    expect(miniappAllows(value.value, "relay")).toBe(false);
  });
});

describe("miniapp paths", () => {
  it("accepts relative paths and refuses the rest", () => {
    expect(isSafeMiniappPath("index.html")).toBe(true);
    expect(isSafeMiniappPath("assets/app.js")).toBe(true);
    expect(isSafeMiniappPath("/index.html")).toBe(false);
    expect(isSafeMiniappPath("../index.html")).toBe(false);
    expect(isSafeMiniappPath("a/../../b")).toBe(false);
    expect(isSafeMiniappPath("a\\b")).toBe(false);
    expect(isSafeMiniappPath("a\u0000b")).toBe(false);
  });
});

describe("manifest type", () => {
  it("has a signature field", () => {
    const value: MiniappManifest = {
      ...(manifest() as unknown as MiniappManifest),
      signature: "c2lnbmF0dXJl",
    };
    expect(value.signature).toBe("c2lnbmF0dXJl");
  });
});
