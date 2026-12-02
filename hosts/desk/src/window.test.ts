import { describe, expect, it, vi } from "vitest";
import {
  type ChromeOverlaySources,
  chromeOverlayOpen,
  overlayReporter,
} from "./renderer/react/chrome/overlay.js";
import { applyViewVisibility, overlayClosedMessage } from "./window.js";

/**
 * `window.ts` is the Electron half of the host and cannot run in this suite. The one
 * decision worth testing here is the pack view visibility rule, which is pure: which layer
 * the window draws after a tab change, the wizard, a Screen or a chrome overlay. The mock
 * carries only the names the module imports at load.
 */
vi.mock("electron", () => ({
  app: { getAppPath: () => "/suite" },
  BaseWindow: class {},
  Menu: { buildFromTemplate: () => ({ popup: () => undefined }) },
  net: {},
  ipcMain: { handle: () => undefined },
  session: { fromPartition: () => ({}) },
  shell: {},
  WebContentsView: class {},
}));

function view() {
  return { setVisible: vi.fn() };
}

describe("the active pack view under a chrome popover", () => {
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

  it("draws no pack for a Screen tab, no tab, or the first-run wizard", () => {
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

describe("the pack view under the chrome's own surfaces", () => {
  const closed: ChromeOverlaySources = {
    bar: false,
    settings: false,
    command: false,
    sync: false,
  };

  /** The renderer's OR → the host's one boolean → the one visibility rule. */
  function host() {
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

  it.each(["settings", "command", "sync"] as const)(
    "hides the open pack when %s opens and restores it on that close",
    (surface) => {
      const { canvas, update } = host();
      expect(canvas.setVisible).toHaveBeenLastCalledWith(true);

      update({ [surface]: true });
      expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

      update({ [surface]: false });
      expect(canvas.setVisible).toHaveBeenLastCalledWith(true);
    },
  );

  it("stays hidden until the last surface closes, not the last one that changed", () => {
    const { canvas, update } = host();

    update({ settings: true });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    update({ command: true });
    update({ settings: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    update({ sync: true });
    update({ command: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(false);

    update({ sync: false });
    expect(canvas.setVisible).toHaveBeenLastCalledWith(true);
  });
});
