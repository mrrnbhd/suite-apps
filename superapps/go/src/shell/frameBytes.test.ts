import { describe, expect, it } from "vitest";
import {
  createFrameSuperapp,
  type DocumentRecord,
  deriveMiniappKey,
  type FileService,
  FRAME_PROTOCOL,
  type FrameSuperapp,
  MAX_FRAME_BYTES,
  type MiniappIdentityService,
  type MiniappManifest,
  type ModuleSuperapp,
  miniappIdentityView,
  signMiniappRecord,
  verifyMiniappRecord,
} from "../contract/index.js";
import { createFrameServer, type FrameServer } from "./frameBridge.js";

/**
 * Document bytes across the frame bridge (#149).
 *
 * A document is moved as a `Uint8Array` in both directions. The proof is a real
 * round trip through the client and server halves: the same bytes come back, no
 * base64 appears on the document path, and an older base64 payload is refused
 * rather than mis-parsed.
 */

type Listener = (event: { data: unknown }) => void;

const listeners = new Set<Listener>();
(globalThis as unknown as { addEventListener: unknown }).addEventListener = (
  _type: string,
  listener: Listener,
) => listeners.add(listener);
(globalThis as unknown as { removeEventListener: unknown }).removeEventListener = (
  _type: string,
  listener: Listener,
) => listeners.delete(listener);

const encoder = new TextEncoder();

function fileService(): FileService {
  return {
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
  };
}

/** One document in memory, with the superapp surface the frame bridge calls. */
function superapp(
  identityService?: MiniappIdentityService,
): ModuleSuperapp & { readonly bytes: () => Uint8Array | null } {
  let current: Uint8Array | null = null;
  const record = (): DocumentRecord => ({
    id: "doc-1",
    moduleId: "planner",
    name: "Planner.planner",
    title: "Plan",
    savedAt: 1,
    bytes: current ?? new Uint8Array(0),
  });
  return {
    moduleId: "planner",
    documents: {
      list: async () => [],
      create: async () => record(),
      open: async () => (current === null ? null : { ...record(), bytes: new Uint8Array(current) }),
      save: async (_id, input) => {
        current = input.bytes;
        return {
          id: "doc-1",
          moduleId: "planner",
          name: "Planner.planner",
          title: "Plan",
          savedAt: 2,
        };
      },
      remove: async () => undefined,
    },
    storage: {
      get: async () => null,
      set: async () => undefined,
      delete: async () => undefined,
      keys: async () => [],
    },
    navigation: { setTitle: () => undefined, close: () => undefined },
    recents: { remember: () => undefined, forget: () => undefined },
    files: fileService(),
    notifications: {
      permission: async () => "unsupported",
      request: async () => "unsupported",
      schedule: async () => ({ ok: false, permission: "unsupported", reason: "unsupported" }),
      cancel: async () => undefined,
      cancelAll: async () => undefined,
    },
    identity: identityService ?? {
      miniapp: async () => {
        throw new Error("unused");
      },
      sign: async () => {
        throw new Error("unused");
      },
    },
    theme: { scheme: "light", density: "comfortable", cssVariables: {} },
    bytes: () => current,
  };
}

function manifest(capabilities: MiniappManifest["capabilities"] = ["documents"]): MiniappManifest {
  return {
    format: "suite.miniapp",
    id: "planner",
    name: "Planner",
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

interface Harness {
  readonly client: FrameSuperapp;
  readonly server: FrameServer;
  readonly superapp: ReturnType<typeof superapp>;
  readonly close: () => void;
}

function harness(
  options: {
    readonly capabilities?: MiniappManifest["capabilities"];
    readonly identity?: MiniappIdentityService;
  } = {},
): Harness {
  const frameSuperapp = superapp(options.identity);
  let server: FrameServer;
  const parent = {
    postMessage(message: {
      readonly id?: number;
      readonly request?: never;
      readonly payload?: string;
      readonly bytes?: Uint8Array;
    }): void {
      void (async () => {
        const request = (message as unknown as { readonly request: never }).request;
        const reply = await server.answer(request, message.payload, message.bytes);
        const frameReply = { ...reply, protocol: FRAME_PROTOCOL, id: message.id };
        queueMicrotask(() => {
          for (const listener of listeners) listener({ data: frameReply });
        });
      })();
    },
  } as unknown as Window;

  server = createFrameServer({
    superapp: frameSuperapp,
    manifest: () => manifest(options.capabilities),
    files: fileService(),
    theme: () => ({ scheme: "light", density: "comfortable", variables: {} }),
    target: () => null,
  });
  const client = createFrameSuperapp({
    moduleId: "planner",
    parent,
    requestTimeoutMs: 2_000,
  });
  return {
    client,
    server,
    superapp: frameSuperapp,
    close: () => {
      client.dispose();
      server.dispose();
    },
  };
}

describe("a document across the frame bridge", () => {
  it("round-trips the same bytes without base64", async () => {
    const frame = harness();
    try {
      const created = await frame.client.documents.create({
        moduleId: "planner",
        name: "Planner.planner",
      });
      expect(created.bytes).toBeInstanceOf(Uint8Array);

      const snapshot = encoder.encode("a Loro snapshot is opaque bytes here");
      await frame.client.documents.save(created.id, { bytes: snapshot, title: "Plan" });
      expect(frame.superapp.bytes()).toBeInstanceOf(Uint8Array);
      expect(frame.superapp.bytes()).toEqual(snapshot);

      const opened = await frame.client.documents.open(created.id);
      expect(opened?.bytes).toBeInstanceOf(Uint8Array);
      expect(opened?.bytes).toEqual(snapshot);
      expect(new TextDecoder().decode(opened?.bytes)).toBe("a Loro snapshot is opaque bytes here");
    } finally {
      frame.close();
    }
  });

  it("refuses an older miniapp that still sends documents.save as base64", async () => {
    const frame = harness();
    try {
      const reply = await frame.server.answer(
        { method: "documents.save", id: "doc-1" },
        "c25hcHNob3Q=",
      );
      expect(reply).toMatchObject({ ok: false });
      expect(reply.ok ? "" : reply.message).toContain("no longer accepts base64");
    } finally {
      frame.close();
    }
  });

  it("refuses a payload over the bridge bound", async () => {
    const frame = harness();
    try {
      const reply = await frame.server.answer(
        { method: "documents.save", id: "doc-1" },
        undefined,
        new Uint8Array(MAX_FRAME_BYTES + 1),
      );
      expect(reply).toMatchObject({ ok: false });
      expect(reply.ok ? "" : reply.message).toContain("at most");
    } finally {
      frame.close();
    }
  });
});

describe("identity across the frame bridge", () => {
  // spec: S4.7
  it("gives the miniapp only its public identity and refuses a relay signature", async () => {
    const device = {
      version: 1 as const,
      secretKey: "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=",
      publicKey: "",
    };
    const key = deriveMiniappKey(device, "suite", "planner");
    const identity: MiniappIdentityService = {
      miniapp: () => miniappIdentityView(key),
      sign: async (purpose, bytes) => signMiniappRecord(purpose, bytes, key.secretKey),
    };
    const frame = harness({ capabilities: ["documents", "identity.miniapp"], identity });
    try {
      const view = await frame.client.identity.miniapp();
      expect(view.publicKey).toBe(key.publicKey);
      expect(JSON.stringify(view)).not.toContain(key.secretKey);

      const bytes = encoder.encode("planner data");
      const signature = await frame.client.identity.sign("miniapp-data", bytes);
      expect(await verifyMiniappRecord(bytes, signature, view.publicKey)).toBe(true);

      await expect(frame.client.identity.sign("relay-frame", bytes)).rejects.toThrow(
        /relay frame/u,
      );
    } finally {
      frame.close();
    }
  });

  it("refuses identity calls when the miniapp did not declare identity.miniapp", async () => {
    const frame = harness();
    try {
      await expect(frame.client.identity.miniapp()).rejects.toThrow(/does not declare it/u);
    } finally {
      frame.close();
    }
  });
});
