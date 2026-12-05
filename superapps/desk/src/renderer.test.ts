import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { highestCatalogueEntries, highestTrustedUpdate } from "./renderer/catalogueReducer.js";

const here = dirname(fileURLToPath(import.meta.url));
const chromeDir = join(here, "renderer", "react", "chrome");
const sharedChromeDir = join(here, "..", "..", "..", "packages", "ui", "src", "chrome");
const read = (path: string): string => readFileSync(path, "utf8");
const appSource = read(join(chromeDir, "App.tsx"));
const screenSource = read(join(sharedChromeDir, "ScreensSurface.tsx"));
const commandSource = read(join(sharedChromeDir, "CommandSurface.tsx"));
const settingsSource = read(join(sharedChromeDir, "MiniappSettings.tsx"));
const librarySource = read(join(sharedChromeDir, "MiniappLibrary.tsx"));
const appShelfSource = read(join(sharedChromeDir, "AppShelf.tsx"));
const pageSource = read(join(here, "renderer", "react", "chrome.tsx"));
const pageHtml = read(join(here, "renderer", "index.html"));
const shellCss = read(join(here, "renderer", "shell.css"));
const islandCss = read(join(here, "renderer", "react", "chrome.css"));
const sharedCss = read(join(sharedChromeDir, "chrome.css"));

/**
 * The page is one React tree, and these checks are about its wiring.
 *
 * They read the sources because the page cannot run in a Node test: every surface's
 * markup is proved by its own render test in `@suite/ui`, and these assert that Desk
 * composes the shared surfaces and wires them to the superapp's actions. Desk owns the
 * snapshot and the bridge; the surfaces live once in the package.
 */
describe("the Home composition", () => {
  it("hands the desk.apps widget body to the launcher shelf", () => {
    // Home draws the shelf; Settings keeps the full library, and MiniappHomeGrid stays
    // the card grid the Settings/Home work owns.
    expect(appSource).toContain('widget.registryId === "desk.apps"');
    expect(appSource).toContain("<AppShelf");
    expect(appSource).not.toContain("<MiniappHomeGrid");
    expect(appSource).toContain("<MiniappLibrary");
    expect(appShelfSource).toContain("Apps shelf");
    expect(appSource).not.toContain("function renderAppsWidget");
    expect(screenSource).toContain("renderSuperappWidget");
  });

  it("keeps the whole catalogue's presence separate from the uninstalled rows", () => {
    // The rows are filtered to ids that are not installed, so an empty list does not mean
    // an empty catalogue. The library keeps the sentence that follows the source it read.
    expect(appSource).toContain("catalogue: toCatalogueRows(state)");
    expect(appSource).toContain("cataloguePresent: state.catalogue.length > 0");
  });

  it("reduces catalogue entries by id to the highest version and skips installed ids", () => {
    const entries = [
      { id: "canvas", version: "0.9.0" },
      { id: "planner", version: "0.10.0" },
      { id: "planner", version: "0.2.0" },
      { id: "planner", version: "0.9.0" },
      { id: "budget", version: "0.2.0" },
      { id: "budget", version: "0.10.0" },
    ];
    const reduced = highestCatalogueEntries(entries, new Set(["canvas"]));
    expect(reduced).toEqual([
      { id: "planner", version: "0.10.0" },
      { id: "budget", version: "0.10.0" },
    ]);
  });

  it("picks the highest trusted update strictly newer than the installed version", () => {
    const catalogue = [
      { id: "canvas", version: "0.11.0", trusted: false, platform: { state: "available" } },
      { id: "canvas", version: "0.2.0", trusted: true, platform: { state: "available" } },
      { id: "canvas", version: "0.10.0", trusted: true, platform: { state: "available" } },
      { id: "canvas", version: "0.9.0", trusted: true, platform: { state: "available" } },
    ];
    expect(highestTrustedUpdate(catalogue, { id: "canvas", version: "0.9.0" })).toEqual({
      id: "canvas",
      version: "0.10.0",
      trusted: true,
      platform: { state: "available" },
    });
    expect(highestTrustedUpdate(catalogue, { id: "canvas", version: "0.10.0" })).toBeUndefined();
    expect(highestTrustedUpdate(catalogue, { id: "planner", version: "0.1.0" })).toBeUndefined();
  });

  it("skips unavailable updates and selects the highest compatible update", () => {
    const catalogue = [
      { id: "canvas", version: "1.2.0", trusted: true, platform: { state: "unavailable" } },
      { id: "canvas", version: "1.1.0", trusted: true, platform: { state: "available" } },
    ];
    expect(highestTrustedUpdate(catalogue, { id: "canvas", version: "1.0.0" })).toEqual({
      id: "canvas",
      version: "1.1.0",
      trusted: true,
      platform: { state: "available" },
    });
  });

  it("draws the Screens manager and calls the superapp actions it names", () => {
    expect(appSource).toContain("<ScreensSurface");
    expect(screenSource).toContain("function ScreensPanel");
    for (const action of [
      "createScreen",
      "renameScreen",
      "duplicateScreen",
      "deleteScreen",
      "setHomeScreen",
      "openScreen",
      "exportScreen",
      "importScreen",
    ]) {
      expect(appSource).toContain(`api.${action}`);
    }
    expect(screenSource).not.toContain("screens.json");
  });

  it("draws Settings over the same catalogue and calls the superapp's theme and Home actions", () => {
    expect(appSource).toContain("<MiniappSettings");
    expect(appSource).toContain("api.setTheme");
    expect(appSource).toContain("api.setHomeScreen");
    expect(settingsSource).toContain("<MiniappLibrary");
    expect(screenSource).not.toContain("localStorage");
  });

  it("draws a row in document order and gives its children a removal control", () => {
    expect(screenSource).toContain("function RowTile");
    expect(screenSource).toContain("widget-row-track");
    expect(screenSource).toContain("--row-weight");
    expect(screenSource).toContain('entry.kind === "row"');
    expect(screenSource).toContain("embedded");
  });

  it("places tiles on the four-cell grid and folds drag, resize and remove into edit mode", () => {
    // The grid and the size classes are the shared chrome's; Desk imports the sheet.
    expect(sharedCss).toContain("repeat(4, minmax(0, 1fr))");
    expect(screenSource).toContain("function tileStyle");
    expect(screenSource).toContain("narrow || entry.x === undefined");
    expect(screenSource).toContain("gridColumn");
    expect(screenSource).toContain("const beginDrag");
    expect(screenSource).toContain("const beginResize");
    expect(appSource).toContain("api.placeWidget");
    expect(screenSource).toContain("drop-marker");
    expect(screenSource).toContain("widget-footprint");
    expect(screenSource).toContain("const requestRemove");
    expect(screenSource).toContain("Undo");
    expect(screenSource).toContain("matchesWidgetQuery");
  });

  it("draws the Command Surface and calls the superapp actions it names", () => {
    expect(appSource).toContain("<CommandSurface");
    expect(commandSource).toContain("function CommandSurfaceView");
    expect(commandSource).toContain("const invokeSelected");
    expect(commandSource).not.toContain("command-recents.json");
    for (const action of [
      "commandList",
      "commandInvoke",
      "commandItems",
      "commandCapture",
      "commandOpen",
      "commandSearch",
      "commandOpenLink",
      "commandClearRecents",
    ]) {
      expect(appSource).toContain(`api.${action}`);
    }
  });

  it("keeps document state out of the renderer", () => {
    for (const source of [
      appSource,
      screenSource,
      commandSource,
      settingsSource,
      librarySource,
      appShelfSource,
    ]) {
      expect(source).not.toContain("localStorage");
      expect(source).not.toContain("sessionStorage");
      expect(source).not.toContain("indexedDB");
    }
  });
});

describe("the page's shell", () => {
  it("mounts the one React root from the page's own script", () => {
    expect(pageHtml).toContain('<div id="root"></div>');
    expect(pageHtml).toContain('src="chrome.js"');
    expect(pageHtml).toContain('href="chrome.css"');
    expect(pageHtml).toContain('href="shell.css"');
    expect(pageHtml).not.toContain("shell.js");
    expect(shellCss).toContain("#root {");
    expect(pageSource).toContain("createRoot(container)");
    expect(pageSource).toContain("suiteShell");
  });

  it("resets the browser's control defaults below the utilities", () => {
    // The page's Tailwind sheet deliberately skips preflight, which is unlayered here and
    // would reset the page's own styles. Without this reset a tab button draws with the UA
    // bevel (`border: 2px outset`) and the brand lockup is underlined, which is how the bar
    // looked outside Storybook. Notes the layer order too: `base` must sit under
    // `utilities` so a component's own `border`/`bg-*`/`px-*` still win.
    expect(islandCss).toContain("@layer theme, base, components, legacy, utilities;");
    expect(islandCss).not.toContain('@import "tailwindcss/preflight.css"');
    // The chrome's own rules live once, in the package, and the page imports them.
    expect(islandCss).toContain('@import "@suite/ui/chrome.css";');
    expect(sharedCss).toContain(".screen {");

    const base = islandCss.slice(islandCss.indexOf("@layer base {"));
    expect(base).toContain("button, input, select, textarea");
    expect(base).toMatch(/border:\s*0;/);
    expect(base).toMatch(/text-decoration:\s*none;/);
  });
});

describe("the chrome's keyboard", () => {
  it("opens a new Home tab on Mod+T, which used to throw", () => {
    // `openHome` was the `#open-home` element, not a function, so the shortcut raised
    // `ReferenceError: openHome is not defined`. It has to call the handler the launcher
    // button uses.
    const handler = appSource.slice(appSource.indexOf('event.key.toLowerCase() === "t"'));
    expect(handler.slice(0, 220)).toContain("openHomeTab()");
    expect(handler.slice(0, 220)).not.toMatch(/openHome\(\)/);
  });

  it("keeps Mod+K on the Command Surface and Escape on the top surface", () => {
    expect(appSource).toContain('event.key.toLowerCase() === "k"');
    expect(appSource).toContain("openCommands()");
    expect(appSource).toContain('event.key === "Escape" && settingsOpen');
    expect(appSource).toContain('event.key === "Escape" && commandOpen');
  });

  it("keeps a tile across a rebuild so a run of keys stays on it", () => {
    // The vanilla renderer destroyed every tile on each paint and restored focus by
    // registry id. React reconciles keyed tiles instead, so the focused tile is the same
    // node and a run of ↑ ↑ → Delete works without reaching for the mouse.
    expect(screenSource).toContain("FragmentWithGap");
    expect(screenSource).toContain("key={key}");
    expect(screenSource).toContain("event.target !== event.currentTarget");
  });
});

describe("the chrome's height", () => {
  it("reports the measured bar height instead of assuming 44px", () => {
    // The bar is one row on a Screen and two when a miniapp published material, and both
    // rows follow density, so the main process has to be told what the bar really is.
    expect(appSource).toContain("getBoundingClientRect().height");
    expect(appSource).toContain("api.chromeHeight(height)");
    expect(appSource).toContain("new ResizeObserver(report)");
  });

  it("does not send the same height twice", () => {
    expect(appSource).toContain("height === reportedHeight.current");
  });
});

describe("the overlay page", () => {
  it("is a second page with its own root and bundle", () => {
    const overlayHtml = read(join(here, "renderer", "overlay.html"));
    expect(overlayHtml).toContain('<div id="root"></div>');
    expect(overlayHtml).toContain('src="overlay.js"');
    expect(overlayHtml).toContain('href="overlay.css"');
    expect(overlayHtml).not.toContain("chrome.js");
  });

  it("mounts one root from a descriptor and draws the shared picker", () => {
    const overlaySource = read(join(here, "renderer", "react", "overlay.tsx"));
    const overlayApp = read(join(here, "renderer", "react", "overlay", "OverlayApp.tsx"));
    expect(overlaySource).toContain("createRoot(container)");
    expect(overlaySource).toContain("suiteOverlay");
    expect(overlayApp).toContain("<NewTabPicker");
    expect(overlayApp).toContain("<MiniappSettings");
    expect(overlayApp).toContain("<SyncPanel");
    expect(overlayApp).toContain("<CommandSurface");
    expect(overlayApp).toContain("overlay-scrim");
    expect(overlayApp).toContain("api.closed");
    expect(overlayApp).toContain("api.action");
    expect(overlayApp).toContain("api.command");
  });

  it("keeps the bar's inline popovers until the overlay page has loaded", () => {
    // A failed or still-loading overlay page must not take a menu it cannot draw: the
    // bar falls back to the popovers it already owns.
    expect(appSource).toContain("state.overlayAvailable ? { onOverlay: requestOverlay } : {}");
  });

  it("stages the overlay page and its own preload", () => {
    const stage = read(join(here, "..", "scripts", "stage.mjs"));
    expect(stage).toContain('"overlay.cjs"');
    expect(stage).toContain('"preload"');
  });
});
