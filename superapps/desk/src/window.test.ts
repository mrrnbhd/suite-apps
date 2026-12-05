import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ChromeOverlaySources,
  chromeOverlayOpen,
  overlayReporter,
} from "./renderer/react/chrome/overlay.js";
import { CHROME_ORIGIN, CHROME_OVERLAY_CLOSED, OVERLAY_IPC } from "./shared.js";
import { applyViewVisibility, overlayClosedMessage, ShellWindow } from "./window.js";

/**
 * `window.ts` is the Electron half of the superapp. Its pure visibility rule is tested
 * directly; the overlay lifecycle is tested through a small Electron stand-in that
 * records the views, their bounds, visibility and the messages they receive. The window
 * never needs a display.
 */
const electronMock = vi.hoisted(() => {
  class FakeWebContents {
    static nextId = 1;
    readonly id = FakeWebContents.nextId++;
    readonly handlers = new Map<string, Set<(...args: unknown[]) => void>>();
    readonly sent: Array<{ readonly channel: string; readonly args: readonly unknown[] }> = [];
    readonly loadedUrls: string[] = [];
    focusCount = 0;
    destroyed = false;

    on(event: string, handler: (...args: unknown[]) => void): this {
      const set = this.handlers.get(event) ?? new Set();
      set.add(handler);
      this.handlers.set(event, set);
      return this;
    }

    once(event: string, handler: (...args: unknown[]) => void): this {
      const wrap = (...args: unknown[]): void => {
        this.handlers.get(event)?.delete(wrap);
        handler(...args);
      };
      return this.on(event, wrap);
    }

    emit(event: string, ...args: unknown[]): void {
      for (const handler of [...(this.handlers.get(event) ?? [])]) handler(...args);
    }

    send(channel: string, ...args: unknown[]): void {
      this.sent.push({ channel, args });
    }

    setWindowOpenHandler(): void {}
    focus(): void {
      this.focusCount += 1;
    }
    isDestroyed(): boolean {
      return this.destroyed;
    }
    close(): void {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit("destroyed");
    }
    loadURL(url: string): Promise<void> {
      this.loadedUrls.push(url);
      return Promise.resolve();
    }
    insertCSS(): Promise<string> {
      return Promise.resolve("css-key");
    }
    removeInsertedCSS(): Promise<void> {
      return Promise.resolve();
    }
    executeJavaScript(): Promise<unknown> {
      return Promise.resolve(undefined);
    }
  }

  class FakeView {
    static readonly instances: FakeView[] = [];
    readonly webContents = new FakeWebContents();
    visible = true;
    bounds: unknown = null;
    background: string | null = null;

    constructor() {
      FakeView.instances.push(this);
    }
    setBackgroundColor(color: string): void {
      this.background = color;
    }
    setVisible(visible: boolean): void {
      this.visible = visible;
    }
    setBounds(bounds: unknown): void {
      this.bounds = bounds;
    }
  }

  class FakeBaseWindow {
    static readonly instances: FakeBaseWindow[] = [];
    readonly contentView = {
      children: [] as FakeView[],
      addChildView(view: FakeView): void {
        const at = this.children.indexOf(view);
        if (at >= 0) this.children.splice(at, 1);
        this.children.push(view);
      },
      removeChildView(view: FakeView): void {
        const at = this.children.indexOf(view);
        if (at >= 0) this.children.splice(at, 1);
      },
    };
    readonly handlers = new Map<string, Set<(...args: unknown[]) => void>>();
    bounds = { x: 0, y: 0, width: 1280, height: 820 };

    constructor() {
      FakeBaseWindow.instances.push(this);
    }
    on(event: string, handler: (...args: unknown[]) => void): this {
      const set = this.handlers.get(event) ?? new Set();
      set.add(handler);
      this.handlers.set(event, set);
      return this;
    }
    emit(event: string, ...args: unknown[]): void {
      for (const handler of [...(this.handlers.get(event) ?? [])]) handler(...args);
    }
    getContentBounds(): { x: number; y: number; width: number; height: number } {
      return this.bounds;
    }
    setTitle(): void {}
    show(): void {}
    focus(): void {}
    isMinimized(): boolean {
      return false;
    }
    restore(): void {}
    setBackgroundColor(): void {}
  }

  return { FakeBaseWindow, FakeView, FakeWebContents };
});

vi.mock("electron", () => ({
  app: { getAppPath: () => "/suite" },
  BaseWindow: electronMock.FakeBaseWindow,
  Menu: { buildFromTemplate: () => ({ popup: () => undefined }) },
  net: {},
  ipcMain: { handle: () => undefined },
  session: {
    fromPartition: () => ({
      protocol: { handle: () => undefined },
      setPermissionRequestHandler: () => undefined,
      setPermissionCheckHandler: () => undefined,
      on: () => undefined,
      webRequest: { onBeforeRequest: () => undefined },
    }),
  },
  shell: {},
  WebContentsView: electronMock.FakeView,
}));

const miniapp = {
  id: "canvas",
  name: "Canvas",
  version: "1.0.0",
  description: null,
  entry: "index.html",
  capabilities: [],
  source: "installed",
  publisher: { id: "suite", fingerprint: "00" },
  root: "/miniapps/canvas",
} as const;

const theme = {
  preset: "suite",
  mode: "dark",
  source: "system",
  density: "cozy",
  values: { "--canvas": "#1b1917", "--ink": "#ffffff" },
  scale: {},
};

interface FakeSpaces {
  readonly state: { tabs: Array<Record<string, unknown>>; activeTabId: string | null };
  readonly api: {
    state: () => { tabs: Array<Record<string, unknown>>; activeTabId: string | null };
    activateTab: (id: string | null) => Promise<void>;
    openTab: (tab: Record<string, unknown>) => Promise<Record<string, unknown>>;
    closeTab: () => Promise<string | null>;
    setTitle: () => Promise<void>;
  };
}

function fakeSpaces(): FakeSpaces {
  const state: FakeSpaces["state"] = { tabs: [], activeTabId: null };
  return {
    state,
    api: {
      state: () => state,
      activateTab: async (id) => {
        state.activeTabId = id;
      },
      openTab: async (tab) => {
        const row = { id: `tab-${state.tabs.length + 1}`, ...tab };
        state.tabs.push(row);
        state.activeTabId = row.id as string;
        return row;
      },
      closeTab: async () => null,
      setTitle: async () => undefined,
    },
  };
}

const screens = {
  homeId: "home",
  summaries: () => [],
  screen: () => null,
} as unknown as ConstructorParameters<typeof ShellWindow>[0]["screens"];

function createShell() {
  const spaces = fakeSpaces();
  const shell = new ShellWindow({
    miniapps: [miniapp] as unknown as ConstructorParameters<typeof ShellWindow>[0]["miniapps"],
    spaces: spaces.api as unknown as ConstructorParameters<typeof ShellWindow>[0]["spaces"],
    screens,
    theme: theme as unknown as ConstructorParameters<typeof ShellWindow>[0]["theme"],
  });
  return { shell, spaces, window: defined(electronMock.FakeBaseWindow.instances.at(-1), "window") };
}

/** Overlay views are the ones that loaded the overlay page, so miniapp views are excluded. */
function overlayViews() {
  return electronMock.FakeView.instances.filter((view) =>
    view.webContents.loadedUrls.some((url) => url.endsWith("/overlay.html")),
  );
}

function overlay() {
  return defined(overlayViews().at(-1), "overlay view");
}

function chrome() {
  return defined(electronMock.FakeView.instances[0], "chrome view");
}

function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`missing ${what}`);
  return value;
}

const descriptor = {
  kind: "tab-switch" as const,
  trigger: "tab-switch",
  anchor: { x: 10, y: 44, width: 24, height: 24 },
  payload: { rows: [{ id: "canvas", title: "Canvas", kind: "miniapp", active: true }] },
};

const commandDescriptor = {
  kind: "command" as const,
  trigger: "command",
  payload: { activeMiniappId: "canvas" },
};

function view() {
  return { setVisible: vi.fn() };
}

describe("the active miniapp view under a chrome popover", () => {
  it("hides the active view while a popover is up and restores it on the close", () => {
    const canvas = view();
    const planner = view();
    const views = new Map([
      ["canvas", canvas],
      ["planner", planner],
    ]);

    applyViewVisibility(views, {
      activeTabId: "canvas",
      popoverOpen: false,
      firstRun: false,
    });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(true);
    expect(planner.setVisible).toHaveBeenLastCalledWith(false);

    applyViewVisibility(views, {
      activeTabId: "canvas",
      popoverOpen: true,
      firstRun: false,
    });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    applyViewVisibility(views, {
      activeTabId: "canvas",
      popoverOpen: false,
      firstRun: false,
    });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(true);
  });

  it("draws no miniapp for a Screen tab, no tab, or the first-run wizard", () => {
    const canvas = view();
    const views = new Map([["canvas", canvas]]);

    applyViewVisibility(views, {
      activeTabId: "home",
      popoverOpen: false,
      firstRun: false,
    });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    applyViewVisibility(views, { activeTabId: null, popoverOpen: false, firstRun: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    applyViewVisibility(views, { activeTabId: "canvas", popoverOpen: false, firstRun: true });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);
  });
});

describe("the overlay close message", () => {
  const descriptor = { kind: "tab-switch" as const, trigger: "tab-switch" };

  it("names the trigger so the chrome can focus it again", () => {
    expect(overlayClosedMessage(descriptor, "escape", null)).toEqual({
      kind: "tab-switch",
      trigger: "tab-switch",
      reason: "escape",
      action: null,
    });
  });

  it("carries the chosen action only on an action close", () => {
    expect(
      overlayClosedMessage(descriptor, "action", { type: "activate-tab", tabId: "canvas" }),
    ).toEqual({
      kind: "tab-switch",
      trigger: "tab-switch",
      reason: "action",
      action: { type: "activate-tab", tabId: "canvas" },
    });
    expect(overlayClosedMessage(descriptor, "click-away", null).action).toBeNull();
  });
});

describe("the miniapp view under the chrome's own surfaces", () => {
  const closed: ChromeOverlaySources = {
    bar: false,
    command: false,
  };

  /** The renderer's OR → the superapp's one boolean → the one visibility rule. */
  function superapp() {
    const canvas = view();
    const views = new Map([["canvas", canvas]]);
    let sources: ChromeOverlaySources = closed;
    const send = overlayReporter((open) =>
      applyViewVisibility(views, { activeTabId: "canvas", popoverOpen: open, firstRun: false }),
    );
    const update = (next: Partial<ChromeOverlaySources>): void => {
      sources = { ...sources, ...next };
      send(chromeOverlayOpen(sources));
    };
    applyViewVisibility(views, { activeTabId: "canvas", popoverOpen: false, firstRun: false });
    return { canvas, update };
  }

  it("hides the open miniapp for the Command Surface and restores it on that close", () => {
    const { canvas, update } = superapp();
    expect(canvas.setVisible).toHaveBeenLastCalledWith(true);

    update({ command: true });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    update({ command: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(true);
  });

  it("has no Settings or sync input left to hide the miniapp", () => {
    // Both surfaces are drawn by the overlay view, which is layered above every miniapp.
    expect(Object.keys(closed).sort()).toEqual(["bar", "command"]);
  });

  it("stays hidden until the last surface closes, not the last one that changed", () => {
    const { canvas, update } = superapp();

    update({ bar: true });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    update({ command: true });
    update({ bar: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    update({ command: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(true);
  });
});

describe("the overlay view's lifetime", () => {
  beforeEach(() => {
    electronMock.FakeView.instances.length = 0;
    electronMock.FakeBaseWindow.instances.length = 0;
  });

  it("is created with the window, transparent, hidden and loading its own page", () => {
    const { shell, window } = createShell();
    const view = overlay();

    expect(electronMock.FakeView.instances).toHaveLength(2);
    expect(view.background).toBe("#00000000");
    expect(view.visible).toBe(false);
    expect(view.webContents.loadedUrls).toEqual([`${CHROME_ORIGIN}/overlay.html`]);
    expect(window.contentView.children).not.toContain(view);
    // The chrome keeps its inline popovers until the page has actually loaded.
    expect(shell.state().overlayAvailable).toBe(false);
  });

  it("lays over the whole content area on open and hides again on close", () => {
    const { shell, window } = createShell();
    const view = overlay();
    view.webContents.emit("did-finish-load");
    expect(shell.state().overlayAvailable).toBe(true);

    shell.openOverlay(descriptor);

    expect(view.visible).toBe(true);
    expect(view.bounds).toEqual({ x: 0, y: 0, width: 1280, height: 820 });
    expect(window.contentView.children.at(-1)).toBe(view);
    expect(view.webContents.focusCount).toBe(1);
    expect(view.webContents.sent).toContainEqual({
      channel: OVERLAY_IPC.show,
      args: [descriptor],
    });

    shell.closeOverlay("escape");

    expect(view.visible).toBe(false);
    expect(chrome().webContents.sent).toContainEqual({
      channel: CHROME_OVERLAY_CLOSED,
      args: [overlayClosedMessage(descriptor, "escape", null)],
    });
    expect(chrome().webContents.focusCount).toBeGreaterThan(0);
  });

  it("opens a command surface like another full surface and closes it with its trigger", () => {
    const { shell } = createShell();
    const view = overlay();
    view.webContents.emit("did-finish-load");

    shell.openOverlay(commandDescriptor);

    expect(view.visible).toBe(true);
    expect(view.bounds).toEqual({ x: 0, y: 0, width: 1280, height: 820 });
    expect(view.webContents.focusCount).toBe(1);
    expect(view.webContents.sent).toContainEqual({
      channel: OVERLAY_IPC.show,
      args: [commandDescriptor],
    });

    shell.closeOverlay("escape");

    expect(view.visible).toBe(false);
    expect(chrome().webContents.sent).toContainEqual({
      channel: CHROME_OVERLAY_CLOSED,
      args: [overlayClosedMessage(commandDescriptor, "escape", null)],
    });
    expect(chrome().webContents.focusCount).toBeGreaterThan(0);
  });

  it("is destroyed with the window that created it", () => {
    const { window } = createShell();
    const view = overlay();
    expect(view.webContents.destroyed).toBe(false);

    window.emit("closed");

    expect(view.webContents.destroyed).toBe(true);
  });

  it("stays hidden and un-focused when an invalid descriptor arrives", () => {
    const { shell } = createShell();
    const view = overlay();
    view.webContents.emit("did-finish-load");

    shell.openOverlay({
      kind: "tab-switch",
      trigger: "tab-switch",
      anchor: { x: 0, y: 0, width: 0, height: 0 },
      payload: { rows: "not rows" },
    } as never);

    expect(view.visible).toBe(false);
    expect(view.webContents.focusCount).toBe(0);
  });

  it("raises again after every miniapp view is appended", async () => {
    const { shell, spaces, window } = createShell();
    const view = overlay();
    const first: Record<string, unknown> = {
      kind: "miniapp",
      id: "tab-1",
      miniappId: "canvas",
      title: "Canvas",
      entry: "index.html",
    };
    spaces.state.tabs.push(first);
    await shell.activateTab("tab-1");

    const firstMiniappView = window.contentView.children.find(
      (child) => child !== chrome() && child !== view,
    );
    expect(firstMiniappView).toBeDefined();
    expect(window.contentView.children.at(-1)).toBe(view);
    expect(window.contentView.children).toContain(firstMiniappView);

    const second: Record<string, unknown> = {
      kind: "miniapp",
      id: "tab-2",
      miniappId: "canvas",
      title: "Canvas again",
      entry: "index.html",
    };
    spaces.state.tabs.push(second);
    await shell.activateTab("tab-2");

    expect(window.contentView.children.at(-1)).toBe(view);
    expect(window.contentView.children).toHaveLength(4);
  });

  it("rebuilds after the overlay renderer crashes and closes any surface it was drawing", () => {
    const { shell, window } = createShell();
    const first = overlay();
    first.webContents.emit("did-finish-load");
    shell.openOverlay(descriptor);
    expect(first.visible).toBe(true);

    first.webContents.emit("render-process-gone");

    const rebuilt = overlay();
    expect(rebuilt).not.toBe(first);
    expect(first.webContents.destroyed).toBe(true);
    expect(rebuilt.visible).toBe(false);
    expect(window.contentView.children.at(-1)).toBe(rebuilt);
    expect(rebuilt.webContents.loadedUrls).toEqual([`${CHROME_ORIGIN}/overlay.html`]);
    expect(chrome().webContents.sent).toContainEqual({
      channel: CHROME_OVERLAY_CLOSED,
      args: [overlayClosedMessage(descriptor, "superapp", null)],
    });
  });

  it("rebuilds after a crash with the Command Surface open and closes it as superapp", () => {
    const { shell } = createShell();
    const first = overlay();
    first.webContents.emit("did-finish-load");
    shell.openOverlay(commandDescriptor);
    expect(first.visible).toBe(true);

    first.webContents.emit("render-process-gone");

    const rebuilt = overlay();
    expect(rebuilt).not.toBe(first);
    expect(rebuilt.visible).toBe(false);
    expect(chrome().webContents.sent).toContainEqual({
      channel: CHROME_OVERLAY_CLOSED,
      args: [overlayClosedMessage(commandDescriptor, "superapp", null)],
    });
  });

  it("keeps a page that failed to load hidden instead of leaving a stuck scrim", () => {
    const { shell } = createShell();
    const view = overlay();
    view.webContents.emit("did-finish-load");
    view.webContents.emit(
      "did-fail-load",
      {},
      -6,
      "ERR_FILE_NOT_FOUND",
      `${CHROME_ORIGIN}/overlay.html`,
      true,
    );

    expect(shell.state().notice).toContain("overlay page failed to load");
    expect(shell.state().overlayAvailable).toBe(false);
    shell.openOverlay(descriptor);
    expect(view.visible).toBe(false);
    expect(view.webContents.focusCount).toBe(0);
  });

  it("closes an open overlay when its page fails and leaves focus on the chrome", () => {
    const { shell } = createShell();
    const view = overlay();
    view.webContents.emit("did-finish-load");
    shell.openOverlay(descriptor);
    expect(view.visible).toBe(true);

    view.webContents.emit(
      "did-fail-load",
      {},
      -6,
      "ERR_FILE_NOT_FOUND",
      `${CHROME_ORIGIN}/overlay.html`,
      true,
    );

    expect(view.visible).toBe(false);
    expect(shell.state().notice).toContain("overlay page failed to load");
    expect(shell.state().overlayAvailable).toBe(false);
    expect(chrome().webContents.sent).toContainEqual({
      channel: CHROME_OVERLAY_CLOSED,
      args: [overlayClosedMessage(descriptor, "superapp", null)],
    });
    expect(chrome().webContents.focusCount).toBeGreaterThan(0);
  });
});
