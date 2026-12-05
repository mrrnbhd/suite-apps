import { fireEvent, render as renderDom, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  RowTile,
  type ScreensActions,
  ScreensPanel,
  ScreensSurface,
  type ScreensSurfaceView,
  type WidgetContext,
  WidgetTile,
} from "./ScreensSurface.js";
import type { ChromeTab, ScreenDetail, ScreenRow, ScreenSummary, ScreenWidget } from "./types.js";

const widget = (overrides: Partial<ScreenWidget> = {}): ScreenWidget => ({
  kind: "widget",
  registryId: "desk.apps",
  size: "2x1",
  x: 0,
  y: 0,
  w: 2,
  h: 1,
  source: "superapp",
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

const rowChild = (overrides: Partial<ScreenWidget> = {}): ScreenWidget => ({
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

const row = (): ScreenRow => ({
  kind: "row",
  registryId: "#row-1",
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

const screenView = (overrides: Partial<ScreenDetail> = {}): ScreenDetail => ({
  id: "desk-home",
  name: "Home",
  available: true,
  narrow: false,
  widgets: [],
  choices: [],
  placements: 0,
  placementLimit: 64,
  ...overrides,
});

const summary = (overrides: Partial<ScreenSummary> = {}): ScreenSummary => ({
  id: "desk-home",
  name: "Home",
  home: true,
  open: true,
  readable: true,
  ...overrides,
});

const homeTab: ChromeTab = {
  kind: "screen",
  id: "tab-home",
  screenId: "desk-home",
  title: "Home",
};

function view(overrides: Partial<ScreensSurfaceView> = {}): ScreensSurfaceView {
  return {
    tabs: [homeTab],
    activeTabId: "tab-home",
    surface: "screen",
    firstRun: false,
    screens: [screenView()],
    screenList: [summary()],
    homeScreenId: "desk-home",
    screenManagerNote: null,
    notice: null,
    reminderStatus: null,
    miniapps: [],
    compose: 0,
    ...overrides,
  };
}

function actions(): ScreensActions {
  return {
    openScreen: vi.fn(),
    setHomeScreen: vi.fn(),
    duplicateScreen: vi.fn(),
    deleteScreen: vi.fn(),
    exportScreen: vi.fn(),
    importScreen: vi.fn(),
    renameScreen: vi.fn(),
    createScreen: vi.fn(),
    addWidget: vi.fn(),
    removeWidget: vi.fn(),
    moveWidget: vi.fn(),
    resizeWidget: vi.fn(),
    placeWidget: vi.fn(),
    reorderWidget: vi.fn(),
    undoScreen: vi.fn(),
    openCatalogue: vi.fn(),
    newTab: vi.fn(),
    installMiniapp: vi.fn(),
    openMiniapp: vi.fn(),
    newDocument: vi.fn(),
  };
}

function render(
  overrides: Partial<ScreensSurfaceView> = {},
  renderSuperappWidget = () => null,
): string {
  return renderToStaticMarkup(
    createElement(ScreensSurface, {
      view: view(overrides),
      actions: actions(),
      superappLabel: "Suite Desk",
      renderSuperappWidget,
    }),
  );
}

function context(overrides: Partial<WidgetContext> = {}): WidgetContext {
  return {
    editing: false,
    narrow: false,
    selectedId: null,
    superappLabel: "Suite Desk",
    renderSuperappWidget: () => null,
    actions: actions(),
    canUndo: false,
    select: vi.fn(),
    requestRemove: vi.fn(),
    beginDrag: vi.fn(),
    beginResize: vi.fn(),
    moveByCell: vi.fn(),
    resizeByStep: vi.fn(),
    changeSize: vi.fn(),
    openMoveSheet: vi.fn(),
    undo: vi.fn(),
    ...overrides,
  };
}

describe("the Screen composition", () => {
  it("keeps the header, the Screen name, the meta and its two toggles", () => {
    const html = render();
    for (const fragment of [
      'id="screen"',
      'class="screen"',
      'aria-label="Screen"',
      'class="screen-title"',
      'id="screen-name"',
      "Home",
      'class="screen-meta"',
      "0 widgets · 0 apps",
      'id="screens-toggle"',
      'aria-expanded="false"',
      "Screens",
      'id="edit-toggle"',
      'aria-pressed="false"',
      "Edit",
      "Add widget",
    ]) {
      expect(html).toContain(fragment);
    }
    expect(html).not.toContain('class="eyebrow"');
    expect(html).not.toContain('id="edit-bar"');
  });

  it("is hidden unless a Screen tab is the active surface", () => {
    expect(render({ surface: "launcher", activeTabId: null })).toMatch(/id="screen"[^>]*hidden/u);
    expect(render({ firstRun: true })).toMatch(/id="screen"[^>]*hidden/u);
    expect(render()).not.toMatch(/id="screen"[^>]*hidden/u);
  });

  it("offers the empty Home the catalogue and a signed file with no apps", () => {
    const html = render();
    expect(html).toContain('class="home-empty"');
    expect(html).toContain('aria-label="Empty Home"');
    expect(html).toContain("No apps are installed yet");
    expect(html).toContain(
      "Add an app from the catalogue, or install a signed file. Home stays quiet until you do.",
    );
    expect(html).toContain("Install from a file…");
  });

  it("offers Add a widget and Browse apps when the apps are installed", () => {
    const html = render({ miniapps: [{ id: "canvas", name: "Canvas" }] });
    expect(html).toContain("There is room here");
    expect(html).toContain("Add a widget");
    expect(html).toContain("Browse apps");
  });

  it("says a non-Home Screen has no widgets until Edit and still shows the add slot", () => {
    const html = render({
      screens: [screenView({ id: "focus", name: "Focus" })],
      screenList: [summary(), summary({ id: "focus", name: "Focus", home: false })],
      tabs: [{ kind: "screen", id: "tab-focus", screenId: "focus", title: "Focus" }],
      activeTabId: "tab-focus",
    });
    expect(html).toContain("This Screen has no widgets. Choose Edit to add one.");
    expect(html).toContain('class="add-slot"');
  });

  it("keeps the notice and the reminder status, hidden when quiet", () => {
    const quiet = render();
    expect(quiet).toMatch(/id="notice"[^>]*hidden/u);
    expect(quiet).toMatch(/id="reminder-status"[^>]*hidden/u);

    const loud = render({
      notice: "The miniapp was refused.",
      reminderStatus: "Reminders are denied.",
    });
    expect(loud).toContain("The miniapp was refused.");
    expect(loud).toContain("Reminders are denied.");
  });

  it("draws a tile with its size, source and grid placement", () => {
    const html = render({ screens: [screenView({ widgets: [widget()] })] });
    for (const fragment of [
      'class="widget widget-2x1 widget-superapp"',
      'data-registry-id="desk.apps"',
      'data-testid="suite-mark"',
      'class="widget-source"',
      "Suite Desk",
      "grid-column:1 / span 2",
      "grid-row:1 / span 1",
    ]) {
      expect(html).toContain(fragment);
    }
  });

  it("names the superapp superapp in a superapp widget's source", () => {
    const html = renderToStaticMarkup(
      createElement(ScreensSurface, {
        view: view({ screens: [screenView({ widgets: [widget()] })] }),
        actions: actions(),
        superappLabel: "Suite Go",
        renderSuperappWidget: () => null,
      }),
    );
    expect(html).toContain('<span class="widget-source">Suite Go</span>');
    expect(html).not.toContain("Suite Desk");
  });

  it("lets the grid flow on a narrow window and keeps the size class", () => {
    const html = render({ screens: [screenView({ narrow: true, widgets: [widget()] })] });
    expect(html).toContain('data-narrow="true"');
    expect(html).not.toContain("grid-column:");
    expect(html).toContain("widget-2x1");
  });

  it("places a dashed Add widget slot in the first free cell", () => {
    const html = render({
      screens: [
        screenView({
          widgets: [
            widget({
              registryId: "planner.today",
              source: "app",
              title: "Today",
              appId: "planner",
              appName: "Planner",
            }),
          ],
          placements: 1,
        }),
      ],
    });
    expect(html).toContain('class="add-slot"');
    expect(html).toContain("grid-column:3");
    expect(html).toContain("grid-row:1");
    expect(html).toContain("Add widget");
  });

  it("disables Add widget and explains the placement ceiling", () => {
    const html = render({
      screens: [
        screenView({
          widgets: [
            widget({
              registryId: "planner.today",
              source: "app",
              title: "Today",
              appId: "planner",
              appName: "Planner",
            }),
          ],
          placements: 64,
          placementLimit: 64,
        }),
      ],
    });
    expect(html).toMatch(/class="add-slot"[^>]*disabled/u);
    expect(html).toContain("Home is full");
    expect(html).toContain("Remove one to add another.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Add widget<\/button>/u);
  });

  it("gives a superapp-owned widget body to the superapp's renderer", () => {
    const html = render({ screens: [screenView({ widgets: [widget()] })] }, (candidate) =>
      candidate.registryId === "desk.apps" ? <span>Miniapp library body</span> : null,
    );
    expect(html).toContain('class="widget-body apps-widget"');
    expect(html).toContain("Miniapp library body");
  });

  it("draws an app widget's declared fields, settings, unknown settings and issues", () => {
    const html = render({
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
    });
    expect(html).toContain("Planner");
    expect(html).toContain("Title");
    expect(html).toContain("required");
    expect(html).toContain("Scope: not set");
    expect(html).toContain("Saved settings this widget does not declare: legacy.");
    expect(html).toMatch(/Check this widget.{0,8}s settings: Title is required\./u);
    expect(html).toContain("Captures arrive in a later slice.");
  });

  it("draws an unknown widget as a named placeholder and keeps its settings", () => {
    const html = render({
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
    });
    expect(html).toContain("unknown");
    expect(html).toContain("This build cannot resolve gone.widget.");
    expect(html).toContain("Saved settings kept with it: a, b.");
  });

  it("draws a row in document order with each child's share", () => {
    const html = render({ screens: [screenView({ widgets: [row()], placements: 2 })] });
    for (const fragment of [
      'class="widget-row widget-full"',
      'data-layout="row"',
      'data-mode="wrap"',
      'aria-label="Quick task, Saved views, full row"',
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

  it("makes the row one focus, selection and edit target", () => {
    const select = vi.fn();
    const remove = vi.fn();
    const { container } = renderDom(
      createElement(RowTile, {
        row: row(),
        context: context({ editing: true, selectedId: "#row-1", select, requestRemove: remove }),
      }),
    );
    const element = container.querySelector(".widget-row");
    expect(element).not.toBeNull();
    expect(element).toHaveAttribute("data-registry-id", "#row-1");
    const track = element?.querySelector(".widget-row-track");
    expect(track).toHaveAttribute("tabindex", "0");
    expect(element?.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    expect(element?.querySelector(".widget-bar")).not.toBeNull();
    expect(container.innerHTML).toContain('aria-label="Remove Quick task, Saved views from Home"');
    fireEvent.click(element!);
    expect(select).toHaveBeenCalledWith("#row-1");
  });

  it("refuses an arrow move at the grid edge without writing", async () => {
    const acts = actions();
    const place = vi.fn(async () => false);
    acts.placeWidget = place;
    const edge = widget({ registryId: "edge.tile", size: "1x1", x: 3, y: 0, title: "Edge" });
    const { container, getByRole } = renderDom(
      createElement(ScreensSurface, {
        view: view({ screens: [screenView({ widgets: [edge] })] }),
        actions: acts,
        superappLabel: "Suite Desk",
        renderSuperappWidget: () => null,
      }),
    );
    fireEvent.click(getByRole("button", { name: "Edit" }));
    const tile = container.querySelector<HTMLElement>('[data-registry-id="edge.tile"]');
    expect(tile).not.toBeNull();
    fireEvent.click(tile!);
    fireEvent.keyDown(tile!, { key: "ArrowRight" });
    await waitFor(() => expect(container.textContent).toContain("No room to the right."));
    expect(place).not.toHaveBeenCalled();
  });

  it("does not announce success when the superapp refuses a move", async () => {
    const acts = actions();
    acts.placeWidget = vi.fn(async () => false);
    const moving = widget({ registryId: "moving.tile", size: "1x1", x: 0, y: 0, title: "Moving" });
    const { container, getByRole } = renderDom(
      createElement(ScreensSurface, {
        view: view({ screens: [screenView({ widgets: [moving] })] }),
        actions: acts,
        superappLabel: "Suite Desk",
        renderSuperappWidget: () => null,
      }),
    );
    fireEvent.click(getByRole("button", { name: "Edit" }));
    const tile = container.querySelector<HTMLElement>('[data-registry-id="moving.tile"]');
    fireEvent.click(tile!);
    fireEvent.keyDown(tile!, { key: "ArrowRight" });
    await waitFor(() => expect(container.textContent).toContain("Could not move Moving."));
    expect(container.textContent).not.toContain("Moved Moving");
  });

  it("offers the bar Undo after a committed move", async () => {
    const acts = actions();
    acts.placeWidget = vi.fn(async () => true);
    acts.undoScreen = vi.fn(async () => true);
    const moving = widget({ registryId: "moving.tile", size: "1x1", x: 0, y: 0, title: "Moving" });
    const { container, getByRole } = renderDom(
      createElement(ScreensSurface, {
        view: view({ screens: [screenView({ widgets: [moving] })] }),
        actions: acts,
        superappLabel: "Suite Desk",
        renderSuperappWidget: () => null,
      }),
    );
    fireEvent.click(getByRole("button", { name: "Edit" }));
    const tile = container.querySelector<HTMLElement>('[data-registry-id="moving.tile"]');
    fireEvent.click(tile!);
    fireEvent.keyDown(tile!, { key: "ArrowRight" });
    const undo = await waitFor(() => getByRole("button", { name: "Undo the last change" }));
    fireEvent.click(undo);
    await waitFor(() => expect(acts.undoScreen).toHaveBeenCalled());
  });

  it("opens Add from the A shortcut outside a text field", async () => {
    renderDom(
      createElement(ScreensSurface, {
        view: view(),
        actions: actions(),
        superappLabel: "Suite Desk",
        renderSuperappWidget: () => null,
      }),
    );
    fireEvent.keyDown(window, { key: "a" });
    await expect(
      screen.findByRole("dialog", { name: "Add a widget" }),
    ).resolves.toBeInTheDocument();
  });

  it("keeps a tab for a Screen this build does not have", () => {
    const html = render({
      screens: [],
      tabs: [{ kind: "screen", id: "tab-lost", screenId: "lost", title: "Lost" }],
      activeTabId: "tab-lost",
    });
    expect(html).toContain("Lost is not a screen this build has.");
    expect(html).toMatch(/id="edit-toggle"[^>]*hidden/u);
    expect(html).toMatch(/id="screens-toggle"[^>]*hidden/u);
  });
});

describe("the Screens manager", () => {
  function panel(
    overrides: {
      screens?: readonly ScreenSummary[];
      screenManagerNote?: string | null;
      managing?: boolean;
    } = {},
  ): string {
    return renderToStaticMarkup(
      createElement(ScreensPanel, {
        screens: overrides.screens ?? [summary()],
        screenManagerNote: overrides.screenManagerNote ?? null,
        managing: overrides.managing ?? true,
        newName: "",
        setName: vi.fn(),
        newNameInput: { current: null },
        actions: actions(),
        create: vi.fn(),
      }),
    );
  }

  it("keeps its panel, create row and import action", () => {
    const html = panel();
    for (const fragment of [
      'id="screens-panel"',
      'aria-label="Screens"',
      'id="screens-list"',
      'class="screen-create"',
      'for="screen-new-name"',
      "New Screen name",
      'id="create-screen"',
      "Create Screen",
      'id="import-screen"',
      "Import .screen…",
    ]) {
      expect(html).toContain(fragment);
    }
    expect(panel({ managing: false })).toMatch(/id="screens-panel"[^>]*hidden/u);
  });

  it("lists every Screen with its badges and named actions", () => {
    const html = panel({
      screens: [summary(), summary({ id: "focus", name: "Focus", home: false, open: false })],
    });
    for (const label of ["Open", "Set Home", "Duplicate", "Export", "Delete", "Rename"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('aria-label="Open Focus"');
    expect(html).toContain('aria-label="Set Home: Focus"');
    expect(html).toContain('aria-label="Delete Focus"');
  });

  it("asks which Screen replaces a deleted Home", () => {
    const html = panel({
      screens: [summary(), summary({ id: "focus", name: "Focus", home: false, open: false })],
    });
    expect(html).toContain("Choose which Screen becomes Home before this one is deleted.");
    expect(html).toContain('aria-label="New Home in place of Home"');
    expect(html).toContain('<option value="focus">Focus</option>');
  });

  it("keeps the last Screen and says why it cannot be deleted", () => {
    const html = panel();
    expect(html).toContain(
      "This is the last Screen. The superapp keeps it so there is always a surface to add another on.",
    );
    expect(html).toMatch(
      /disabled=""[^>]*aria-label="Delete Home \(the last Screen cannot be deleted\)"/u,
    );
  });

  it("shows the superapp's manager note", () => {
    const html = panel({ screenManagerNote: "The last Screen is kept." });
    expect(html).toContain("The last Screen is kept.");
    expect(html).toMatch(/id="screens-note"[^>]*role="status"/u);
  });
});

describe("a tile", () => {
  function tile(
    overrides: Partial<WidgetContext> = {},
    widgetOverrides: Partial<ScreenWidget> = {},
  ): string {
    return renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget(widgetOverrides),
        context: context({ editing: true, selectedId: "desk.apps", ...overrides }),
      }),
    );
  }

  it("keeps one tab stop and the footprint bar on the selected tile", () => {
    const html = tile();
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('class="widget-bar"');
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('aria-label="Size for Apps"');
    expect(html).toContain('aria-label="Make Apps 1 by 1"');
    expect(html).toContain('aria-label="Make Apps 2 by 2"');
    expect(html).toContain('aria-label="Move Apps"');
    expect(html).toContain('aria-label="Remove Apps from Home"');
    expect(html).toContain('class="widget-grip"');
    expect(html).toContain('class="widget-resize"');
    expect(html).toContain('data-widget-control="true"');
    expect(html).toContain("Apps, 2 by 1, selected");
  });

  it("makes the widget body inert and the tile the one target in edit", () => {
    const html = tile();
    expect(html).toMatch(/class="widget-body(?: apps-widget)?"[^>]*inert/u);
    expect(html).toMatch(/class="widget[^"]*is-editing[^"]*is-selected/u);
    expect(html).not.toContain("widget-edit");
    expect(html).not.toContain("widget-size-select");
  });

  it("draws no controls or tab stop while the surface is not editing", () => {
    const html = renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget(),
        context: context(),
      }),
    );
    expect(html).not.toContain('class="widget-bar"');
    expect(html).not.toContain('class="widget-grip"');
    expect(html).not.toContain('class="widget-resize"');
    expect(html).not.toContain('tabindex="0"');
  });

  it("makes a normal app tile one button and names the app", () => {
    const html = renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget({
          registryId: "planner.today",
          source: "app",
          title: "Today",
          appId: "planner",
          appName: "Planner",
        }),
        context: context(),
      }),
    );
    expect(html).toContain('class="widget-open"');
    expect(html).toContain('aria-label="Open Today in Planner"');
    expect(html).toContain('class="widget widget-2x1 widget-app is-openable"');
  });

  it("makes an embedded row child a passive preview with no edit stop", () => {
    const html = renderToStaticMarkup(
      createElement(WidgetTile, {
        widget: widget({ registryId: "planner.quick-task", source: "app", appName: "Planner" }),
        context: context({ editing: true }),
        embedded: true,
      }),
    );
    expect(html).not.toContain('class="widget-bar"');
    expect(html).not.toContain('class="widget-resize"');
    expect(html).not.toContain('class="widget-embed-edit"');
    expect(html).not.toContain('tabindex="0"');
    expect(html).not.toContain("Remove");
    expect(html).toContain("in a row");
  });
});
