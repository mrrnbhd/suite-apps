import { describe, expect, it, vi } from "vitest";
import {
  createMenuSlots,
  type MenuBarSuperappBridge,
  type MenuSlots,
  menuBarSuperapp,
  subscribeMenuActions,
} from "./menuBar.js";

/** A superapp bridge that records what a miniapp published. */
function recordingBridge() {
  const published: MenuSlots[] = [];
  const listeners = new Set<(action: { id: string; item?: string }) => void>();
  const bridge: MenuBarSuperappBridge = {
    setSlots(slots) {
      published.push(slots);
    },
    onAction(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    bridge,
    published,
    press(action: { id: string; item?: string }) {
      for (const listener of listeners) listener(action);
    },
    listenerCount: () => listeners.size,
  };
}

const slots: MenuSlots = {
  format: "suite.menu-slots",
  title: "Q3 board",
  navigation: [{ kind: "toggle", id: "canvas.explain", label: "Explain mode", pressed: false }],
  actions: [],
};

describe("detecting a superapp", () => {
  it("finds the bridge only when a superapp exposes both halves", () => {
    const { bridge } = recordingBridge();
    expect(menuBarSuperapp({ suite: { menuBar: bridge } })).toBe(bridge);
  });

  it("reports no superapp for a standalone window", () => {
    expect(menuBarSuperapp({})).toBeNull();
    expect(menuBarSuperapp({ suite: {} })).toBeNull();
    expect(menuBarSuperapp({ suite: { menuBar: {} } })).toBeNull();
    expect(menuBarSuperapp({ suite: { menuBar: { setSlots() {} } } })).toBeNull();
    expect(menuBarSuperapp(null)).toBeNull();
    expect(menuBarSuperapp("nope")).toBeNull();
  });
});

describe("publishing slots", () => {
  it("sends the value the superapp draws, validated first", () => {
    const superapp = recordingBridge();
    const handle = createMenuSlots(superapp.bridge);
    handle.publish(slots);

    expect(superapp.published).toHaveLength(1);
    expect(superapp.published[0]?.title).toBe("Q3 board");
    expect(handle.current()).toEqual(superapp.published[0]);
  });

  it("drops a malformed value and keeps the previous bar, rather than half-applying it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const superapp = recordingBridge();
    const handle = createMenuSlots(superapp.bridge);

    handle.publish(slots);
    handle.publish({ ...slots, navigation: [{ kind: "slider" }] } as unknown as MenuSlots);

    expect(superapp.published).toHaveLength(1);
    expect(handle.current()?.title).toBe("Q3 board");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("is a no-op without a superapp, so a standalone miniapp draws its own bar", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const handle = createMenuSlots(null);
    expect(() => handle.publish(slots)).not.toThrow();
    expect(handle.current()).toBeNull();
    handle.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("forgets the value once disposed", () => {
    const superapp = recordingBridge();
    const handle = createMenuSlots(superapp.bridge);
    handle.publish(slots);
    handle.dispose();
    expect(handle.current()).toBeNull();
  });
});

describe("receiving a press", () => {
  it("hands back the id the miniapp itself put on the control", () => {
    const superapp = recordingBridge();
    const received: { id: string; item?: string }[] = [];
    const stop = subscribeMenuActions(superapp.bridge, (action) => received.push(action));

    superapp.press({ id: "canvas.explain" });
    superapp.press({ id: "canvas.boards", item: "canvas.board.q3" });

    expect(received).toEqual([
      { id: "canvas.explain" },
      { id: "canvas.boards", item: "canvas.board.q3" },
    ]);
    stop();
    superapp.press({ id: "canvas.explain" });
    expect(received).toHaveLength(2);
  });

  it("subscribes to nothing without a superapp", () => {
    const received: unknown[] = [];
    const stop = subscribeMenuActions(null, (action) => received.push(action));
    expect(() => stop()).not.toThrow();
    expect(received).toHaveLength(0);
  });
});
