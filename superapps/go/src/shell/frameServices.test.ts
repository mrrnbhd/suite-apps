import { describe, expect, it } from "vitest";
import type { FileService, MiniappManifest, ModuleSuperapp } from "../contract/index.js";
import { createFrameServer, type FrameServer } from "./frameBridge.js";

/**
 * The frame methods a miniapp-runtime transport needs, driven directly.
 *
 * No `postMessage` here: the server takes a request and answers, which is what
 * makes these the boundary's own tests rather than a transport's. The wire
 * shape is covered by `frameFiles.test.ts` and the bootstrap's tests.
 */

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value);

function superapp(): ModuleSuperapp {
  return {
    moduleId: "alpha",
    documents: {
      list: async () => [],
      create: async () => {
        throw new Error("unused");
      },
      open: async () => null,
      save: async () => {
        throw new Error("unused");
      },
      remove: async () => undefined,
    },
    storage: {
      get: async () => null,
      set: async () => undefined,
      delete: async () => undefined,
      keys: async () => ["a", "b"],
    },
    navigation: { setTitle: () => undefined, close: () => undefined },
    recents: { remember: () => undefined, forget: () => undefined },
    files: {
      list: async () => [],
      stat: async () => null,
      mkdir: async () => undefined,
      read: async () => new Uint8Array(0),
      write: async () => ({ path: "", name: "", kind: "file", size: 0, mtimeMs: 0 }),
      rename: async () => undefined,
      remove: async () => undefined,
      backup: async () => "",
      lock: async (path) => ({ path, release: async () => undefined }),
      pickOpen: async () => null,
      exportFile: async () => ({ ok: true, uri: "file:///documents/x" }),
      share: async () => ({ ok: false, reason: "cancelled" }),
    },
    notifications: {
      permission: async () => "unsupported",
      request: async () => "unsupported",
      schedule: async () => ({ ok: false, permission: "unsupported", reason: "unsupported" }),
      cancel: async () => undefined,
      cancelAll: async () => undefined,
    },
    identity: {
      miniapp: async () => {
        throw new Error("unused");
      },
      sign: async () => {
        throw new Error("unused");
      },
    },
    theme: { scheme: "light", density: "comfortable", cssVariables: {} },
  };
}

function manifest(capabilities: MiniappManifest["capabilities"]): MiniappManifest {
  return {
    format: "suite.miniapp",
    id: "alpha",
    name: "Alpha",
    version: "1.0.0",
    entry: "index.html",
    contractVersion: 3,
    independent: true,
    isolation: "isolated",
    capabilities,
    files: [],
    signature: "",
  };
}

interface Observed {
  readonly writes: Array<{ readonly path: string; readonly text: string }>;
  readonly exported: Array<{ readonly name: string; readonly text: string }>;
  readonly titles: string[];
  readonly opened: string[];
}

function serverFor(
  options: {
    readonly capabilities?: MiniappManifest["capabilities"];
    readonly optionalCapabilities?: MiniappManifest["capabilities"];
    readonly exportFile?: FileService["exportFile"];
  } = {},
): { readonly server: FrameServer; readonly observed: Observed } {
  const observed: Observed = { writes: [], exported: [], titles: [], opened: [] };
  const files: FileService = {
    ...superapp().files,
    write: async (path, value) => {
      observed.writes.push({ path, text: new TextDecoder().decode(value) });
      return {
        path,
        name: path.split("/").at(-1) ?? path,
        kind: "file",
        size: value.byteLength,
        mtimeMs: 1,
      };
    },
    pickOpen: async () => ({
      name: "picked.txt",
      mimeType: "text/plain",
      bytes: bytes("picked contents"),
    }),
    pickFolder: async () => ({
      name: "folder",
      files: [
        { path: "one.txt", bytes: bytes("one") },
        { path: "nested/two.txt", bytes: bytes("two") },
      ],
    }),
    exportFile:
      options.exportFile ??
      (async (input) => {
        observed.exported.push({
          name: input.name,
          text: new TextDecoder().decode(input.bytes),
        });
        return { ok: true, uri: `file:///documents/${input.name}` };
      }),
  };
  const server = createFrameServer({
    superapp: superapp(),
    manifest: () => ({
      ...manifest(options.capabilities ?? ["documents", "files", "network", "recents", "storage"]),
      ...(options.optionalCapabilities === undefined
        ? {}
        : { optionalCapabilities: options.optionalCapabilities }),
    }),
    files,
    theme: () => ({ scheme: "light", density: "comfortable", variables: {} }),
    target: () => null,
    launch: () => ({ kind: "launcher" }),
    recents: async () => [
      { miniappId: "alpha", documentId: "a", name: "A", openedAt: 2 },
      { miniappId: "alpha", documentId: "b", name: "B", openedAt: 1 },
    ],
    setTitle: (title) => {
      observed.titles.push(title);
    },
    openExternal: async (url) => {
      observed.opened.push(url);
    },
  });
  return { server, observed };
}

describe("the frame bridge's newer services", () => {
  it("answers the launch context the shell opened the frame with", async () => {
    const { server } = serverFor();
    await expect(server.answer({ method: "launch" })).resolves.toEqual({
      ok: true,
      value: { kind: "launcher" },
    });
  });

  it("lists the miniapp's own storage keys", async () => {
    const { server } = serverFor();
    await expect(server.answer({ method: "storage.keys" })).resolves.toEqual({
      ok: true,
      value: ["a", "b"],
    });
  });

  it("answers a capability the manifest declares as optional", async () => {
    // The miniapp superapp treats both capability lists as a declaration. The frame
    // bridge is the enforcement point, so it must agree; otherwise the miniapp
    // sees `supports("storage") === true` and every request is refused.
    const { server } = serverFor({
      capabilities: ["documents"],
      optionalCapabilities: ["storage"],
    });
    await expect(server.answer({ method: "storage.keys" })).resolves.toEqual({
      ok: true,
      value: ["a", "b"],
    });
  });

  it("lists and forgets recents only through the shell's callback", async () => {
    const { server } = serverFor();
    const listed = await server.answer({ method: "recents.list" });
    expect(listed.ok).toBe(true);
    if (listed.ok) expect(listed.value).toHaveLength(2);
    await expect(server.answer({ method: "recents.forget", documentId: "a" })).resolves.toEqual({
      ok: true,
      value: null,
    });
  });

  it("writes a picked file into the miniapp's own root from its token", async () => {
    const { server, observed } = serverFor();
    const picked = await server.answer({ method: "files.pickOpen", filters: [] });
    expect(picked.ok).toBe(true);
    if (!picked.ok) return;
    const token = (picked.value as { token?: unknown }).token;
    expect(typeof token).toBe("string");

    const imported = await server.answer({
      method: "files.importFile",
      token: token as string,
      name: "copy.txt",
    });
    expect(imported.ok).toBe(true);
    expect(observed.writes).toEqual([{ path: "copy.txt", text: "picked contents" }]);
  });

  it("refuses a token this frame did not issue", async () => {
    const { server } = serverFor();
    const imported = await server.answer({ method: "files.importFile", token: "made-up" });
    expect(imported).toEqual({ ok: false, message: "that picked file is no longer open" });
  });

  it("copies a chosen folder under the destination and returns relative entries", async () => {
    const { server, observed } = serverFor();
    const imported = await server.answer({ method: "files.importFolder", destination: "docs" });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value).toMatchObject({
      path: "docs",
      entries: [{ path: "docs/one.txt" }, { path: "docs/nested/two.txt" }],
    });
    expect(observed.writes.map((write) => write.path)).toEqual([
      "docs/one.txt",
      "docs/nested/two.txt",
    ]);
  });

  it("refuses a folder import when the superapp has no folder picker", async () => {
    const without = createFrameServer({
      superapp: superapp(),
      manifest: () => manifest(["files"]),
      // `superapp()`'s file service deliberately has no `pickFolder`.
      files: superapp().files,
      theme: () => ({ scheme: "light", density: "comfortable", variables: {} }),
      target: () => null,
    });
    const imported = await without.answer({ method: "files.importFolder" });
    expect(imported).toEqual({ ok: false, message: "this superapp cannot import a folder" });
  });

  it("saves through the app's documents directory with a save token", async () => {
    const { server, observed } = serverFor();
    const target = await server.answer({ method: "files.pickSave", suggestedName: "plan.txt" });
    expect(target.ok).toBe(true);
    if (!target.ok) return;
    const token = (target.value as { token?: unknown }).token as string;

    const saved = await server.answer({ method: "files.writeSave", token }, "cGxhbg==");
    expect(saved).toEqual({ ok: true, value: { ok: true, uri: "file:///documents/plan.txt" } });
    expect(observed.exported).toEqual([{ name: "plan.txt", text: "plan" }]);
  });

  it("refuses a save write without bytes or with an unknown token", async () => {
    const { server } = serverFor();
    await expect(server.answer({ method: "files.writeSave", token: "unknown" })).resolves.toEqual({
      ok: false,
      message: "that save destination is no longer open",
    });
  });

  it("renames the tab and opens a link only when the superapp has both", async () => {
    const { server, observed } = serverFor();
    await expect(server.answer({ method: "miniapp.setTitle", title: "Plan" })).resolves.toEqual({
      ok: true,
      value: null,
    });
    await expect(
      server.answer({ method: "miniapp.openExternal", url: "https://example.com" }),
    ).resolves.toEqual({ ok: true, value: null });
    expect(observed.titles).toEqual(["Plan"]);
    expect(observed.opened).toEqual(["https://example.com"]);
  });

  it("refuses an external link without the network capability", async () => {
    const { server } = serverFor({ capabilities: ["documents"] });
    const opened = await server.answer({
      method: "miniapp.openExternal",
      url: "https://example.com",
    });
    expect(opened.ok).toBe(false);
    if (!opened.ok) expect(opened.message).toContain('"network"');
  });

  it("refuses a save destination the superapp cannot open", async () => {
    const { server } = serverFor({
      exportFile: async () => {
        throw new Error("this superapp cannot write there");
      },
    });
    const target = await server.answer({ method: "files.pickSave", suggestedName: "x.txt" });
    if (!target.ok) throw new Error("no token");
    const token = (target.value as { token: string }).token;
    const saved = await server.answer({ method: "files.writeSave", token }, "eA==");
    expect(saved).toEqual({ ok: false, message: "this superapp cannot write there" });
  });
});
