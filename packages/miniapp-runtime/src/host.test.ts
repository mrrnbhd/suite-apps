import { describe, expect, it } from "vitest";
import { createPackHost, installPackHost } from "./host.js";
import type { PackHost } from "./services.js";
import type {
  PackTransport,
  PackTransportEvent,
  PackTransportEvents,
  PackTransportFeature,
  PackTransportRequest,
} from "./transport.js";

/**
 * The host-agnostic half, driven through one fake transport.
 *
 * These tests are the promise that a host supplies a transport and nothing
 * else: capability gating, the refusal sentence, the file-handle lifetime and
 * the lifecycle wiring all live above the wire.
 */

type Listener = (payload: unknown) => void;

function fakeTransport(
  options: {
    readonly capabilities?: readonly import("@suite/miniapp/capabilities").PackCapability[];
    readonly features?: readonly PackTransportFeature[];
    readonly replies?: Partial<Record<PackTransportRequest["method"], unknown>>;
  } = {},
): {
  readonly transport: PackTransport;
  readonly sent: PackTransportRequest[];
  emit<E extends PackTransportEvent>(event: E, payload: PackTransportEvents[E]): void;
} {
  const sent: PackTransportRequest[] = [];
  const listeners = new Map<PackTransportEvent, Set<Listener>>();
  const replies = options.replies ?? {};

  const transport: PackTransport = {
    packId: "planner",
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
    request: (async (request: PackTransportRequest) => {
      sent.push(request);
      return replies[request.method] ?? null;
    }) as PackTransport["request"],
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

describe("createPackHost", () => {
  it("narrows the host's capabilities to what the manifest declared", () => {
    const { transport } = fakeTransport({
      capabilities: ["documents", "files", "relay"],
    });
    const host = createPackHost(transport, { declaredCapabilities: ["documents", "files"] });
    expect(host.capabilities).toEqual(["documents", "files"]);
    expect(host.supports("documents")).toBe(true);
    expect(host.supports("relay")).toBe(false);
  });

  it("refuses a missing documents capability in a sentence, not with undefined", async () => {
    const { transport } = fakeTransport({ capabilities: ["files"], features: [] });
    const host = createPackHost(transport);
    const message = await rejection(host.documents.list());
    expect(message).toContain('the "documents" capability is not served here');
    expect(message).toContain("planner");
  });

  it("leaves relay, commands and projections absent when the capability is not served", () => {
    const { transport } = fakeTransport({ capabilities: ["documents"] });
    const host = createPackHost(transport);
    expect(host.relay).toBeUndefined();
    expect(host.commands).toBeUndefined();
    expect(host.projections).toBeUndefined();
    // `menuBar` is a feature, and this transport did not declare it.
    expect(host.menuBar).toBeUndefined();
  });

  it("keeps a transport's own theme and facts without asking the host again", async () => {
    const { transport } = fakeTransport();
    const host = createPackHost(transport);
    expect(host.theme).toEqual({
      scheme: "dark",
      density: "cozy",
      cssVariables: { "--suite-accent": "#fff" },
    });
    await expect(host.info()).resolves.toMatchObject({ platform: "android", id: "planner" });
  });

  it("asks for the launch context and answers with what the host sent", async () => {
    const { transport, sent } = fakeTransport({
      replies: { launch: { kind: "document", documentId: "planner" } },
    });
    const host = createPackHost(transport);
    await expect(host.launch()).resolves.toEqual({ kind: "document", documentId: "planner" });
    expect(sent.at(-1)).toEqual({ method: "launch" });
  });

  it("refuses launch when the host declared no launch feature", async () => {
    const { transport } = fakeTransport({ features: [] });
    const host = createPackHost(transport);
    await expect(rejection(host.launch())).resolves.toContain("does not provide a launch context");
  });

  it("passes document bytes through save without turning them into a string", async () => {
    const { transport, sent } = fakeTransport({
      replies: { "documents.save": { id: "planner", name: "Planner.planner" } },
    });
    const host = createPackHost(transport);
    const bytes = new Uint8Array([1, 2, 3]);
    await host.documents.save("planner", bytes);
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
    const host = createPackHost(transport);

    const handle = await host.files.pickOpen([{ name: "Planner", extensions: ["planner"] }]);
    expect(handle?.info).toMatchObject({ name: "Workspace.planner", size: 4 });
    await expect(handle?.read()).resolves.toEqual(new Uint8Array([9, 9]));
    await expect(
      rejection(handle?.write(new Uint8Array([1])) ?? Promise.resolve()),
    ).resolves.toContain("opened for reading");

    const entry = await host.files.importFile(handle as NonNullable<typeof handle>, "copy.planner");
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
    const host = createPackHost(transport);
    const handle = await host.files.pickSave("plan.planner");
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

  it("refuses an import for a handle this host did not issue", async () => {
    const { transport } = fakeTransport();
    const host = createPackHost(transport);
    const stranger = {
      info: { name: "x", size: 0, mtimeMs: 0 },
      read: async () => new Uint8Array(),
      write: async () => undefined,
      close: async () => undefined,
    };
    await expect(rejection(host.files.importFile(stranger))).resolves.toContain(
      "did not come from this host's picker",
    );
  });

  it("omits setTitle and openExternal when the host cannot serve them", () => {
    const { transport } = fakeTransport({ features: [] });
    const host = createPackHost(transport);
    expect(host.setTitle).toBeUndefined();
    expect(host.openExternal).toBeUndefined();
  });

  it("wires the lifecycle to the transport's own events", () => {
    const { transport, emit } = fakeTransport();
    const host = createPackHost(transport);
    let flushed = 0;
    let suspended = 0;
    const off = host.lifecycle.onFlush(() => {
      flushed += 1;
    });
    host.lifecycle.onSuspend(() => {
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
    const host = createPackHost(transport);
    const scope: { suite?: PackHost } = {};
    expect(installPackHost(host, scope)).toBe(host);
    expect(scope.suite).toBe(host);
  });
});
