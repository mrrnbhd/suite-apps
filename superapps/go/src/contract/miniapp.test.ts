import {
  generateMiniappKeyPair,
  signMiniappManifest,
  verifyMiniappSignature as verifySharedMiniappSignature,
} from "@suite/miniapp";
import type { SuiteWidget } from "@suite/miniapp/contracts/widgets";
import { beforeEach, describe, expect, it } from "vitest";
import {
  bytesToBase64,
  canonicalManifestBytes,
  checkNetworkPolicy,
  compareMiniappVersions,
  connectSrcPolicy,
  isSafeMiniappPath,
  type MiniappManifest,
  miniappAllows,
  miniappDocumentSealsNetwork,
  miniappFitsSuperapp,
  networkAllowlist,
  parseMiniappManifest,
  sha256Hex,
  verifyMiniappFiles,
  verifyMiniappSignature,
} from "./miniapp.js";

/** A keypair per test run; nothing here ships with a key baked in. */
let privateKey: CryptoKey;
let publicKeyBase64: string;

const encoder = new TextEncoder();

async function sign(manifest: Omit<MiniappManifest, "signature">): Promise<string> {
  const signature = await crypto.subtle.sign(
    { name: "Ed25519" },
    privateKey,
    canonicalManifestBytes(manifest) as BufferSource,
  );
  return bytesToBase64(new Uint8Array(signature));
}

async function makeManifest(overrides: Partial<MiniappManifest> = {}): Promise<MiniappManifest> {
  const body = encoder.encode("<!doctype html><title>miniapp</title>\n");
  const core = {
    format: "suite.miniapp" as const,
    id: "probe",
    name: "Probe",
    version: "1.0.0",
    entry: "index.html",
    contractVersion: 1,
    independent: false,
    isolation: "isolated" as const,
    capabilities: [] as const,
    files: [{ path: "index.html", sha256: await sha256Hex(body), bytes: body.byteLength }],
    ...overrides,
  };
  const signature = await sign(core);
  return { ...core, signature, ...(overrides.signature ? { signature: overrides.signature } : {}) };
}

beforeEach(async () => {
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  privateKey = pair.privateKey;
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  publicKeyBase64 = bytesToBase64(new Uint8Array(raw));
});

/** One declared capture widget, complete enough to pass the contract. */
function widget(): SuiteWidget {
  return {
    id: "quick-task",
    title: "New task",
    size: "2x1",
    capabilities: ["capture"],
    action: {
      kind: "capture",
      submitLabel: "Add task",
      fields: [{ id: "title", label: "Task", type: "text", required: true }],
    },
  };
}

describe("isSafeMiniappPath", () => {
  it.each(["index.js", "assets/app.js", "assets/fonts/a.woff2"])("accepts %s", (path) => {
    expect(isSafeMiniappPath(path)).toBe(true);
  });

  it.each([
    "",
    "/etc/passwd",
    "../outside.js",
    "assets/../../outside.js",
    "./index.js",
    "assets//app.js",
    "a\\b.js",
    "with\u0000nul.js",
  ])("refuses %j", (path) => {
    expect(isSafeMiniappPath(path)).toBe(false);
  });
});

describe("parseMiniappManifest", () => {
  it("accepts a well-formed manifest", async () => {
    const parsed = parseMiniappManifest(await makeManifest());
    expect(parsed.ok).toBe(true);
  });

  it("defaults independent when the shared build omits it", async () => {
    const { independent: _drop, ...rest } = await makeManifest();
    const manifest = {
      ...rest,
      signature: await sign(rest as unknown as Omit<MiniappManifest, "signature">),
    };
    const parsed = parseMiniappManifest(manifest);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.independent).toBe(false);
  });

  it("refuses an entry the manifest does not list", async () => {
    const parsed = parseMiniappManifest(await makeManifest({ entry: "missing.js" }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path === "entry")).toBe(true);
  });

  it("refuses an unsafe file path", async () => {
    const parsed = parseMiniappManifest(
      await makeManifest({ files: [{ path: "../escape.js", sha256: "a".repeat(64), bytes: 1 }] }),
    );
    expect(parsed.ok).toBe(false);
  });

  it("refuses a duplicate file path", async () => {
    const file = { path: "index.html", sha256: "a".repeat(64), bytes: 1 };
    const parsed = parseMiniappManifest(await makeManifest({ files: [file, file] }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.message.includes("duplicate"))).toBe(true);
  });

  it("refuses a manifest with no signature", async () => {
    const { signature: _drop, ...unsigned } = await makeManifest();
    expect(unsigned).toBeDefined();
    expect(parseMiniappManifest(unsigned).ok).toBe(false);
  });

  it("accepts a widget descriptor and keeps a manifest without one unchanged", async () => {
    const without = parseMiniappManifest(await makeManifest());
    expect(without.ok).toBe(true);
    if (!without.ok) return;
    expect(without.value.widgets).toBeUndefined();

    const withWidget = parseMiniappManifest(await makeManifest({ widgets: [widget()] }));
    expect(withWidget.ok).toBe(true);
    if (!withWidget.ok) return;
    expect(withWidget.value.widgets?.[0]?.id).toBe("quick-task");
  });

  it("refuses a widget with an unknown size class", async () => {
    const parsed = parseMiniappManifest(
      await makeManifest({
        // @ts-expect-error the parser must refuse this even though the type says no.
        widgets: [{ ...widget(), size: "3x1" }],
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path.startsWith("widgets."))).toBe(true);
  });

  it("covers a declared widget with the signature", async () => {
    const declared = widget();
    const manifest = await makeManifest({ widgets: [declared] });
    const escalated: MiniappManifest = {
      ...manifest,
      widgets: [{ ...declared, title: "Something else" }],
    };
    expect(await verifyMiniappSignature(escalated, publicKeyBase64)).toBe(false);
  });
});

describe("platforms", () => {
  it("parses a superapp kind this build has never heard of", async () => {
    const parsed = parseMiniappManifest(await makeManifest({ platforms: ["mobile", "tv"] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.platforms).toEqual(["mobile", "tv"]);
  });

  it("refuses a malformed kind but not an unknown one", async () => {
    const malformed = parseMiniappManifest(await makeManifest({ platforms: ["Mobile"] }));
    expect(malformed.ok).toBe(false);
    const unknown = parseMiniappManifest(await makeManifest({ platforms: ["watch"] }));
    expect(unknown.ok).toBe(true);
  });
});

describe("isolation", () => {
  it("defaults to isolated when the manifest does not say", async () => {
    const { isolation: _drop, ...without } = await makeManifest();
    const parsed = parseMiniappManifest(without);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.isolation).toBe("isolated");
  });

  it("refuses the withdrawn shared mode and says what to do", async () => {
    const parsed = parseMiniappManifest(await makeManifest({ isolation: "shared" }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const issue = parsed.issues.find((candidate) => candidate.path === "isolation");
    expect(issue?.message).toContain("withdrawn");
    expect(issue?.message).toContain("own document");
  });

  it("refuses an isolated miniapp whose entry is not an HTML document", async () => {
    const js = encoder.encode("export const x = 1;\n");
    const parsed = parseMiniappManifest(
      await makeManifest({
        entry: "index.js",
        files: [{ path: "index.js", sha256: await sha256Hex(js), bytes: js.byteLength }],
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path === "entry")).toBe(true);
  });

  it("accepts an isolated miniapp whose entry is a page", async () => {
    const html = encoder.encode("<!doctype html><title>miniapp</title>");
    const parsed = parseMiniappManifest(
      await makeManifest({
        isolation: "isolated",
        entry: "index.html",
        files: [{ path: "index.html", sha256: await sha256Hex(html), bytes: html.byteLength }],
      }),
    );
    expect(parsed.ok).toBe(true);
  });

  it("refuses a mode it does not know", async () => {
    const parsed = parseMiniappManifest({
      ...(await makeManifest()),
      isolation: "sandboxed",
    } as unknown as ReturnType<typeof makeManifest>);
    expect(parsed.ok).toBe(false);
  });

  // `isolation` and `independent` are Go's contract fields, not part of the
  // shared manifest schema the build signs. One artifact means Go verifies the
  // shared canonical bytes, so those two are validated by the parser rather than
  // carried by the signature. A future migration that signs them must change the
  // shared schema first, or the artifact stops installing on the other superapp.

  it("is covered by the signature when the field is part of the shared schema", async () => {
    const manifest = await makeManifest();
    const swapped: MiniappManifest = { ...manifest, entry: "other.html" };
    expect(await verifyMiniappSignature(swapped, publicKeyBase64)).toBe(false);
  });
});

describe("capabilities", () => {
  it("grants nothing when the manifest does not say", async () => {
    const { capabilities: _drop, ...without } = await makeManifest();
    const parsed = parseMiniappManifest(without);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.capabilities).toEqual([]);
    expect(miniappAllows(parsed.value, "documents")).toBe(false);
  });

  it("accepts known capabilities and grants exactly those", async () => {
    const parsed = parseMiniappManifest(
      await makeManifest({ capabilities: ["documents", "storage"] as const }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(miniappAllows(parsed.value, "documents")).toBe(true);
    expect(miniappAllows(parsed.value, "storage")).toBe(true);
    expect(miniappAllows(parsed.value, "files")).toBe(false);
  });

  it("refuses a capability the superapp does not know", async () => {
    const parsed = parseMiniappManifest(await makeManifest({ capabilities: ["root"] as never }));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.some((issue) => issue.path.startsWith("capabilities"))).toBe(true);
  });

  it("refuses a duplicate capability", async () => {
    const parsed = parseMiniappManifest(
      await makeManifest({ capabilities: ["documents", "documents"] as const }),
    );
    expect(parsed.ok).toBe(false);
  });

  it("is covered by the signature, so a capability cannot be added after signing", async () => {
    const manifest = await makeManifest({ capabilities: ["documents"] as const });
    const escalated: MiniappManifest = {
      ...manifest,
      capabilities: ["documents", "files"] as const,
    };
    expect(await verifyMiniappSignature(escalated, publicKeyBase64)).toBe(false);
  });
});

describe("canonicalManifestBytes", () => {
  it("does not depend on the order the fields were written in", async () => {
    const manifest = await makeManifest();
    const reordered = {
      isolation: manifest.isolation,
      capabilities: manifest.capabilities,
      independent: manifest.independent,
      files: manifest.files,
      contractVersion: manifest.contractVersion,
      entry: manifest.entry,
      version: manifest.version,
      name: manifest.name,
      id: manifest.id,
      format: manifest.format,
    } as unknown as MiniappManifest;

    expect([...canonicalManifestBytes(reordered)]).toEqual([...canonicalManifestBytes(manifest)]);
  });
});

describe("verifyMiniappSignature", () => {
  it("accepts a miniapp signed by the pinned key", async () => {
    const manifest = await makeManifest();
    expect(await verifyMiniappSignature(manifest, publicKeyBase64)).toBe(true);
  });

  it("refuses a manifest that was edited after signing", async () => {
    const manifest = await makeManifest();
    const tampered: MiniappManifest = { ...manifest, name: "Something Else" };
    expect(await verifyMiniappSignature(tampered, publicKeyBase64)).toBe(false);
  });

  it("refuses a miniapp signed by a different key", async () => {
    const manifest = await makeManifest();
    const other = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    const raw = await crypto.subtle.exportKey("raw", other.publicKey);
    expect(await verifyMiniappSignature(manifest, bytesToBase64(new Uint8Array(raw)))).toBe(false);
  });

  it("answers false rather than throwing on a junk key", async () => {
    const manifest = await makeManifest();
    expect(await verifyMiniappSignature(manifest, "not base64")).toBe(false);
  });

  it("verifies the one artifact the shared build signs", async () => {
    // The build scripts sign with `@suite/miniapp`; Go must verify the same bytes,
    // including the fields only the desktop superapp used to parse. This is what
    // makes one `.suiteminiapp` installable on both.
    const pair = await generateMiniappKeyPair();
    const core = {
      format: "suite.miniapp",
      id: "planner",
      name: "Suite Planner",
      description: "A local-first day plan in one file.",
      version: "0.5.4",
      entry: "index.html",
      contractVersion: 1,
      capabilities: ["documents", "files", "notifications", "recents"],
      optionalCapabilities: ["commands", "relay"],
      platforms: ["desktop", "mobile"],
      documents: [
        {
          id: "workspace",
          format: "suite.planner",
          version: 2,
          name: { singular: "Planner", plural: "Planners" },
          mode: "multi",
          projection: "reminders",
        },
      ],
      contributions: { commands: [], providers: [] },
      files: [{ path: "index.html", sha256: "a".repeat(64), bytes: 1 }],
    } as const satisfies Parameters<typeof signMiniappManifest>[0];
    const manifest = {
      ...core,
      signature: signMiniappManifest(core, pair.secretKeyBase64),
    };

    // The build's manifest has no `independent` field; the parser must default
    // it rather than refuse the artifact before verification is ever reached.
    const parsed = parseMiniappManifest(manifest);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.issues.map((issue) => issue.message).join("; "));

    expect(await verifySharedMiniappSignature(manifest, pair.publicKeyBase64)).toBe(true);
    expect(await verifyMiniappSignature(parsed.value, pair.publicKeyBase64)).toBe(true);
  });
});

describe("verifyMiniappFiles", () => {
  const body = encoder.encode("<!doctype html><title>miniapp</title>\n");

  it("passes when the bytes match", async () => {
    const manifest = await makeManifest();
    expect(await verifyMiniappFiles(manifest, async () => body)).toEqual([]);
  });

  it("reports a missing file", async () => {
    const manifest = await makeManifest();
    expect(await verifyMiniappFiles(manifest, async () => null)).toEqual([
      { path: "index.html", reason: "missing" },
    ]);
  });

  it("reports a size mismatch before hashing", async () => {
    const manifest = await makeManifest();
    // Deliberately a different length, so this exercises the size check rather than the hash.
    const wrong = encoder.encode("<!doctype html>");
    expect(await verifyMiniappFiles(manifest, async () => wrong)).toEqual([
      { path: "index.html", reason: "size" },
    ]);
  });

  it("reports a hash mismatch when the size matches", async () => {
    const manifest = await makeManifest();
    // Same length, different bytes.
    const swapped = new Uint8Array(body);
    swapped[0] = 0x61;
    expect(await verifyMiniappFiles(manifest, async () => swapped)).toEqual([
      { path: "index.html", reason: "hash" },
    ]);
  });
});

describe("miniappFitsSuperapp", () => {
  it("accepts a miniapp built for this contract", async () => {
    expect(
      miniappFitsSuperapp(await makeManifest(), { contractVersion: 1, superappVersion: 1 }),
    ).toEqual({
      ok: true,
    });
  });

  it("names an update when the miniapp wants a newer contract", async () => {
    const fit = miniappFitsSuperapp(await makeManifest({ contractVersion: 9 }), {
      contractVersion: 1,
      superappVersion: 1,
    });
    expect(fit.ok).toBe(false);
    if (fit.ok) return;
    expect(fit.reason).toBe("contract");
    expect(fit.message).toContain("Update the app");
  });

  it("names a version when the miniapp needs a newer superapp", async () => {
    const fit = miniappFitsSuperapp(await makeManifest({ minimumSuperappVersion: 3 }), {
      contractVersion: 1,
      superappVersion: 2,
    });
    expect(fit.ok).toBe(false);
    if (fit.ok) return;
    expect(fit.reason).toBe("superapp");
    expect(fit.message).toContain("3 or later");
  });

  // spec: S3.11
  it("reads minSuperapp and minimumSuperappVersion as the same effective floor", async () => {
    const modern = await makeManifest({ minSuperapp: 3 });
    const legacy = await makeManifest({ minimumSuperappVersion: 3 });
    const superapp = { contractVersion: 1, superappVersion: 2 };

    expect(miniappFitsSuperapp(modern, superapp)).toEqual(miniappFitsSuperapp(legacy, superapp));
    expect(miniappFitsSuperapp(modern, { ...superapp, superappVersion: 3 })).toEqual({ ok: true });
  });

  // spec: S3.11
  it("refuses a manifest that carries both spellings of the floor", async () => {
    const parsed = parseMiniappManifest(
      await makeManifest({ minSuperapp: 3, minimumSuperappVersion: 3 }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.map((issue) => issue.path)).toContain("minSuperapp");
    expect(parsed.issues[0]?.message).toContain("carry one spelling, not both");
  });

  // spec: S3.11
  it("refuses an unknown ring, including a superapp channel name", async () => {
    for (const ring of ["nightly", "slop", "beta", "Stable"]) {
      const parsed = parseMiniappManifest(
        await makeManifest({ ring } as unknown as Partial<MiniappManifest>),
      );
      expect(parsed.ok, ring).toBe(false);
      if (parsed.ok) continue;
      expect(parsed.issues.map((issue) => issue.path)).toContain("ring");
      expect(parsed.issues[0]?.message).toContain(JSON.stringify(ring));
    }
  });

  // spec: S3.12
  it("refuses a ring the superapp does not offer and names the ring and the superapp setting", async () => {
    const preview = await makeManifest({ ring: "preview" });
    const fit = miniappFitsSuperapp(preview, { contractVersion: 1, superappVersion: 1 });
    expect(fit).toEqual({
      ok: false,
      reason: "ring",
      message: "Probe is a preview ring miniapp; Suite Go offers stable.",
    });

    expect(
      miniappFitsSuperapp(preview, {
        contractVersion: 1,
        superappVersion: 1,
        rings: ["stable", "preview"],
      }),
    ).toEqual({ ok: true });
  });
});

describe("the network a miniapp did not ask for", () => {
  const sealed = `<!doctype html><head>
    <meta http-equiv="Content-Security-Policy"
          content="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'">
  </head></html>`;

  it("reads a policy that closes every fetch path", () => {
    expect(miniappDocumentSealsNetwork(sealed)).toBe(true);
  });

  it("accepts connect-src 'self', which a miniapp needs to load its own wasm", () => {
    // Measured on a device: with `connect-src 'none'` a Loro miniapp renders a blank frame, because
    // wasm-bindgen fetches its `.wasm` same-origin. 'self' still cannot reach a remote origin.
    expect(
      miniappDocumentSealsNetwork(
        `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self'">`,
      ),
    ).toBe(true);
  });

  it("refuses a connect-src that names a remote origin", () => {
    expect(
      miniappDocumentSealsNetwork(
        `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' https://api.example">`,
      ),
    ).toBe(false);
  });

  it("refuses a policy with no connect-src, which leaves fetch open", () => {
    expect(
      miniappDocumentSealsNetwork(
        `<meta http-equiv="Content-Security-Policy" content="default-src 'self'">`,
      ),
    ).toBe(false);
  });

  it("refuses a policy with no default-src, because img-src would inherit nothing", () => {
    // The subtler half: `connect-src 'none'` closes fetch, but `<img src="https://elsewhere/">`
    // is governed by img-src, which falls back to default-src, which is absent here.
    expect(
      miniappDocumentSealsNetwork(
        `<meta http-equiv="Content-Security-Policy" content="connect-src 'none'">`,
      ),
    ).toBe(false);
  });

  it("refuses a permissive default-src rather than interpreting it", () => {
    for (const permissive of ["*", "'self' https://api.example", "https:", "'unsafe-inline'"]) {
      expect(
        miniappDocumentSealsNetwork(
          `<meta http-equiv="Content-Security-Policy" content="default-src ${permissive}; connect-src 'none'">`,
        ),
      ).toBe(false);
    }
  });

  it("finds the policy among other meta tags", () => {
    // A miniapp's head is not one tag; the policy is found wherever it sits.
    const html = [
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width">',
      `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'">`,
    ].join("");
    expect(miniappDocumentSealsNetwork(html)).toBe(true);
  });

  it("refuses a policy written with entities, rather than decoding it", () => {
    // `&#39;self&#39;` is what a template system emits when it escapes quotes. It is refused
    // rather than unescaped: the rule is a line a person can audit, and a checker that
    // decodes here is a checker with a second parser to get wrong.
    const escaped = `<meta http-equiv="Content-Security-Policy" content="default-src &#39;self&#39;; connect-src &#39;none&#39;">`;
    expect(miniappDocumentSealsNetwork(escaped)).toBe(false);
  });

  // spec: S4.4
  it("refuses a declared capability with no allowlist (S4.4)", async () => {
    const manifest = await makeManifest({ capabilities: ["documents", "network"] });
    const result = checkNetworkPolicy(manifest, {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("network.allow");
  });

  it("accepts a declared capability with an exact-origin allowlist", async () => {
    const manifest = await makeManifest({
      capabilities: ["documents", "network"],
      network: { allow: ["https://example.com", "wss://relay.example.com"] },
    });
    expect(checkNetworkPolicy(manifest, {})).toEqual({ ok: true });
    expect(networkAllowlist(manifest)).toEqual(["https://example.com", "wss://relay.example.com"]);
    expect(connectSrcPolicy(networkAllowlist(manifest))).toBe(
      "connect-src https://example.com wss://relay.example.com",
    );
  });

  it("refuses an undeclared miniapp whose entry does not seal the network", async () => {
    const manifest = await makeManifest({ capabilities: ["documents"] });
    const result = checkNetworkPolicy(manifest, {
      "index.html": encoder.encode("<!doctype html><title>miniapp</title>"),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('does not declare the "network" capability');
      expect(result.message).toContain("connect-src 'none'");
    }
  });

  it("accepts an undeclared miniapp that seals it", async () => {
    const manifest = await makeManifest({ capabilities: ["documents"] });
    expect(checkNetworkPolicy(manifest, { "index.html": encoder.encode(sealed) })).toEqual({
      ok: true,
    });
  });

  it("refuses an undeclared miniapp whose entry is missing, rather than passing it", async () => {
    const manifest = await makeManifest({ capabilities: ["documents"] });
    expect(checkNetworkPolicy(manifest, {}).ok).toBe(false);
  });
});

describe("compareMiniappVersions", () => {
  it("orders by semver rather than by string", () => {
    expect(compareMiniappVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
    expect(compareMiniappVersions("2.0.0", "10.0.0")).toBeLessThan(0);
    expect(compareMiniappVersions("1.0.0", "1.0.0")).toBe(0);
  });

  it("puts a prerelease below its release", () => {
    expect(compareMiniappVersions("2.0.0-rc.1", "2.0.0")).toBeLessThan(0);
    expect(compareMiniappVersions("2.0.0-beta.2", "2.0.0-beta.10")).toBeLessThan(0);
  });

  it("refuses a value that is not a miniapp version", () => {
    expect(() => compareMiniappVersions("one", "1.0.0")).toThrow(TypeError);
  });
});
