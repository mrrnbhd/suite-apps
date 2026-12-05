import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge } from "../host/bridge";
import { configureDesktopSession, takeDesktopBoot } from "./desktopDocument";
import { configureSession, getSession, standaloneSession } from "./session";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

function bridge(
  open: DesktopBridge["loadDocument"],
  create: DesktopBridge["createDocument"] = async () => ({ ok: true }),
): DesktopBridge {
  // Only the boot asks this fake anything; the rest of the bridge belongs to the real host.
  return { loadDocument: open, createDocument: create } as unknown as DesktopBridge;
}

function createSpy() {
  return vi.fn(
    async (_seed: Parameters<DesktopBridge["createDocument"]>[0]) => ({ ok: true }) as const,
  );
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  configureSession(standaloneSession({}));
  // A boot snapshot is taken, so a test that leaves one would leak into the next.
  takeDesktopBoot();
});

describe("the desktop boot", () => {
  it("creates the first workspace when the host lists no documents", async () => {
    const open = vi.fn(async () => null);
    const create = createSpy();

    expect(await configureDesktopSession(bridge(open, create))).toBe("new");

    const session = getSession();
    // The empty list is not "no workspace": it is the first workspace, created
    // through the host before the store reads its room id.
    expect(session.workspaceId).toEqual(expect.any(String));
    expect(session.workspaceId?.length).toBeGreaterThan(0);
    expect(session.roomId).toBe(session.workspaceId);
    expect(session.share).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      workspaceId: session.workspaceId,
      title: "Untitled workspace",
      manifest: { boards: 0, cards: 0, types: 0, tags: 0 },
    });
    expect(create.mock.calls[0]?.[0].snapshot.byteLength).toBeGreaterThan(0);
  });

  it("reports a host that refuses the first document instead of configuring an empty session", async () => {
    const create = vi.fn(
      async (_seed: Parameters<DesktopBridge["createDocument"]>[0]) =>
        ({ ok: false, reason: "The host has no room for a canvas." }) as const,
    );

    await expect(configureDesktopSession(bridge(async () => null, create))).rejects.toThrow(
      "The host has no room for a canvas.",
    );
    expect(getSession().workspaceId).toBeNull();
  });

  it("keeps the workspace a direct URL named when its document is not there yet", async () => {
    window.history.replaceState(null, "", "/?workspace=ws-1");
    configureSession(standaloneSession({ workspaceId: "ws-1" }));
    const create = createSpy();

    expect(await configureDesktopSession(bridge(async () => null, create))).toBe("new");
    expect(getSession().workspaceId).toBe("ws-1");
    expect(getSession().roomId).toBe("ws-1");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: "ws-1" }));
  });

  it("opens the document the host supplied and hands its bytes to the store", async () => {
    const snapshot = new Uint8Array([1, 2, 3]);
    const create = createSpy();
    const result = await configureDesktopSession(
      bridge(
        async () => ({
          info: {
            workspaceId: WORKSPACE,
            path: "host-document",
            name: "A canvas",
            migratedFrom: null,
            recoveredFrom: null,
          },
          snapshot,
        }),
        create,
      ),
    );

    expect(result).toBe("document");
    expect(getSession().workspaceId).toBe(WORKSPACE);
    expect(takeDesktopBoot()).toMatchObject({ info: { workspaceId: WORKSPACE }, snapshot });
    expect(create).not.toHaveBeenCalled();
  });
});
