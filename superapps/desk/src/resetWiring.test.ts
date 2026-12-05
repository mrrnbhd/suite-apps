import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CHROME_IPC, OVERLAY_IPC } from "./shared.js";

const here = dirname(fileURLToPath(import.meta.url));
const main = readFileSync(join(here, "main.ts"), "utf8");
const windowSource = readFileSync(join(here, "window.ts"), "utf8");
const chrome = readFileSync(join(here, "renderer", "react", "chrome", "App.tsx"), "utf8");
const overlay = readFileSync(join(here, "renderer", "react", "overlay", "OverlayApp.tsx"), "utf8");
const chromePreload = readFileSync(join(here, "preload", "chrome.cjs"), "utf8");
const overlayPreload = readFileSync(join(here, "preload", "overlay.cjs"), "utf8");

/**
 * The reset crosses five files on purpose: main owns the data root, both
 * renderers draw the same shared Settings surface, and each preload spells its
 * channel out by hand. This is the cheap guard that the chain stays connected.
 */
describe("Desk Reset Suite wiring", () => {
  it("registers the reset on both Settings bridges", () => {
    expect(main).toContain(`onChrome(CHROME_IPC.reset, () => resetSuiteFromSettings())`);
    expect(main).toContain(`onOverlay(OVERLAY_IPC.reset, () => resetSuiteFromSettings())`);
    expect(main).toContain("resetSuite({ dataRoot: dataRootFor() })");
    expect(main).toContain("closeAllMiniappViews");
    expect(main).toContain("relaySupervisor?.stop()");
  });

  it("spells the channels out in both preloads", () => {
    expect(chromePreload).toContain(`"${CHROME_IPC.reset}"`);
    expect(overlayPreload).toContain(`"${OVERLAY_IPC.reset}"`);
    expect(CHROME_IPC.reset).toBe("suite:shell:reset");
    expect(OVERLAY_IPC.reset).toBe("suite:overlay:reset");
  });

  it("passes reset state and the action to the shared surface", () => {
    for (const renderer of [chrome, overlay]) {
      expect(renderer).toContain("resetBusy,");
      expect(renderer).toContain("resetNotice,");
      expect(renderer).toContain("onReset:");
      expect(renderer).toContain(".reset()");
    }
  });

  it("sets a failure sentence and leaves the surface open", () => {
    expect(chrome).toContain("setResetNotice(result.message)");
    expect(overlay).toContain("if (result.ok) return;");
    expect(overlay).toContain("setResetNotice(result.message)");
  });

  it("closes miniapp views without finishing the overlay that owns Settings", () => {
    const method = windowSource.slice(
      windowSource.indexOf("closeAllMiniappViews"),
      windowSource.indexOf("async newTab"),
    );
    expect(method).toContain("this.#syncViewVisibility()");
    expect(method).not.toContain("activateTab");
    expect(method).not.toContain("#finishOverlay");
  });

  it("stops the superapp when the old tree cannot be put back", () => {
    expect(main).toContain('error.code === "recovery-needed"');
    expect(main).toContain("app.exit(1)");
    expect(main).toContain("cleanupPending");
  });
});
