// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { OverlayAction, OverlayClosedMessage, OverlayDescriptor } from "../../../shared.js";
import type { OverlayApi } from "./bridge.js";
import { OverlayApp } from "./OverlayApp.js";

/**
 * The overlay page in a DOM.
 *
 * The page is the one surface above the packs, so its own behaviour is the contract:
 * one descriptor at a time, a scrim that closes on a press outside, Escape on every
 * menu, focus that starts inside and cannot Tab out, and a choice that goes back as the
 * pack's own id. It never draws a second surface.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface FakeOverlayApi extends OverlayApi {
  readonly actions: OverlayAction[];
  readonly closes: OverlayClosedMessage["reason"][];
  show(descriptor: OverlayDescriptor): void;
  hide(): void;
}

function fakeApi(): FakeOverlayApi {
  let show: ((descriptor: OverlayDescriptor) => void) | null = null;
  let hide: (() => void) | null = null;
  const actions: OverlayAction[] = [];
  const closes: OverlayClosedMessage["reason"][] = [];
  return {
    actions,
    closes,
    onShow(listener) {
      show = listener;
    },
    onHide(listener) {
      hide = listener;
    },
    action(action) {
      actions.push(action);
      return Promise.resolve();
    },
    closed(reason) {
      closes.push(reason);
      return Promise.resolve();
    },
    show(descriptor) {
      show?.(descriptor);
    },
    hide() {
      hide?.();
    },
  };
}

const switchDescriptor: OverlayDescriptor = {
  kind: "tab-switch",
  trigger: "tab-switch",
  anchor: { x: 100, y: 44, width: 24, height: 24 },
  payload: {
    rows: [
      { id: "canvas", title: "Canvas", kind: "pack", active: true },
      { id: "planner", title: "Planner", kind: "pack", active: false },
    ],
  },
};

const foldDescriptor: OverlayDescriptor = {
  kind: "pack-fold",
  trigger: "pack-fold",
  anchor: { x: 40, y: 80, width: 28, height: 28 },
  payload: {
    groups: [
      {
        key: "canvas.boards",
        group: "Boards",
        rows: [
          {
            key: "canvas.boards.q3",
            label: "Q3 board",
            role: "choice",
            checked: true,
            action: { id: "canvas.boards", item: "canvas.boards.q3" },
          },
          {
            key: "canvas.explain",
            label: "Explain mode",
            role: "toggle",
            checked: false,
            action: { id: "canvas.explain" },
          },
          {
            key: "canvas.redo",
            label: "Redo",
            role: "command",
            disabled: true,
            disabledReason: "Nothing to redo",
            action: { id: "canvas.redo" },
          },
        ],
      },
    ],
  },
};

const pickerDescriptor: OverlayDescriptor = {
  kind: "new-tab",
  trigger: "new-tab",
  anchor: { x: 200, y: 44, width: 24, height: 24 },
  payload: {
    packs: [
      {
        id: "canvas",
        name: "Canvas",
        description: "Boards",
        noun: { singular: "canvas", plural: "canvases" },
        documents: [],
        unavailable: false,
      },
    ],
    screens: [{ id: "home", name: "Home" }],
    openDocuments: [],
  },
};

const settingsDescriptor: OverlayDescriptor = {
  kind: "settings",
  trigger: "settings",
  payload: {
    section: "appearance",
    theme: { preset: "suite", mode: "dark", source: "system", density: "cozy" },
    themeChoices: [
      { id: "suite", name: "Suite" },
      { id: "slate", name: "Slate" },
    ],
    screens: [{ id: "home", name: "Home", home: true, open: false, readable: true }],
    library: {
      packs: [],
      catalogue: [],
      cataloguePresent: false,
      catalogueSource: "The local catalogue directory is in use.",
    },
  },
};

const syncDescriptor: OverlayDescriptor = {
  kind: "sync",
  trigger: "sync",
  payload: {
    relay: {
      state: "off",
      on: false,
      address: null,
      fingerprint: null,
      code: null,
      restartCount: 0,
      lastError: null,
    },
  },
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function mount(): Promise<FakeOverlayApi> {
  const api = fakeApi();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<OverlayApp api={api} />);
  });
  return api;
}

async function show(api: FakeOverlayApi, descriptor: OverlayDescriptor): Promise<void> {
  await act(async () => {
    api.show(descriptor);
  });
}

async function press(key: string, options: { readonly shiftKey?: boolean } = {}): Promise<void> {
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...options }));
  });
}

async function pointerDown(target: EventTarget): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });
}

async function click(target: EventTarget): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function buttons(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
}

describe("the overlay page", () => {
  afterEach(async () => {
    if (root !== null) {
      const mounted = root;
      await act(async () => {
        mounted.unmount();
      });
    }
    root = null;
    container?.remove();
    container = null;
    document.body.replaceChildren();
  });

  it("renders exactly one descriptor, with focus on the current tab", async () => {
    const api = await mount();
    await show(api, switchDescriptor);

    const panel = document.querySelector<HTMLElement>('[data-testid="overlay-tab-switch"]');
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain("Canvas");
    expect(panel?.textContent).toContain("Planner");
    expect(document.querySelectorAll('[role="menuitemradio"]')).toHaveLength(2);
    expect(document.activeElement).toBe(document.querySelector('[aria-checked="true"]'));
    expect(document.querySelector('[data-testid="overlay-pack-fold"]')).toBeNull();

    await act(async () => {
      api.hide();
    });
    expect(document.querySelector('[data-testid="overlay-tab-switch"]')).toBeNull();
  });

  it("closes on Escape and on a press outside its own surface", async () => {
    const api = await mount();
    await show(api, switchDescriptor);

    await press("Escape");
    expect(api.closes).toEqual(["escape"]);

    api.closes.length = 0;
    await pointerDown(document.body);
    expect(api.closes).toEqual(["click-away"]);
  });

  it("keeps a press inside the surface from closing it", async () => {
    const api = await mount();
    await show(api, switchDescriptor);

    const row = document.querySelector<HTMLElement>('[data-tab-id="planner"]');
    expect(row).not.toBeNull();
    await pointerDown(row as HTMLElement);

    expect(api.closes).toEqual([]);
  });

  it("traps Tab inside the menu, wrapping at both ends", async () => {
    const api = await mount();
    await show(api, switchDescriptor);

    const rows = buttons();
    const first = rows[0];
    const last = rows.at(-1);
    expect(first).toBeDefined();
    expect(last).toBeDefined();

    last?.focus();
    await press("Tab");
    expect(document.activeElement).toBe(first);

    first?.focus();
    await press("Tab", { shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it("chooses the tab as data, never a callback over the bridge", async () => {
    const api = await mount();
    await show(api, switchDescriptor);

    await click(document.querySelector('[data-tab-id="planner"]') as HTMLElement);

    expect(api.actions).toEqual([{ type: "activate-tab", tabId: "planner" }]);
    expect(api.closes).toEqual([]);
  });

  it("renders the pack fold groups and sends the pack's own action", async () => {
    const api = await mount();
    await show(api, foldDescriptor);

    const panel = document.querySelector<HTMLElement>('[data-testid="overlay-pack-fold"]');
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain("Q3 board");
    expect(panel?.textContent).toContain("Explain mode");
    expect(document.querySelector('[data-slot-id="canvas.redo"]')).toHaveProperty("disabled", true);

    await click(document.querySelector('[data-slot-id="canvas.boards.q3"]') as HTMLElement);
    expect(api.actions).toEqual([
      { type: "pack-menu", action: { id: "canvas.boards", item: "canvas.boards.q3" } },
    ]);
  });

  it("draws the shared new-tab picker for a picker descriptor", async () => {
    const api = await mount();
    await show(api, pickerDescriptor);

    expect(document.querySelector('[data-testid="new-tab-picker-list"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="overlay-tab-switch"]')).toBeNull();
    expect(api.actions).toEqual([]);
  });

  it("draws Settings over the pack and routes its section, theme and close", async () => {
    const api = await mount();
    await show(api, settingsDescriptor);

    expect(document.querySelector("#settings-surface")).not.toBeNull();
    expect(document.querySelector("#settings-title")?.textContent).toBe("Settings");
    expect(document.activeElement?.getAttribute("data-section")).toBe("appearance");

    await click(document.querySelector('[data-section="home"]') as HTMLElement);
    expect(api.actions.at(-1)).toEqual({ type: "settings-section", section: "home" });

    const palette = document.querySelector<HTMLElement>("#settings-presets button");
    expect(palette).not.toBeNull();
    await click(palette as HTMLElement);
    expect(api.actions.at(-1)).toEqual({
      type: "settings-theme",
      choice: { preset: "suite", mode: "system", density: "cozy" },
    });

    await click(document.querySelector("#settings-close") as HTMLElement);
    expect(api.closes).toEqual(["close"]);
  });

  it("closes Settings on Escape and traps Tab inside it", async () => {
    const api = await mount();
    await show(api, settingsDescriptor);

    const focusable = [
      ...document.querySelectorAll<HTMLElement>(
        "#settings-surface button:not([disabled]), #settings-surface input:not([disabled])",
      ),
    ].filter((item) => item.closest("[hidden]") === null);
    const first = focusable[0];
    const last = focusable.at(-1);
    expect(first).toBeDefined();
    expect(last).toBeDefined();

    last?.focus();
    await press("Tab");
    expect(document.activeElement).toBe(first);

    await press("Escape");
    expect(api.closes).toEqual(["escape"]);
  });

  it("draws the sync panel, starts and stops it, and closes it from the panel", async () => {
    const api = await mount();
    await show(api, syncDescriptor);

    expect(document.querySelector("#sync-panel")).not.toBeNull();
    expect(document.querySelector('[data-testid="overlay-sync"]')).not.toBeNull();
    expect(document.activeElement?.id).toBe("sync-start");

    await click(document.querySelector("#sync-start") as HTMLElement);
    expect(api.actions).toEqual([{ type: "sync-start" }]);

    await click(document.querySelector("#sync-close") as HTMLElement);
    expect(api.closes).toEqual(["close"]);
  });

  it("closes the sync panel on Escape and on a press outside it", async () => {
    const api = await mount();
    await show(api, syncDescriptor);

    await press("Escape");
    expect(api.closes).toEqual(["escape"]);

    api.closes.length = 0;
    await pointerDown(document.querySelector('[data-testid="overlay-scrim"]') as HTMLElement);
    expect(api.closes).toEqual(["click-away"]);
  });
});
