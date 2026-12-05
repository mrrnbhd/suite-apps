import { describe, expect, it } from "vitest";
import type { SuperappServices } from "./services.js";
import { createSuperappServices, installSuperappServices } from "./superapp.js";
import type {
  MiniappTransport,
  MiniappTransportEvent,
  MiniappTransportEvents,
  MiniappTransportFeature,
  MiniappTransportRequest,
} from "./transport.js";

/**
 * The superapp-agnostic half, driven through one fake transport.
 *
 * These tests are the promise that a superapp supplies a transport and nothing
 * else: capability gating, the refusal sentence, the file-handle lifetime and
 * the lifecycle wiring all live above the wire.
 */

type Listener = (payload: unknown) => void;

function fakeTransport(
  options: {
    readonly capabilities?: readonly import("@suite/miniapp/capabilities").MiniappCapability[];
    readonly features?: readonly MiniappTransportFeature[];
    readonly replies?: Partial<Record<MiniappTransportRequest["method"], unknown>>;
  } = {},
): {
  readonly transport: MiniappTransport;
  readonly sent: MiniappTransportRequest[];
  emit<E extends MiniappTransportEvent>(event: E, payload: MiniappTransportEvents[E]): void;
} {
  const sent: MiniappTransportRequest[] = [];
  const listeners = new Map<MiniappTransportEvent, Set<Listener>>();
  const replies = options.replies ?? {};

  const transport: MiniappTransport = {
    miniappId: "planner",
    containerId: "suite-go",
    capabilities: options.capabilities ?? ["documents", "files", "storage", "recents"],
    features: options.features ?? [
      "launch",
      "documents.reveal",
      "files.pickOpen",
      "files.pickSave",
      "files.importFile",
      "files.importFolder",
      "setTitle",
      "openExternal",
    ],
    info: {
      id: "planner",
      name: "Suite Planner",
      containerId: "suite-go",
      platform: "android",
      capabilities: options.capabilities ?? ["documents", "files", "storage", "recents"],
    },
    theme: { scheme: "dark", density: "cozy", cssVariables: { "--suite-accent": "#fff" } },
    request: (async (request: MiniappTransportRequest) => {
      sent.push(request);
      return replies[request.method] ?? null;
    }) as MiniappTransport["request"],
    on: (event, listener) => {
      const set = listeners.get(event) ?? new Set<Listener>();
      set.add(listener as Listener);
      listeners.set(event, set);
      return () => {
        set.delete(listener as Listener);
      };
    },
  };

  return {
    transport,
    sent,
    emit(event, payload) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(payload);
    },
  };
}

async function rejection(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("the call did not refuse");
}

describe("createSuperappServices", () => {
  it("narrows the superapp's capabilities to what the manifest declared", () => {
    const { transport } = fakeTransport({
      capabilities: ["documents", "files", "relay"],
    });
    const superapp = createSuperappServices(transport, {
      declaredCapabilities: ["documents", "files"],
    });
    expect(superapp.capabilities).toEqual(["documents", "files"]);
    expect(superapp.supports("documents")).toBe(true);
    expect(superapp.supports("relay")).toBe(false);
  });

  it("refuses a missing documents capability in a sentence, not with undefined", async () => {
    const { transport } = fakeTransport({ capabilities: ["files"], features: [] });
    const superapp = createSuperappServices(transport);
    const message = await rejection(superapp.documents.list());
    expect(message).toContain('the "documents" capability is not served here');
    expect(message).toContain("planner");
  });

  it("leaves relay, commands and projections absent when the capability is not served", () => {
    const { transport } = fakeTransport({ capabilities: ["documents"] });
    const superapp = createSuperappServices(transport);
    expect(superapp.relay).toBeUndefined();
    expect(superapp.commands).toBeUndefined();
    expect(superapp.projections).toBeUndefined();
    // `menuBar` is a feature, and this transport did not declare it.
    expect(superapp.menuBar).toBeUndefined();
  });

  it("keeps a transport's own theme and facts without asking the superapp again", async () => {
    const { transport } = fakeTransport();
    const superapp = createSuperappServices(transport);
    expect(superapp.theme).toEqual({
      scheme: "dark",
      density: "cozy",
      cssVariables: { "--suite-accent": "#fff" },
    });
    await expect(superapp.info()).resolves.toMatchObject({ platform: "android", id: "planner" });
  });

  it("asks for the launch context and answers with what the superapp sent", async () => {
    const { transport, sent } = fakeTransport({
      replies: { launch: { kind: "document", documentId: "planner" } },
    });
    const superapp = createSuperappServices(transport);
    await expect(superapp.launch()).resolves.toEqual({ kind: "document", documentId: "planner" });
    expect(sent.at(-1)).toEqual({ method: "launch" });
  });

  it("refuses launch when the superapp declared no launch feature", async () => {
    const { transport } = fakeTransport({ features: [] });
    const superapp = createSuperappServices(transport);
    await expect(rejection(superapp.launch())).resolves.toContain(
      "does not provide a launch context",
    );
  });

  it("passes document bytes through save without turning them into a string", async () => {
    const { transport, sent } = fakeTransport({
      replies: { "documents.save": { id: "planner", name: "Planner.planner" } },
    });
    const superapp = createSuperappServices(transport);
    const bytes = new Uint8Array([1, 2, 3]);
    await superapp.documents.save("planner", bytes);
    const request = sent.at(-1);
    expect(request).toEqual({ method: "documents.save", id: "planner", bytes });
    expect(request?.method === "documents.save" ? request.bytes : null).toBe(bytes);
  });

  it("turns a picked file into a read handle and spends its token on import", async () => {
    const { transport, sent } = fakeTransport({
      replies: {
        "files.pickOpen": {
          token: "picked-1",
          name: "Workspace.planner",
          mimeType: "application/json",
          size: 4,
        },
        "files.readHandle": new Uint8Array([9, 9]),
        "files.importFile": {
          path: "Workspace.planner",
          name: "Workspace.planner",
          kind: "file",
          size: 4,
          mtimeMs: 1,
        },
      },
    });
    const superapp = createSuperappServices(transport);

    const handle = await superapp.files.pickOpen([{ name: "Planner", extensions: ["planner"] }]);
    expect(handle?.info).toMatchObject({ name: "Workspace.planner", size: 4 });
    await expect(handle?.read()).resolves.toEqual(new Uint8Array([9, 9]));
    await expect(
      rejection(handle?.write(new Uint8Array([1])) ?? Promise.resolve()),
    ).resolves.toContain("opened for reading");

    const entry = await superapp.files.importFile(
      handle as NonNullable<typeof handle>,
      "copy.planner",
    );
    expect(entry.path).toBe("Workspace.planner");
    expect(sent.at(-1)).toEqual({
      method: "files.importFile",
      token: "picked-1",
      name: "copy.planner",
    });

    await handle?.close();
    expect(sent.at(-1)).toEqual({ method: "files.closeHandle", token: "picked-1" });
  });

  it("turns a save destination into a write-only handle", async () => {
    const { transport, sent } = fakeTransport({
      replies: {
        "files.pickSave": {
          token: "save-1",
          name: "plan.planner",
          mimeType: "application/json",
          size: 0,
        },
      },
    });
    const superapp = createSuperappServices(transport);
    const handle = await superapp.files.pickSave("plan.planner");
    expect(handle?.info.name).toBe("plan.planner");
    await handle?.write(new Uint8Array([4, 5]));
    expect(sent.at(-1)).toEqual({
      method: "files.writeHandle",
      token: "save-1",
      bytes: new Uint8Array([4, 5]),
    });
    await expect(rejection(handle?.read() ?? Promise.resolve())).resolves.toContain(
      "opened for saving",
    );
  });

  it("refuses an import for a handle this superapp did not issue", async () => {
    const { transport } = fakeTransport();
    const superapp = createSuperappServices(transport);
    const stranger = {
      info: { name: "x", size: 0, mtimeMs: 0 },
      read: async () => new Uint8Array(),
      write: async () => undefined,
      close: async () => undefined,
    };
    await expect(rejection(superapp.files.importFile(stranger))).resolves.toContain(
      "did not come from this superapp's picker",
    );
  });

  it("omits setTitle and openExternal when the superapp cannot serve them", () => {
    const { transport } = fakeTransport({ features: [] });
    const superapp = createSuperappServices(transport);
    expect(superapp.setTitle).toBeUndefined();
    expect(superapp.openExternal).toBeUndefined();
  });

  it("wires the lifecycle to the transport's own events", () => {
    const { transport, emit } = fakeTransport();
    const superapp = createSuperappServices(transport);
    let flushed = 0;
    let suspended = 0;
    const off = superapp.lifecycle.onFlush(() => {
      flushed += 1;
    });
    superapp.lifecycle.onSuspend(() => {
      suspended += 1;
    });
    emit("flush", undefined);
    emit("suspend", undefined);
    expect(flushed).toBe(1);
    expect(suspended).toBe(1);
    off();
    emit("flush", undefined);
    expect(flushed).toBe(1);
  });

  it("returns the object it installs, and puts it on the scope's suite member", () => {
    const { transport } = fakeTransport();
    const superapp = createSuperappServices(transport);
    const scope: { suite?: SuperappServices } = {};
    expect(installSuperappServices(superapp, scope)).toBe(superapp);
    expect(scope.suite).toBe(superapp);
  });
});
