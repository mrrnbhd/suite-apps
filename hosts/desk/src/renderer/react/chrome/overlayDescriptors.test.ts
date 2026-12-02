import { describe, expect, it } from "vitest";
import type { ShellState } from "../../../shared.js";
import { relayForOverlay, settingsDescriptor, syncDescriptor } from "./overlayDescriptors.js";

/**
 * The full surfaces receive display rows only. These builders are the one place the
 * chrome's snapshot becomes a descriptor, so this test proves the document, path and
 * callback boundary without an Electron window.
 */
const state: ShellState = {
  tabs: [],
  activeTabId: null,
  surface: "pack",
  firstRun: false,
  screens: [],
  screenList: [{ id: "desk-home", name: "Home", home: true, open: false, readable: true }],
  homeScreenId: "desk-home",
  screenManagerNote: null,
  packs: [
    {
      id: "canvas",
      name: "Canvas",
      version: "1.0.0",
      description: "Draw things.",
      entry: "index.html",
      capabilities: ["documents"],
      source: "installed",
      publisher: { id: "suite", fingerprint: "aa:bb" },
    },
  ],
  catalogue: [],
  catalogueSource: "The local catalogue directory is in use.",
  installedVersions: [],
  theme: {
    preset: "suite",
    mode: "dark",
    source: "system",
    density: "cozy",
    values: {},
    scale: {},
  },
  themeChoices: [{ id: "suite", name: "Suite" }],
  notice: null,
  reminderStatus: null,
  relay: {
    state: "on",
    on: true,
    address: "127.0.0.1:41100",
    fingerprint: "aa:bb",
    code: "suite://relay?x=1",
    consoleUrl: "http://127.0.0.1:41100/",
    restartCount: 2,
    lastError: "The worker exited.",
  },
  overlayAvailable: true,
  packMenu: null,
};

describe("the full-surface descriptors", () => {
  it("maps Settings to the theme, palette, Screen and library rows", () => {
    const descriptor = settingsDescriptor(state, "home");

    expect(descriptor.kind).toBe("settings");
    expect(descriptor.trigger).toBe("settings");
    expect(descriptor.payload.section).toBe("home");
    expect(descriptor.payload.theme).toEqual({
      preset: "suite",
      mode: "dark",
      source: "system",
      density: "cozy",
    });
    expect(descriptor.payload.themeChoices).toEqual([{ id: "suite", name: "Suite" }]);
    expect(descriptor.payload.screens.map((screen) => screen.name)).toEqual(["Home"]);
    expect(descriptor.payload.library.packs.map((pack) => pack.name)).toEqual(["Canvas"]);
    expect(descriptor.payload.library.cataloguePresent).toBe(false);
  });

  it("carries no callback or path in the Settings payload", () => {
    const payload = settingsDescriptor(state, "appearance").payload;
    expect(JSON.stringify(payload)).not.toContain("function");
    expect(JSON.stringify(payload)).not.toContain("/documents");
    expect(Object.keys(payload.library)).toEqual([
      "packs",
      "catalogue",
      "cataloguePresent",
      "catalogueSource",
    ]);
  });

  it("keeps only the relay fields the panel prints", () => {
    const descriptor = syncDescriptor(state.relay);
    expect(descriptor.kind).toBe("sync");
    expect(descriptor.payload.relay).toEqual(relayForOverlay(state.relay));
    expect(descriptor.payload.relay).not.toHaveProperty("consoleUrl");
  });
});
