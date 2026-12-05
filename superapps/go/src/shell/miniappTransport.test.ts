import { createSuperappServices, type SuperappServices } from "@suite/miniapp-runtime";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FrameEnvelope, FrameRequest, ModuleSuperapp } from "../contract/index.js";
import { createFrameServer } from "./frameBridge.js";
import type { MiniappBootstrapContext } from "./miniappContext.js";
import { createGoMiniappTransport } from "./miniappTransport.js";

/**
 * Go's transport, end to end over a frame-shaped `postMessage`.
 *
 * The transport is the part that turns miniapp-runtime requests into frame
 * requests; this proves the mapping and the bootstrap context, not the frame
 * bridge's own branches (those have their own test).
 */

type Listener = (event: { data: unknown }) => void;
let listeners: Set<Listener>;

beforeEach(() => {
  listeners = new Set();
  (globalThis as unknown as { addEventListener: unknown }).addEventListener = (
    _type: string,
    listener: Listener,
  ) => listeners.add(listener);
  (globalThis as unknown as { removeEventListener: unknown }).removeEventListener = (
    _type: string,
    listener: Listener,
  ) => listeners.delete(listener);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "addEventListener");
  Reflect.deleteProperty(globalThis, "removeEventListener");
});

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value);

function context(overrides: Partial<MiniappBootstrapContext> = {}): MiniappBootstrapContext {
  return {
    miniappId: "alpha",
    miniappName: "Alpha",
    containerId: "suite-go",
    platform: "android",
    capabilities: ["documents", "files", "storage", "recents", "network"],
    declaredCapabilities: ["documents", "files", "storage", "recents"],
    theme: { scheme: "light", density: "comfortable", cssVariables: {} },
    ...overrides,
  };
}

function superapp(): ModuleSuperapp {
  return {
    moduleId: "alpha",
    documents: {
      list: async () => [],
      create: async (input) => ({
        id: "doc",
        moduleId: "alpha",
        name: input.name,
        title: input.name,
        savedAt: 5,
        bytes: new Uint8Array(),
      }),
      open: async () => null,
      save: async (id) => ({ id, moduleId: "alpha", name: "x", title: "x", savedAt: 9 }),
      remove: async () => undefined,
    },
    storage: {
      get: async () => null,
      set: async () => undefined,
      delete: async () => undefined,
      keys: async () => ["a"],
    },
    navigation: { setTitle: () => undefined, close: () => undefined },
    recents: { remember: () => undefined, forget: () => undefined },
    files: {
      list: async () => [],
      stat: async () => null,
      mkdir: async () => undefined,
      read: async () => new Uint8Array(0),
      write: async (path, value) => ({
        path,
        name: path,
        kind: "file",
        size: value.byteLength,
        mtimeMs: 1,
      }),
      rename: async () => undefined,
      remove: async () => undefined,
      backup: async () => "",
      lock: async (path) => ({ path, release: async () => undefined }),
      pickOpen: async () => ({
        name: "picked.txt",
        mimeType: "text/plain",
        bytes: bytes("picked"),
      }),
      exportFile: async (input) => ({ ok: true, uri: `file:///documents/${input.name}` }),
      share: async () => ({ ok: false, reason: "cancelled" }),
    },
    notifications: {
      permission: async () => "granted",
      request: async () => "granted",
      schedule: async () => ({ ok: true, permission: "granted" }),
      cancel: async () => undefined,
      cancelAll: async () => undefined,
    },
    identity: {
      miniapp: async () => ({
        publisherId: "suite",
        miniappId: "alpha",
        algorithm: "Ed25519",
        publicKey: "pk",
        fingerprint: "fp",
      }),
      sign: async () => "signature",
    },
    theme: { scheme: "light", density: "comfortable", cssVariables: {} },
  };
}

interface Harness {
  readonly suite: SuperappServices;
  readonly requests: FrameRequest[];
  readonly envelopes: FrameEnvelope[];
}

function harness(options: { readonly context?: MiniappBootstrapContext } = {}): Harness {
  const requests: FrameRequest[] = [];
  const envelopes: FrameEnvelope[] = [];
  const server = createFrameServer({
    superapp: superapp(),
    manifest: () => ({
      format: "suite.miniapp",
      id: "alpha",
      name: "Alpha",
      version: "1.0.0",
      entry: "index.html",
      contractVersion: 3,
      independent: true,
      isolation: "isolated",
      capabilities: ["documents", "files", "storage", "recents", "network"],
      files: [],
      signature: "",
    }),
    files: superapp().files,
    theme: () => ({ scheme: "light", density: "comfortable", variables: {} }),
    target: () => null,
    launch: () => ({ kind: "launcher" }),
    recents: async () => [{ miniappId: "alpha", documentId: "doc", name: "Doc", openedAt: 1 }],
    setTitle: () => undefined,
    openExternal: async () => undefined,
  });

  const parent = {
    postMessage: (envelope: FrameEnvelope) => {
      requests.push(envelope.request);
      envelopes.push(envelope);
      void server.answer(envelope.request, envelope.payload, envelope.bytes).then((reply) => {
        const message = { protocol: envelope.protocol, id: envelope.id, ...reply };
        queueMicrotask(() => {
          for (const listener of listeners) listener({ data: message });
        });
      });
    },
  } as unknown as Window;

  const miniappContext = options.context ?? context();
  const transport = createGoMiniappTransport({ context: miniappContext, parent });
  const suite = createSuperappServices(transport, {
    declaredCapabilities: miniappContext.declaredCapabilities,
  });
  return { suite, requests, envelopes };
}

describe("Go's window.suite transport", () => {
  it("scopes a document list to this miniapp", async () => {
    const { suite, requests } = harness();
    await suite.documents.list();
    expect(requests.at(-1)).toEqual({ method: "documents.list", moduleId: "alpha" });
  });

  it("maps a document save to frame bytes, not a payload string", async () => {
    const { suite, requests } = harness();
    await suite.documents.save("doc", bytes("snapshot"));
    expect(requests.at(-1)).toEqual({ method: "documents.save", id: "doc" });
  });

  it("copies a document view before transfer, so the caller's buffer survives", async () => {
    const { suite, envelopes } = harness();
    const backing = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
    const view = backing.subarray(2, 6);

    await suite.documents.save("doc", view);

    const sent = envelopes.at(-1)?.bytes;
    expect(sent).toEqual(view);
    // The channel posts `bytes.buffer` as a transfer list. A view would send
    // the larger buffer and detach it; the transport must hand over an owned copy.
    expect(sent?.buffer).not.toBe(backing.buffer);
    expect(sent?.byteLength).toBe(4);
    expect(backing.byteLength).toBe(8);
    expect([...backing]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("serves launch, storage keys and the recent list", async () => {
    const { suite } = harness();
    await expect(suite.launch()).resolves.toEqual({ kind: "launcher" });
    await expect(suite.storage.keys()).resolves.toEqual(["a"]);
    await expect(suite.recents.list()).resolves.toEqual([
      { miniappId: "alpha", documentId: "doc", name: "Doc", openedAt: 1 },
    ]);
  });

  it("picks a file into a handle and imports it with the same token", async () => {
    const { suite } = harness();
    const handle = await suite.files.pickOpen([{ name: "Text", extensions: ["txt"] }]);
    expect(handle?.info.name).toBe("picked.txt");
    await expect(handle?.read()).resolves.toEqual(bytes("picked"));
    const entry = await suite.files.importFile(handle as NonNullable<typeof handle>, "copy.txt");
    expect(entry.path).toBe("copy.txt");
    await handle?.close();
  });

  it("saves through a destination token into the app's documents", async () => {
    const { suite } = harness();
    const handle = await suite.files.pickSave("plan.txt");
    await handle?.write(bytes("plan"));
    await expect(handle?.read()).rejects.toThrow(/opened for saving/u);
  });

  it("asks what the superapp supports and reports no relay", () => {
    const { suite } = harness();
    expect(suite.supports("documents")).toBe(true);
    expect(suite.supports("relay")).toBe(false);
    expect(suite.relay).toBeUndefined();
  });

  it("does not let the miniapp use a capability the manifest did not declare", () => {
    const { suite } = harness({
      context: context({
        capabilities: ["documents", "files", "storage", "recents", "network"],
        declaredCapabilities: ["documents"],
      }),
    });
    expect(suite.supports("files")).toBe(false);
    expect(suite.supports("network")).toBe(false);
  });
});
