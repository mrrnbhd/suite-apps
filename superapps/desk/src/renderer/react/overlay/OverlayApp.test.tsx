// @vitest-environment jsdom
import type { MiniappInstallProgressUpdate } from "@suite/miniapp/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type {
  OverlayAction,
  OverlayClosedMessage,
  OverlayCommandRequest,
  OverlayDescriptor,
} from "../../../shared.js";
import type { OverlayApi } from "./bridge.js";
import { OverlayApp } from "./OverlayApp.js";

/**
 * The overlay page in a DOM.
 *
 * The page is the one surface above the miniapps, so its own behaviour is the contract:
 * one descriptor at a time, a scrim that closes on a press outside, Escape on every
 * menu, focus that starts inside and cannot Tab out, and a choice that goes back as the
 * miniapp's own id. It never draws a second surface.
 */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface FakeOverlayApi extends OverlayApi {
  readonly actions: OverlayAction[];
  readonly closes: OverlayClosedMessage["reason"][];
  readonly requests: OverlayCommandRequest[];
  show(descriptor: OverlayDescriptor): void;
  hide(): void;
  installProgress(update: MiniappInstallProgressUpdate): void;
}

function fakeApi(
  answer: (request: OverlayCommandRequest) => unknown = () => undefined,
): FakeOverlayApi {
  let show: ((descriptor: OverlayDescriptor) => void) | null = null;
  let hide: (() => void) | null = null;
  let progress: ((update: MiniappInstallProgressUpdate) => void) | null = null;
  const actions: OverlayAction[] = [];
  const closes: OverlayClosedMessage["reason"][] = [];
  const requests: OverlayCommandRequest[] = [];
  return {
    actions,
    closes,
    requests,
    onShow(listener) {
      show = listener;
    },
    onHide(listener) {
      hide = listener;
    },
    onInstallProgress(listener) {
      progress = listener;
      return () => {
        progress = null;
      };
    },
    installProgress(update) {
      progress?.(update);
    },
    action(action) {
      actions.push(action);
      return Promise.resolve();
    },
    closed(reason) {
      closes.push(reason);
      return Promise.resolve();
    },
    command(request) {
      requests.push(request);
      return Promise.resolve(answer(request));
    },
    backupExport() {
      return Promise.resolve({ ok: true, message: null });
    },
    backupChoose() {
      return Promise.resolve(null);
    },
    backupInspect() {
      return Promise.resolve({ ok: false, message: "not in this test" });
    },
    backupRestore() {
      return Promise.resolve({ ok: false, message: "not in this test", preRestoreBackup: null });
    },
    reset() {
      return Promise.resolve({ ok: false, message: "not in this test" });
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
      { id: "canvas", title: "Canvas", kind: "miniapp", active: true },
      { id: "planner", title: "Planner", kind: "miniapp", active: false },
    ],
  },
};

const foldDescriptor: OverlayDescriptor = {
  kind: "miniapp-fold",
  trigger: "miniapp-fold",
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
    miniapps: [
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

const settingsDescriptor: Extract<OverlayDescriptor, { kind: "settings" }> = {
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
      miniapps: [],
      catalogue: [],
      cataloguePresent: false,
      catalogueSource: "The local catalogue directory is in use.",
      refusalLabels: {},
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

const commandDescriptor: OverlayDescriptor = {
  kind: "command",
  trigger: "command",
  payload: { activeMiniappId: "planner" },
};

const commandListing = {
  commands: [
    {
      id: "planner.quick-task",
      title: "Quick task",
      subtitle: "Planner",
      scope: "today",
      source: "miniapp" as const,
      miniappId: "planner",
      miniappName: "Planner",
    },
  ],
  apps: [{ id: "planner", name: "Planner", scopes: ["today"] }],
  recent: [],
  notice: null,
};

/** A fake main: the surface's requests answered as the superapp would. */
function commandAnswer(request: OverlayCommandRequest): unknown {
  switch (request.method) {
    case "list":
      return commandListing;
    case "search":
      return { ok: true, hits: [], message: null };
    case "items":
      return {
        ok: true,
        scopes: [],
        items: [],
        ageMs: 0,
        stale: false,
        placeholder: true,
        message: null,
      };
    case "invoke":
      return { outcome: { ok: true, message: "Ran it." }, clearQuery: false };
    case "capture":
      return { ok: true, message: "Captured." };
    case "open-item":
      return { ok: true, message: "Opened." };
    case "clear-recents":
      return commandListing;
    default:
      return undefined;
  }
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function mount(
  answer?: (request: OverlayCommandRequest) => unknown,
): Promise<FakeOverlayApi> {
  const api = fakeApi(answer);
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

async function pressOn(target: EventTarget, key: string): Promise<void> {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

/** Type into a controlled React input the way a person does: value setter, then input. */
async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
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
    expect(document.querySelector('[data-testid="overlay-miniapp-fold"]')).toBeNull();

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

  it("renders the miniapp fold groups and sends the miniapp's own action", async () => {
    const api = await mount();
    await show(api, foldDescriptor);

    const panel = document.querySelector<HTMLElement>('[data-testid="overlay-miniapp-fold"]');
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain("Q3 board");
    expect(panel?.textContent).toContain("Explain mode");
    expect(document.querySelector('[data-slot-id="canvas.redo"]')).toHaveProperty("disabled", true);

    await click(document.querySelector('[data-slot-id="canvas.boards.q3"]') as HTMLElement);
    expect(api.actions).toEqual([
      { type: "miniapp-menu", action: { id: "canvas.boards", item: "canvas.boards.q3" } },
    ]);
  });

  it("draws the shared new-tab picker for a picker descriptor", async () => {
    const api = await mount();
    await show(api, pickerDescriptor);

    expect(document.querySelector('[data-testid="new-tab-picker-list"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="overlay-tab-switch"]')).toBeNull();
    expect(api.actions).toEqual([]);
  });

  it("draws Settings over the miniapp and routes its section, theme and close", async () => {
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

  it("shows an install stage in the Settings library it left open", async () => {
    const api = await mount();
    await show(api, {
      ...settingsDescriptor,
      payload: {
        ...settingsDescriptor.payload,
        section: "miniapps",
        library: {
          ...settingsDescriptor.payload.library,
          cataloguePresent: true,
          catalogue: [
            {
              id: "budget",
              name: "Budget",
              version: "1.0.0",
              description: "Envelopes, accounts and reports.",
              trusted: true,
              refusal: null,
              publisher: { id: "suite", fingerprint: "aa:bb" },
              capabilities: ["documents"],
              platform: { state: "available", reason: null },
              sizeBytes: 2048,
            },
          ],
        },
      },
    });

    await act(async () => {
      api.installProgress({
        miniappId: "budget",
        version: "1.0.0",
        progress: { stage: "download", receivedBytes: 1024, totalBytes: 2048 },
      });
    });

    expect(document.querySelector("#settings-surface")?.textContent).toContain(
      "Downloading 1.0 KB of 2.0 KB",
    );
  });

  it("keeps Settings open with a reset failure sentence", async () => {
    const api = await mount();
    await show(api, {
      ...settingsDescriptor,
      payload: { ...settingsDescriptor.payload, section: "data" },
    });

    const find = (label: string): HTMLButtonElement | undefined =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent?.trim() === label,
      );

    await click(find("Reset Suite…") as HTMLElement);
    const acknowledgement = document.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    await act(async () => {
      acknowledgement.click();
    });
    await click(find("Reset Suite") as HTMLElement);
    await act(async () => undefined);

    expect(document.querySelector("#settings-surface")).not.toBeNull();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("not in this test");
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

  it("draws the shared Command Surface from the overlay's live proxy", async () => {
    const api = await mount(commandAnswer);
    await show(api, commandDescriptor);

    expect(document.querySelector("#command-surface")).not.toBeNull();
    expect(document.querySelector("#command-query")).not.toBeNull();
    expect(api.requests).toContainEqual(
      expect.objectContaining({ method: "list", miniappId: "planner" }),
    );
    expect(document.querySelector("#command-results")?.textContent).toContain("Quick task");
  });

  it("asks for a new listing when the query changes", async () => {
    const api = await mount(commandAnswer);
    await show(api, commandDescriptor);

    const input = document.querySelector("#command-query") as HTMLInputElement;
    await typeInto(input, "quick");

    const lists = api.requests.filter((request) => request.method === "list");
    expect(lists.length).toBeGreaterThan(1);
    expect(lists.at(-1)).toMatchObject({ method: "list", query: "quick" });
  });

  it("invokes through the proxy and shows the surface's message", async () => {
    const api = await mount(commandAnswer);
    await show(api, commandDescriptor);

    const input = document.querySelector("#command-query") as HTMLInputElement;
    input.focus();
    await pressOn(input, "Enter");
    await act(async () => {});

    expect(api.requests).toContainEqual(
      expect.objectContaining({
        method: "invoke",
        commandId: "planner.quick-task",
        scope: "today",
        text: "",
      }),
    );
    expect(document.querySelector("#command-note")?.textContent).toContain("Ran it.");
    expect(api.closes).toEqual([]);
  });

  it("closes the Command Surface with the reason the press caused", async () => {
    const api = await mount(commandAnswer);
    await show(api, commandDescriptor);

    const input = document.querySelector("#command-query") as HTMLInputElement;
    input.focus();
    await pressOn(input, "Escape");
    expect(api.closes).toEqual(["escape"]);

    const closeButton = document.querySelector("#command-close") as HTMLElement;
    await pointerDown(closeButton);
    await click(closeButton);
    expect(api.closes).toEqual(["escape", "close"]);
  });

  it("closes on Mod+K without stealing a plain k from the input", async () => {
    const api = await mount(commandAnswer);
    await show(api, commandDescriptor);

    const input = document.querySelector("#command-query") as HTMLInputElement;
    input.focus();

    await pressOn(input, "k");
    await typeInto(input, "k");
    expect((document.querySelector("#command-query") as HTMLInputElement).value).toBe("k");
    expect(api.closes).toEqual([]);

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
    });
    expect(api.closes).toEqual(["escape"]);
  });

  it("draws the superapp's carried refusal sentence for a catalogue row", async () => {
    const api = await mount();
    await show(api, {
      ...settingsDescriptor,
      payload: {
        ...settingsDescriptor.payload,
        section: "miniapps",
        library: {
          ...settingsDescriptor.payload.library,
          cataloguePresent: true,
          catalogue: [
            {
              id: "planner",
              name: "Planner",
              version: "1.0.0",
              description: null,
              trusted: false,
              refusal: "The publisher key is not in the trust store.",
              publisher: null,
              capabilities: [],
              platform: { state: "available", reason: null },
              sizeBytes: 10,
            },
          ],
          refusalLabels: { planner: "Publisher not trusted" },
        },
      },
    });

    expect(document.body.textContent).toContain("Publisher not trusted");
  });
});
