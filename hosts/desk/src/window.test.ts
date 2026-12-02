import { describe, expect, it, vi } from "vitest";
import { applyViewVisibility } from "./window.js";

/**
 * `window.ts` is the Electron half of the host and cannot run in this suite. The one
 * decision worth testing here is the pack view visibility rule, which is pure: which layer
 * the window draws after a tab change, the wizard, a Screen or a chrome bar popover. The
 * mock carries only the names the module imports at load.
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
