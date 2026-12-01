import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ScreenSummaryView, ShellState, ThemeView } from "../../../shared.js";
import type { ChromeActions } from "./bridge.js";
import { SettingsSurface, settingsSections } from "./SettingsSurface.js";

const theme: ThemeView = {
  preset: "suite",
  mode: "dark",
  source: "system",
  density: "cozy",
  values: {},
  scale: {},
};

const screen = (overrides: Partial<ScreenSummaryView> = {}): ScreenSummaryView => ({
  id: "desk-home",
  name: "Home",
  home: true,
  open: false,
  readable: true,
  ...overrides,
});

function shellState(overrides: Partial<ShellState> = {}): ShellState {
  return {
    tabs: [],
    activeTabId: null,
    surface: "launcher",
    firstRun: false,
    screens: [],
    screenList: [screen()],
    homeScreenId: "desk-home",
    screenManagerNote: null,
    packs: [],
    catalogue: [],
    catalogueSource: "The local catalogue directory is in use.",
    installedVersions: [],
    theme,
    themeChoices: [
      { id: "suite", name: "Suite" },
      { id: "slate", name: "Slate" },
    ],
    notice: null,
    reminderStatus: null,
    relay: {
      state: "off",
      on: false,
      address: null,
      fingerprint: null,
      code: null,
      consoleUrl: null,
      restartCount: 0,
      lastError: null,
    },
    packMenu: null,
    ...overrides,
  } as ShellState;
}

function actions(): ChromeActions {
  return {
    api: {} as ChromeActions["api"],
    run: vi.fn(),
    runAction: vi.fn(),
    runRelay: vi.fn(),
    notify: vi.fn(),
  };
}

function markup(overrides: {
  state?: ShellState;
  open?: boolean;
  section?: (typeof settingsSections)[number];
  query?: string;
}): string {
  return renderToStaticMarkup(
    createElement(SettingsSurface, {
      view: {
        state: overrides.state ?? shellState(),
        open: overrides.open ?? true,
        section: overrides.section ?? "appearance",
        query: overrides.query ?? "",
      },
      actions: actions(),
      onSection: vi.fn(),
      onClose: vi.fn(),
      onQuery: vi.fn(),
    }),
  );
}

describe("the Settings surface", () => {
  it("keeps the dialog's ids, roles and labels", () => {
    const html = markup({});
    for (const fragment of [
      'id="settings-surface"',
      'class="command-surface settings-surface"',
      'role="dialog"',
      'aria-modal="true"',
      'aria-labelledby="settings-title"',
      'id="settings-title"',
      "Host settings",
      "Close settings",
      'id="settings-nav"',
      'aria-label="Settings sections"',
      'data-section="appearance"',
      'data-section="home"',
      'data-section="packs"',
      'id="settings-appearance"',
      'id="settings-home"',
      'id="settings-packs"',
    ]) {
      expect(html).toContain(fragment);
    }
    expect(settingsSections).toEqual(["appearance", "home", "packs"]);
  });

  it("draws the three appearance choice groups from the resolved theme", () => {
    const html = markup({});
    expect(html).toContain("Palette");
    expect(html).toContain("Brightness");
    expect(html).toContain("Density");
    for (const label of [
      "Suite",
      "Slate",
      "Light",
      "Dark",
      "Follow the system",
      "Compact",
      "Cozy",
      "Comfortable",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('class="action settings-choice is-selected"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(
      "The host applies this to every open app. A pack installed later opens in the same choice.",
    );
  });

  it("marks the current section and hides the other two", () => {
    const appearance = markup({ section: "appearance" });
    expect(appearance).toMatch(/id="settings-home"[^>]*hidden/u);
    expect(appearance).toMatch(/id="settings-packs"[^>]*hidden/u);
    expect(appearance).not.toMatch(/id="settings-appearance"[^>]*hidden/u);

    const home = markup({ section: "home" });
    expect(home).toMatch(/id="settings-appearance"[^>]*hidden/u);
    expect(home).not.toMatch(/id="settings-home"[^>]*hidden/u);
  });

  it("lists every Screen with its badges and actions", () => {
    const html = markup({
      section: "home",
      state: shellState({
        screenList: [
          screen(),
          screen({ id: "focus", name: "Focus", home: false, open: true }),
          screen({ id: "lost", name: "Lost", home: false, readable: false }),
        ],
      }),
    });
    expect(html).toContain("Home is a role, not a fixed tab.");
    expect(html).toContain("This is Home");
    expect(html).toContain("Set as Home");
    expect(html).toContain("Unavailable");
    expect(html).toContain("Open");
    expect(html).toContain('aria-label="Make Focus the Home Screen"');
    expect(html).toContain('aria-label="Open Lost"');
    expect(html).toMatch(/disabled=""[^>]*aria-label="Make Lost the Home Screen"/u);
  });

  it("says so when the device has no Screens", () => {
    const html = markup({ section: "home", state: shellState({ screenList: [] }) });
    expect(html).toContain("No Screens on this device.");
  });

  it("draws the same pack library in Packs", () => {
    const html = markup({ section: "packs" });
    expect(html).toContain('id="settings-apps"');
    expect(html).toContain("apps-widget");
    expect(html).toContain("Add pack…");
    expect(html).toContain("The local catalogue directory is in use.");
  });

  it("is hidden when it is closed", () => {
    expect(markup({ open: false })).toMatch(/id="settings-surface"[^>]*hidden/u);
    expect(markup({ open: true })).not.toMatch(/id="settings-surface"[^>]*hidden/u);
  });
});
