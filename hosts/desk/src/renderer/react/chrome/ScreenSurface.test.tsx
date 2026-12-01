import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  ScreenRowView,
  ScreenSummaryView,
  ScreenView,
  ScreenWidgetView,
  ShellState,
} from "../../../shared.js";
import type { ChromeActions } from "./bridge.js";
import { ScreenSurface, ScreensPanel, type WidgetContext, WidgetTile } from "./ScreenSurface.js";

const widget = (overrides: Partial<ScreenWidgetView> = {}): ScreenWidgetView => ({
  kind: "widget",
  registryId: "desk.apps",
  size: "2x1",
  x: 0,
  y: 0,
  w: 2,
  h: 1,
  source: "host",
  title: "Apps",
  appId: null,
  appName: null,
  note: null,
  fields: [],
  settings: [],
  unknownSettings: [],
  issues: [],
  ...overrides,
});

/** A row child carries no grid coordinates of its own. */
const rowChild = (overrides: Partial<ScreenWidgetView> = {}): ScreenWidgetView => ({
  kind: "widget",
  registryId: "child",
  size: "1x1",
  source: "app",
  title: "Child",
  appId: null,
  appName: null,
  note: null,
  fields: [],
  settings: [],
  unknownSettings: [],
  issues: [],
  ...overrides,
});

const row = (): ScreenRowView => ({
  kind: "row",
  size: "full",
  x: 0,
  y: 1,
  w: 4,
  h: 1,
  layout: "row",
  mode: "wrap",
  items: [
    {
      weight: 2,
      widget: rowChild({
        registryId: "planner.quick-task",
        title: "Quick task",
        appId: "planner",
        appName: "Planner",
      }),
    },
    {
      weight: 1,
      widget: rowChild({
        registryId: "budget.saved-views",
        title: "Saved views",
        appId: "budget",
        appName: "Budget",
      }),
    },
  ],
});

const screenView = (overrides: Partial<ScreenView> = {}): ScreenView => ({
  id: "desk-home",
  name: "Home",
  available: true,
  narrow: false,
  widgets: [],
  choices: [],
  ...overrides,
});

const summary = (overrides: Partial<ScreenSummaryView> = {}): ScreenSummaryView => ({
  id: "desk-home",
  name: "Home",
  home: true,
  open: true,
  readable: true,
  ...overrides,
});

function shellState(overrides: Partial<ShellState> = {}): ShellState {
  return {
    tabs: [{ kind: "screen", id: "tab-home", screenId: "desk-home", title: "Home" }],
    activeTabId: "tab-home",
    surface: "screen",
    firstRun: false,
    screens: [screenView()],
    screenList: [summary()],
    homeScreenId: "desk-home",
    screenManagerNote: null,
    packs: [],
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
    themeChoices: [],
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

function render(state: ShellState): string {
  return renderToStaticMarkup(
    createElement(ScreenSurface, {
      view: { state, query: "", searchFocus: 0, compose: 0 },
      actions: actions(),
      onQuery: vi.fn(),
    }),
  );
}

function context(overrides: Partial<WidgetContext> = {}): WidgetContext {
  return {
    state: shellState(),
    query: "",
    onQuery: vi.fn(),
    actions: actions(),
    editing: false,
    narrow: false,
    searchFocus: 0,
    pendingRemove: null,
    requestRemove: vi.fn(),
    beginDrag: vi.fn(),
    beginResize: vi.fn(),
    ...overrides,
  };
}

describe("the Screen composition", () => {
  it("keeps the header, the Screen name and its two toggles", () => {
    const html = render(shellState());
    for (const fragment of [
      'id="screen"',
      'class="screen"',
      'aria-label="Screen"',
      'class="screen-title"',
      "Screen",
      'id="screen-name"',
      "Home",
      'id="screens-toggle"',
      'aria-expanded="false"',
      "Screens",
      'id="edit-toggle"',
      'aria-pressed="false"',
      "Edit",
    ]) {
      expect(html).toContain(fragment);
    }
  });

  it("is hidden unless a Screen tab is the active surface", () => {
    expect(render(shellState({ surface: "launcher", activeTabId: null }))).toMatch(
      /id="screen"[^>]*hidden/u,
    );
    expect(render(shellState({ firstRun: true }))).toMatch(/id="screen"[^>]*hidden/u);
    expect(render(shellState())).not.toMatch(/id="screen"[^>]*hidden/u);
  });

  it("offers the empty Home its two starts and nothing when no pack exists", () => {
    const html = render(shellState());
    expect(html).toContain('class="home-empty"');
    expect(html).toContain('aria-label="Empty Home"');
    expect(html).toContain("A clean start.");
    expect(html).toContain(
      "No apps are installed yet. Add one, then make a document or add a widget.",
    );
    expect(html).toContain("Install from a file…");
    expect(html).toContain("Choose an app");
  });

  it("opens the first installed app, preferring Canvas, from an empty Home", () => {
    const pack = {
      id: "canvas",
      name: "Canvas",
      version: "1.0.0",
      description: null,
      entry: "index.html",
      capabilities: [],
      source: "installed" as const,
      publisher: null,
    };
    const html = render(shellState({ packs: [pack] }));
    expect(html).toContain("Open Canvas");
    expect(html).toContain("Create a document");
    expect(html).toContain(
      "Your apps are installed. Open one to make a document, or add a new widget.",
    );
  });

  it("says a non-Home Screen has no widgets until Edit", () => {
    const html = render(
      shellState({
        screens: [screenView({ id: "focus", name: "Focus" })],
        screenList: [summary(), summary({ id: "focus", name: "Focus", home: false })],
        tabs: [{ kind: "screen", id: "tab-focus", screenId: "focus", title: "Focus" }],
        activeTabId: "tab-focus",
      }),
    );
    expect(html).toContain("This Screen has no widgets. Choose Edit to add one.");
  });

  it("keeps the notice and the reminder status, hidden when quiet", () => {
    const quiet = render(shellState());
    expect(quiet).toMatch(/id="notice"[^>]*hidden/u);
    expect(quiet).toMatch(/id="reminder-status"[^>]*hidden/u);

    const loud = render(
      shellState({ notice: "The pack was refused.", reminderStatus: "Reminders are denied." }),
    );
    expect(loud).toContain("The pack was refused.");
    expect(loud).toContain("Reminders are denied.");
  });

  it("draws a tile with its size, source and grid placement", () => {
    const html = render(shellState({ screens: [screenView({ widgets: [widget()] })] }));
    for (const fragment of [
      'class="widget widget-2x1 widget-host"',
      'data-registry-id="desk.apps"',
      'role="group"',
      'aria-label="Apps, 2 × 1"',
      'class="widget-title"',
      "Suite Desk",
      'class="widget-size"',
      "2 × 1",
      "grid-column:1 / span 2",
      "grid-row:1 / span 1",
    ]) {
      expect(html).toContain(fragment);
    }
  });

  it("lets the grid flow on a narrow window instead of placing tiles", () => {
    const html = render(
      shellState({ screens: [screenView({ narrow: true, widgets: [widget()] })] }),
    );
    expect(html).toContain('data-narrow="true"');
    expect(html).not.toContain("grid-column:");
  });

  it("draws the pack library inside the desk.apps body", () => {
    const html = render(shellState({ screens: [screenView({ widgets: [widget()] })] }));
    expect(html).toContain('class="widget-body apps-widget"');
    expect(html).toContain("Search packs…");
    expect(html).toContain("Add pack…");
  });

  it("draws an app widget's declared fields, settings, unknown settings and issues", () => {
    const html = render(
      shellState({
        screens: [
          screenView({
            widgets: [
              widget({
                registryId: "planner.today",
                source: "app",
                title: "Today",
                appId: "planner",
                appName: "Planner",
                note: "Captures arrive in a later slice.",
                fields: [{ id: "title", label: "Title", type: "text", required: true }],
                settings: [{ id: "scope", label: "Scope", value: "" }],
                unknownSettings: ["legacy"],
                issues: ["Title is required"],
              }),
            ],
          }),
        ],
      }),
    );
    expect(html).toContain("From Planner");
    expect(html).toContain("Title");
    expect(html).toContain("required");
    expect(html).toContain("Scope: not set");
    expect(html).toContain("Saved settings this widget does not declare: legacy.");
    expect(html).toMatch(/Check this widget.{0,8}s settings: Title is required\./u);
    expect(html).toContain("Captures arrive in a later slice.");
  });

  it("draws an unknown widget as a named placeholder and keeps its settings", () => {
    const html = render(
      shellState({
        screens: [
          screenView({
            widgets: [
              widget({
                registryId: "gone.widget",
                source: "unknown",
                title: "Gone",
                note: "This build cannot resolve gone.widget.",
                unknownSettings: ["a", "b"],
              }),
            ],
          }),
        ],
      }),
    );
    expect(html).toContain("unknown");
    expect(html).toContain("This build cannot resolve gone.widget.");
    expect(html).toContain("Saved settings kept with it: a, b.");
  });

  it("draws a row in document order with each child's share", () => {
    const html = render(shellState({ screens: [screenView({ widgets: [row()] })] }));
    for (const fragment of [
      'class="widget-row widget-full"',
      'data-layout="row"',
      'data-mode="wrap"',
      'aria-label="Row of 2 widgets"',
      'class="widget-row-track"',
      "--row-weight:2",
      "--row-weight:1",
      'class="widget widget-1x1 widget-app widget-row-item"',
      "Quick task",
      "Saved views",
    ]) {
      expect(html).toContain(fragment);
    }
    expect(html.indexOf("Quick task")).toBeLessThan(html.indexOf("Saved views"));
  });

  it("keeps a tab for a Screen this build does not have", () => {
    const html = render(
      shellState({
        screens: [],
        tabs: [{ kind: "screen", id: "tab-lost", screenId: "lost", title: "Lost" }],
        activeTabId: "tab-lost",
      }),
    );
    expect(html).toContain("Unavailable screen");
    expect(html).toContain(
      "Lost is not a screen this build has. The tab is kept so you can close it.",
    );
    expect(html).toMatch(/id="edit-toggle"[^>]*hidden/u);
    expect(html).toMatch(/id="screens-toggle"[^>]*hidden/u);
  });
});

describe("the Screens manager", () => {
  function panel(state: ShellState, managing: boolean): string {
    return renderToStaticMarkup(
      createElement(ScreensPanel, {
        state,
        managing,
        newName: "",
        setName: vi.fn(),
        newNameInput: { current: null },
        actions: actions(),
        create: vi.fn(),
      }),
    );
  }

  it("keeps its panel, create row and import action", () => {
    const html = panel(shellState(), true);
    for (const fragment of [
      'id="screens-panel"',
      'class="screens-panel"',
      'aria-label="Screens"',
      'id="screens-list"',
      'class="screens-list"',
      'class="screen-create"',
      'for="screen-new-name"',
      "New Screen name",
      'id="screen-new-name"',
      'id="create-screen"',
      "Create Screen",
      'id="import-screen"',
      "Import .screen…",
    ]) {
      expect(html).toContain(fragment);
    }
    expect(panel(shellState(), false)).toMatch(/id="screens-panel"[^>]*hidden/u);
  });

  it("lists every Screen with its badges and named actions", () => {
    const html = panel(
      shellState({
        screenList: [summary(), summary({ id: "focus", name: "Focus", home: false, open: false })],
      }),
      true,
    );
    expect(html).toContain('data-screen-id="desk-home"');
    expect(html).toContain('class="screen-badge"');
    expect(html).toContain("Home");
    expect(html).toContain("Open");
    for (const label of ["Open", "Set Home", "Duplicate", "Export", "Delete", "Rename"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('aria-label="Open Focus"');
    expect(html).toContain('aria-label="Make Focus the Home Screen"');
    expect(html).toContain('aria-label="Duplicate Focus"');
    expect(html).toContain('aria-label="Export Focus as a .screen file"');
    expect(html).toContain('aria-label="Delete Focus"');
    expect(html).toContain('aria-label="New name for Focus"');
    expect(html).toContain('aria-label="Rename Focus"');
  });

  it("asks which Screen replaces a deleted Home", () => {
    const html = panel(
      shellState({
        screenList: [summary(), summary({ id: "focus", name: "Focus", home: false, open: false })],
      }),
      true,
    );
    expect(html).toContain("Choose which Screen becomes Home before this one is deleted.");
    expect(html).toContain('aria-label="New Home in place of Home"');
    expect(html).toContain("Delete Home and use the chosen Screen");
    expect(html).toContain('<option value="focus">Focus</option>');
  });

  it("keeps the last Screen and says why it cannot be deleted", () => {
    const html = panel(shellState(), true);
    expect(html).toContain(
      "This is the last Screen. The host keeps it so there is always a surface to add another on.",
    );
    expect(html).toMatch(
      /disabled=""[^>]*aria-label="Delete Home \(the last Screen cannot be deleted\)"/u,
    );
    expect(html).not.toContain("screen-replacement");
  });

  it("shows the host's manager note", () => {
    const html = panel(shellState({ screenManagerNote: "The last Screen is kept." }), true);
    expect(html).toContain("The last Screen is kept.");
    expect(html).toMatch(/id="screens-note"[^>]*role="status"/u);
  });
});

describe("the widget edit surface", () => {
  function tile(
    overrides: Partial<WidgetContext> = {},
    widgetOverrides: Partial<ScreenWidgetView> = {},
  ): string {
    return renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget(widgetOverrides),
        index: 1,
        total: 3,
        context: context({ editing: true, ...overrides }),
      }),
    );
  }

  it("offers every edit action by name and key", () => {
    const html = tile();
    expect(html).toContain('class="widget-edit"');
    expect(html).toContain("Move earlier");
    expect(html).toContain("Move later");
    expect(html).toContain('aria-label="Move Apps"');
    expect(html).toContain('title="Drag to move"');
    expect(html).toContain('aria-label="Size for Apps"');
    expect(html).toContain('class="widget-size-select"');
    expect(html).toContain('title="Drag to resize"');
    expect(html).toContain('class="widget-resize"');
    expect(html).toContain("Remove");
    for (const label of ["1 × 1", "1 × 2", "2 × 1", "2 × 2", "Full row"]) {
      expect(html).toContain(label);
    }
  });

  it("disables the move that would leave the list", () => {
    const first = renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget(),
        index: 0,
        total: 3,
        context: context({ editing: true }),
      }),
    );
    expect(first).toMatch(/disabled=""[^>]*>Move earlier/u);
    expect(first).not.toMatch(/disabled=""[^>]*>Move later/u);

    const last = renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget(),
        index: 2,
        total: 3,
        context: context({ editing: true }),
      }),
    );
    expect(last).toMatch(/disabled=""[^>]*>Move later/u);
  });

  it("asks once before removing and keeps the confirm state", () => {
    const asking = tile({ pendingRemove: "desk.apps" });
    expect(asking).toContain("Remove?");
    expect(asking).toContain("action-confirm");
    expect(tile().trim()).toContain(">Remove<");
  });

  it("gives a row child no drag handle, size picker or grip", () => {
    const html = renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget({ registryId: "planner.quick-task", source: "app", appName: "Planner" }),
        index: 0,
        total: 0,
        context: context({ editing: true }),
        embedded: true,
      }),
    );
    expect(html).not.toContain("widget-resize");
    expect(html).not.toContain("Move earlier");
    expect(html).not.toContain("widget-size-select");
    expect(html).toContain("Remove");
    expect(html).toContain("in a row");
  });

  it("adds no edit controls while the surface is not editing", () => {
    const html = tile({ editing: false });
    expect(html).not.toContain('class="widget-edit"');
    expect(html).not.toContain("widget-resize");
    expect(html).not.toMatch(/tabindex/u);
  });
});
