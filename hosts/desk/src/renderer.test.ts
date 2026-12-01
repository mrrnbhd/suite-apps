import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { highestCatalogueEntries, highestTrustedUpdate } from "./renderer/catalogueReducer.js";

const here = dirname(fileURLToPath(import.meta.url));
const shell = readFileSync(join(here, "renderer", "shell.js"), "utf8");
const shellCss = readFileSync(join(here, "renderer", "shell.css"), "utf8");
const islandCss = readFileSync(join(here, "renderer", "react", "tab-bar.css"), "utf8");

/**
 * The chrome page cannot run in a Node test, so these checks read it.
 *
 * They are about wiring, not behaviour: the composition's host widget must still be
 * the installed-pack grid with its catalogue and Add pack actions, and the page must
 * stay a read-only view rather than a second copy of the document.
 */
describe("the Home composition", () => {
  it("hands the desk.apps widget body to the mounted pack library", () => {
    // The library is a React surface now; the tile still routes desk.apps to it rather
    // than drawing a second pack grid of its own.
    expect(shell).toContain('widget.registryId === "desk.apps"');
    expect(shell).toContain("mountLibraryAt(body)");
    expect(shell).not.toContain("function renderAppsWidget");
    expect(shell).not.toContain("function installedCard");
    expect(shell).not.toContain("function catalogueCard");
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

  it("draws the Screens manager and calls the host actions it names", () => {
    expect(shell).toContain("function renderScreensPanel");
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
      expect(shell).toContain(`api.${action}`);
    }
    expect(shell).not.toContain("screens.json");
  });

  it("draws Settings over the same catalogue and calls the host's theme and Home actions", () => {
    expect(shell).toContain("function renderSettings");
    expect(shell).toContain("mountLibraryAt(elements.settingsApps)");
    expect(shell).toContain("api.setTheme");
    expect(shell).toContain("api.setHomeScreen");
    expect(shell).toContain('settingsSection = "appearance"');
    expect(shell).not.toContain("localStorage");
  });

  it("draws a row in document order and gives its children a removal control", () => {
    expect(shell).toContain("function rowTile");
    expect(shell).toContain("widget-row-track");
    expect(shell).toContain("--row-weight");
    expect(shell).toContain('entry.kind === "row"');
    expect(shell).toContain("rowTile(entry, view.narrow)");
    expect(shell).toContain("editControls(widget, index, total, embedded, tile)");
  });

  it("places tiles on the four-cell grid and folds drag, resize and remove into edit mode", () => {
    expect(shellCss).toContain("repeat(4, minmax(0, 1fr))");
    expect(shell).toContain("function placeTile");
    expect(shell).toContain("if (narrow || entry.x === undefined");
    expect(shell).toContain("gridColumn");
    expect(shell).toContain("function beginDrag");
    expect(shell).toContain("function beginResize");
    expect(shell).toContain("api.placeWidget");
    expect(shell).toContain("drop-marker");
    expect(shell).toContain("widget-size-select");
    expect(shell).toContain("function requestRemove");
    expect(shell).toContain('button.textContent = "Remove?"');
    expect(shell).toContain("matchesWidgetQuery(choice)");
  });

  it("draws the Command Surface and calls the host actions it names", () => {
    expect(shell).toContain("function renderCommandSurface");
    expect(shell).toContain("function invokeSelectedCommand");
    expect(shell).toContain("function refreshCommandSurface");
    expect(shell).not.toContain("command-recents.json");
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
      expect(shell).toContain(`api.${action}`);
    }
  });

  it("keeps document state out of the renderer", () => {
    expect(shell).not.toContain("localStorage");
    expect(shell).not.toContain("sessionStorage");
    expect(shell).not.toContain("indexedDB");
  });
});

describe("the tab strip island", () => {
  it("resets the browser's control defaults below the utilities", () => {
    // The island deliberately skips Tailwind's preflight, which is unlayered here and would
    // also reset the legacy chrome. Without this reset a tab button draws with the UA bevel
    // (`border: 2px outset`) and the brand lockup is underlined, which is how the bar looked
    // outside Storybook. Notes the layer order too: `base` must sit under `utilities` so a
    // component's own `border`/`bg-*`/`px-*` still win.
    expect(islandCss).toContain("@layer theme, base, components, legacy, utilities;");
    expect(islandCss).not.toContain('@import "tailwindcss/preflight.css"');

    const base = islandCss.slice(islandCss.indexOf("@layer base {"));
    expect(base).toContain("button, input, select, textarea");
    expect(base).toMatch(/border:\s*0;/);
    expect(base).toMatch(/text-decoration:\s*none;/);
  });
});

describe("the chrome's keyboard", () => {
  it("opens a new Home tab on Mod+T, which used to throw", () => {
    // `openHome` is the `#open-home` element, not a function, so the shortcut raised
    // `ReferenceError: openHome is not defined` and did nothing. It has to call the
    // handler the launcher button uses.
    const handler = shell.slice(shell.indexOf('event.key.toLowerCase() === "t"'));
    expect(handler.slice(0, 220)).toContain("openHomeTab()");
    expect(handler.slice(0, 220)).not.toMatch(/openHome\(\)/);
  });

  it("gives focus back after a widget edit rebuilds the tree", () => {
    // `renderWidgets` replaces every tile, so the focused element was destroyed and the
    // next keypress went to the body. The renderer records the focused tile's registry id
    // and restores it.
    const render = shell.slice(
      shell.indexOf("function renderWidgets"),
      shell.indexOf("function renderChoices"),
    );
    expect(render).toContain("focusedRegistryId");
    expect(render).toContain("restored?.focus()");
  });
});

describe("the chrome's height", () => {
  it("reports the measured bar height instead of assuming 44px", () => {
    // The bar is one row on a Screen and two when a pack published material, and both
    // rows follow density, so the main process has to be told what the bar really is.
    const report = shell.slice(
      shell.indexOf("function reportChromeHeight"),
      shell.indexOf("function updateHostBar"),
    );
    expect(report).toContain("getBoundingClientRect().height");
    expect(report).toContain("api.chromeHeight(height)");
    expect(shell).toContain("new ResizeObserver(reportChromeHeight)");
  });

  it("does not send the same height twice", () => {
    const report = shell.slice(
      shell.indexOf("function reportChromeHeight"),
      shell.indexOf("function updateHostBar"),
    );
    expect(report).toContain("height === reportedChromeHeight");
  });
});
