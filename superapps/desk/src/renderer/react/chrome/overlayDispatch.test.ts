// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverlayAction } from "../../../shared.js";
import {
  type OverlayActionTargets,
  resolveOverlayTrigger,
  routeOverlayAction,
  routeOverlayClose,
} from "./overlayDispatch.js";

function targets(): OverlayActionTargets {
  return {
    activateTab: vi.fn(),
    miniappMenu: vi.fn(),
    openMiniapp: vi.fn(),
    openDocument: vi.fn(),
    newDocument: vi.fn(),
    openScreen: vi.fn(),
    newScreen: vi.fn(),
    openSettings: vi.fn(),
    settingsSection: vi.fn(),
    settingsTheme: vi.fn(),
    settingsSetHome: vi.fn(),
    installMiniapp: vi.fn(),
    reaskConsent: vi.fn(),
    uninstallMiniapp: vi.fn(),
    addMiniapp: vi.fn(),
    rotatePublisher: vi.fn(),
    importRevocation: vi.fn(),
    syncStart: vi.fn(),
    syncStop: vi.fn(),
  };
}

/**
 * The overlay closes before its action runs.
 *
 * The trigger lives in the chrome page and the action may move focus again (a new tab),
 * so the superapp focuses the control the descriptor named first. This test sets a real
 * focused element, then asserts it still owns focus at the instant the action runs.
 */
describe("the overlay close route", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("returns focus to the trigger before it runs the chosen action", () => {
    const trigger = document.createElement("button");
    trigger.dataset.overlayTrigger = "new-tab";
    document.body.append(trigger);

    const order: string[] = [];
    routeOverlayClose(
      { trigger: "new-tab", action: { type: "activate-tab", tabId: "canvas" } },
      (name) => {
        const target = document.querySelector<HTMLElement>(`[data-overlay-trigger="${name}"]`);
        target?.focus();
        order.push(`focus:${name}`);
      },
      (action) => {
        expect(document.activeElement).toBe(trigger);
        order.push(`action:${action.type}`);
      },
    );

    expect(order).toEqual(["focus:new-tab", "action:activate-tab"]);
  });

  it("returns focus to the Command Surface trigger before a close action runs", () => {
    const trigger = document.createElement("button");
    trigger.dataset.overlayTrigger = "command";
    document.body.append(trigger);

    const order: string[] = [];
    routeOverlayClose(
      { trigger: "command", action: { type: "open-miniapp", miniappId: "planner" } },
      (name) => {
        const target = resolveOverlayTrigger(name, { settings: null, sync: null });
        target?.focus();
        order.push(`focus:${name}`);
      },
      (action) => {
        expect(document.activeElement).toBe(trigger);
        order.push(`action:${action.type}`);
      },
    );

    expect(order).toEqual(["focus:command", "action:open-miniapp"]);
  });

  it("does not run an action when the overlay was dismissed", () => {
    const order: string[] = [];
    routeOverlayClose(
      { trigger: "tab-switch", action: null },
      (name) => order.push(`focus:${name}`),
      (action) => order.push(`action:${action.type}`),
    );

    expect(order).toEqual(["focus:tab-switch"]);
  });
});

describe("the overlay's trigger", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("returns the Settings gear and the sync pill to the element that opened them", () => {
    const gear = document.createElement("button");
    const pill = document.createElement("button");
    document.body.append(gear, pill);

    expect(resolveOverlayTrigger("settings", { settings: gear, sync: pill })).toBe(gear);
    expect(resolveOverlayTrigger("sync", { settings: gear, sync: pill })).toBe(pill);
  });

  it("drops a detached control rather than focusing nothing", () => {
    const detached = document.createElement("button");
    expect(resolveOverlayTrigger("settings", { settings: detached, sync: null })).toBeNull();
    expect(resolveOverlayTrigger("sync", { settings: null, sync: detached })).toBeNull();
  });

  it("finds a bar menu by its stable trigger name", () => {
    const trigger = document.createElement("button");
    trigger.dataset.overlayTrigger = "new-tab";
    document.body.append(trigger);
    expect(resolveOverlayTrigger("new-tab", { settings: null, sync: null })).toBe(trigger);
  });
});

/**
 * The two full surfaces name a row; the chrome decides what it means. Every case goes to
 * exactly one existing handler, so the overlay owns no policy.
 */
describe("the overlay action route", () => {
  const cases: ReadonlyArray<[OverlayAction, keyof OverlayActionTargets, readonly unknown[]]> = [
    [{ type: "activate-tab", tabId: "canvas" }, "activateTab", ["canvas"]],
    [
      { type: "miniapp-menu", action: { id: "canvas.explain" } },
      "miniappMenu",
      [{ id: "canvas.explain" }],
    ],
    [{ type: "open-miniapp", miniappId: "canvas" }, "openMiniapp", ["canvas"]],
    [
      { type: "open-document", miniappId: "canvas", documentId: "q3" },
      "openDocument",
      ["canvas", "q3"],
    ],
    [{ type: "new-document", miniappId: "canvas" }, "newDocument", ["canvas"]],
    [{ type: "open-screen", screenId: "home" }, "openScreen", ["home"]],
    [{ type: "new-screen" }, "newScreen", []],
    [{ type: "open-settings", section: "home" }, "openSettings", ["home"]],
    [{ type: "settings-section", section: "home" }, "settingsSection", ["home"]],
    [
      {
        type: "settings-theme",
        choice: { preset: "slate", mode: "light", density: "compact" },
      },
      "settingsTheme",
      [{ preset: "slate", mode: "light", density: "compact" }],
    ],
    [{ type: "settings-open-screen", screenId: "home" }, "openScreen", ["home"]],
    [{ type: "settings-set-home", screenId: "home" }, "settingsSetHome", ["home"]],
    [
      { type: "settings-install", miniappId: "canvas", version: "1.0.0" },
      "installMiniapp",
      ["canvas", "1.0.0"],
    ],
    [
      { type: "settings-reask-consent", miniappId: "canvas", capability: "documents" },
      "reaskConsent",
      ["canvas", "documents"],
    ],
    [
      { type: "settings-uninstall", miniappId: "canvas", version: "0.9.0" },
      "uninstallMiniapp",
      ["canvas", "0.9.0"],
    ],
    [{ type: "settings-add-miniapp" }, "addMiniapp", []],
    [{ type: "settings-rotate-publisher" }, "rotatePublisher", []],
    [{ type: "settings-import-revocation" }, "importRevocation", []],
    [{ type: "sync-start" }, "syncStart", []],
    [{ type: "sync-stop" }, "syncStop", []],
  ];

  it.each(cases)("routes %o to the chrome's own handler", (action, handler, args) => {
    const dispatch = targets();
    routeOverlayAction(action, dispatch);
    expect(dispatch[handler]).toHaveBeenCalledWith(...args);
    for (const [name, called] of Object.entries(dispatch)) {
      if (name !== handler) expect(called).not.toHaveBeenCalled();
    }
  });
});
