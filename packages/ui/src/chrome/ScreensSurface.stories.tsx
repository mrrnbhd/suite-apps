import type { Meta, StoryObj } from "@storybook/react-vite";
import type { SuiteWidgetSize } from "@suite/miniapp/contracts";
import { useRef, useState } from "react";
import { expect, fireEvent, screen, userEvent, within } from "storybook/test";
import {
  screensActions as fixtureActions,
  homeGridAppearance,
  screensView,
} from "../../.storybook/workbench/chromeFixtures.js";
import { AppShelf } from "./AppShelf.js";
import { type ScreensActions, ScreensSurface, type ScreensSurfaceView } from "./ScreensSurface.js";
import type { ScreenDetail, ScreenEntry, ScreenWidget } from "./types.js";

/**
 * Home and the Screen editor, with a small live superapp.
 *
 * The harness owns the Screen and the one-step undo the real superapps own. It exists so a
 * play test can add, move, resize, remove and undo without inventing a second surface;
 * the component under test is still the real `ScreensSurface`.
 */

function cells(size: SuiteWidgetSize): { readonly w: number; readonly h: number } {
  if (size === "full") return { w: 4, h: 1 };
  if (size === "2x2") return { w: 2, h: 2 };
  if (size === "2x1") return { w: 2, h: 1 };
  if (size === "1x2") return { w: 1, h: 2 };
  return { w: 1, h: 1 };
}

function activeScreenId(view: ScreensSurfaceView): string | null {
  const tab = view.tabs.find((candidate) => candidate.id === view.activeTabId);
  return tab !== undefined && tab.kind === "screen" ? tab.screenId : null;
}

function screenOf(view: ScreensSurfaceView): ScreenDetail | undefined {
  const id = activeScreenId(view);
  return id === null ? undefined : view.screens.find((candidate) => candidate.id === id);
}

function countPlacements(entries: readonly ScreenEntry[]): number {
  return entries.reduce(
    (count, entry) => count + (entry.kind === "row" ? entry.items.length : 1),
    0,
  );
}

function withScreen(
  view: ScreensSurfaceView,
  change: (screen: ScreenDetail) => ScreenDetail,
): ScreensSurfaceView {
  const id = activeScreenId(view);
  return {
    ...view,
    screens: view.screens.map((candidate) => (candidate.id === id ? change(candidate) : candidate)),
  };
}

function firstFree(entries: readonly ScreenEntry[]): { readonly x: number; readonly y: number } {
  const taken = new Set<string>();
  let deepest = 0;
  for (const entry of entries) {
    const x = entry.x ?? 0;
    const y = entry.y ?? 0;
    const w = entry.w ?? 1;
    const h = entry.h ?? 1;
    deepest = Math.max(deepest, y + h);
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) taken.add(`${y + dy}:${x + dx}`);
    }
  }
  for (let y = 0; y <= deepest; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      if (!taken.has(`${y}:${x}`)) return { x, y };
    }
  }
  return { x: 0, y: deepest };
}

function onlyLauncher(view: ScreensSurfaceView): ScreensSurfaceView {
  return withScreen(view, (screen) => {
    const launcher = screen.widgets.find(
      (entry) => entry.kind === "widget" && entry.source === "superapp",
    );
    const widgets = launcher === undefined ? [] : [launcher];
    return { ...screen, widgets, placements: countPlacements(widgets) };
  });
}

function initialFor(narrow: boolean): ScreensSurfaceView {
  return {
    ...screensView,
    screens: screensView.screens.map((screen) => ({
      ...screen,
      narrow,
      widgets: screen.widgets.map((entry) =>
        entry.kind === "row" ? { ...entry, mode: narrow ? "scroll" : entry.mode } : entry,
      ),
    })),
  };
}

function Actions({
  view,
  setView,
  history,
}: {
  readonly view: ScreensSurfaceView;
  readonly setView: (next: ScreensSurfaceView) => void;
  readonly history: { current: ScreensSurfaceView | null };
}) {
  const commit = (next: ScreensSurfaceView): void => {
    history.current = view;
    setView(next);
  };
  const screen = screenOf(view);

  const actions: ScreensActions = {
    ...fixtureActions,
    addWidget: async (registryId) => {
      if (screen === undefined) return false;
      const choice = screen.choices.find((candidate) => candidate.registryId === registryId);
      if (choice === undefined) return false;
      const cell = firstFree(screen.widgets);
      const shape = cells(choice.size);
      const widget: ScreenWidget = {
        kind: "widget",
        registryId: choice.registryId,
        size: choice.size,
        x: cell.x,
        y: cell.y,
        w: shape.w,
        h: shape.h,
        source: "app",
        title: choice.title,
        appId: choice.appId,
        appName: choice.appName,
        note: null,
        fields: [],
        settings: [],
        unknownSettings: [],
        issues: [],
      };
      const widgets = [...screen.widgets, widget];
      commit(
        withScreen(view, (candidate) => ({
          ...candidate,
          widgets,
          placements: countPlacements(widgets),
        })),
      );
      return true;
    },
    removeWidget: async (registryId) => {
      if (screen === undefined) return false;
      const before = countPlacements(screen.widgets);
      const widgets = screen.widgets
        .map((entry) => {
          if (entry.kind !== "row") return entry.registryId === registryId ? null : entry;
          if (entry.registryId === registryId) return null;
          if (!entry.items.some((item) => item.widget.registryId === registryId)) return entry;
          return {
            ...entry,
            items: entry.items.filter((item) => item.widget.registryId !== registryId),
          };
        })
        .filter((entry): entry is ScreenEntry => entry !== null);
      if (countPlacements(widgets) === before) return false;
      commit(
        withScreen(view, (candidate) => ({
          ...candidate,
          widgets,
          placements: countPlacements(widgets),
        })),
      );
      return true;
    },
    resizeWidget: async (registryId, size) => {
      if (screen === undefined) return false;
      const typed = size as SuiteWidgetSize;
      const shape = cells(typed);
      let changed = false;
      const widgets = screen.widgets.map((entry) => {
        if (entry.registryId !== registryId) return entry;
        changed = true;
        return {
          ...entry,
          size: typed,
          w: shape.w,
          h: shape.h,
          x: Math.min(entry.x ?? 0, 4 - shape.w),
        };
      });
      if (!changed) return false;
      commit(
        withScreen(view, (candidate) => ({
          ...candidate,
          widgets,
          placements: countPlacements(widgets),
        })),
      );
      return true;
    },
    placeWidget: async (registryId, x, y) => {
      if (screen === undefined) return false;
      let changed = false;
      const widgets = screen.widgets.map((entry) => {
        if (entry.registryId !== registryId) return entry;
        changed = true;
        return { ...entry, x, y };
      });
      if (!changed) return false;
      commit(
        withScreen(view, (candidate) => ({
          ...candidate,
          widgets,
          placements: countPlacements(widgets),
        })),
      );
      return true;
    },
    moveWidget: async (registryId, direction) => {
      if (screen === undefined) return false;
      const index = screen.widgets.findIndex((entry) => entry.registryId === registryId);
      const target = direction === "earlier" ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= screen.widgets.length) return false;
      const widgets = [...screen.widgets];
      const [entry] = widgets.splice(index, 1);
      if (entry === undefined) return false;
      widgets.splice(target, 0, entry);
      commit(
        withScreen(view, (candidate) => ({
          ...candidate,
          widgets,
          placements: countPlacements(widgets),
        })),
      );
      return true;
    },
    reorderWidget: async (registryId, beforeRegistryId) => {
      if (screen === undefined) return false;
      const index = screen.widgets.findIndex((entry) => entry.registryId === registryId);
      if (index < 0) return false;
      const widgets = [...screen.widgets];
      const [entry] = widgets.splice(index, 1);
      if (entry === undefined) return false;
      const before =
        beforeRegistryId === null
          ? -1
          : widgets.findIndex((candidate) => candidate.registryId === beforeRegistryId);
      widgets.splice(before < 0 ? widgets.length : before, 0, entry);
      commit(
        withScreen(view, (candidate) => ({
          ...candidate,
          widgets,
          placements: countPlacements(widgets),
        })),
      );
      return true;
    },
    undoScreen: async () => {
      const previous = history.current;
      if (previous === null) return false;
      history.current = null;
      setView(previous);
      return true;
    },
    openCatalogue: () => {},
  };

  return actions;
}

function Harness({
  initial,
  superappMiniapps,
}: {
  readonly initial: ScreensSurfaceView;
  readonly superappMiniapps: typeof homeGridAppearance.miniapps;
}) {
  const [view, setView] = useState(initial);
  const history = useRef<ScreensSurfaceView | null>(null);
  const actions = Actions({ view, setView, history });
  const renderSuperappWidget = (widget: ScreenWidget) =>
    widget.registryId === "desk.apps" ? (
      <AppShelf {...homeGridAppearance} miniapps={superappMiniapps} onAddApps={() => {}} />
    ) : null;

  return (
    <ScreensSurface
      view={view}
      actions={actions}
      superappLabel="Suite Desk"
      renderSuperappWidget={renderSuperappWidget}
    />
  );
}

const meta = {
  title: "Chrome/ScreensSurface",
  component: Harness,
  tags: ["miniapp:suite", "layer:superapp", "status:experimental"],
  args: { initial: initialFor(false), superappMiniapps: homeGridAppearance.miniapps },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

const empty = onlyLauncher(initialFor(false));
const zeroApps: ScreensSurfaceView = { ...onlyLauncher(initialFor(false)), miniapps: [] };

function story(
  view: ScreensSurfaceView,
  viewport: "desktop" | "tablet" | "phone",
  miniapps = homeGridAppearance.miniapps,
): Story {
  return {
    args: { initial: view, superappMiniapps: miniapps },
    globals: {
      viewport: { value: viewport },
      density: viewport === "phone" ? "comfortable" : "cozy",
    },
  };
}

/** Home at all three widths: the launcher, the four-cell grid and the add slot. */
export const HomeDesktop: Story = story(initialFor(false), "desktop");
export const HomeTablet: Story = story(initialFor(false), "tablet");
export const HomePhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = canvasElement.querySelector("#widgets");
    await expect(grid).toHaveAttribute("data-narrow", "true");
    const tile = canvasElement.querySelector<HTMLElement>('[data-registry-id="planner.today"]');
    await expect(tile).toHaveAttribute("aria-label", "Today, Planner widget, 2 by 1.");
    expect(tile?.style.gridColumn).toBe("");
    expect(canvas.getAllByRole("button", { name: "Add widget" }).length).toBeGreaterThan(0);
  },
};

/** Only the launcher: the empty panel teaches Add a widget and Browse apps. */
export const EmptyDesktop: Story = {
  ...story(empty, "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: "Add Today Planner 2 by 1" }),
    ).toBeInTheDocument();
  },
};
export const EmptyTablet: Story = story(empty, "tablet");
export const EmptyPhone: Story = story(onlyLauncher(initialFor(true)), "phone");

/** No apps: the launcher and the panel both offer the catalogue and a signed file. */
export const ZeroAppsDesktop: Story = story(zeroApps, "desktop", []);
export const ZeroAppsTablet: Story = story(zeroApps, "tablet", []);
export const ZeroAppsPhone: Story = story(
  { ...onlyLauncher(initialFor(true)), miniapps: [] },
  "phone",
  [],
);

/** The editor: the selected tile carries the footprint bar and the corner. */
export const EditorDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await expect(canvas.getByRole("toolbar", { name: /Size for Today/u })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Make Today 2 by 2" })).toBeInTheDocument();
  },
};
export const EditorTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await expect(canvas.getByRole("toolbar", { name: /Size for Today/u })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Make Today 2 by 2" })).toBeInTheDocument();
  },
};
export const EditorPhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await expect(canvas.getByRole("button", { name: "Make Today 2 by 2" })).toBeInTheDocument();
  },
};

/** The add surface: a drawer on Desk, a sheet on Go, with the same rows. */
export const AddWidgetDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole("button", { name: "Add widget" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Add a widget" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add Quick task Planner 2 by 1" }),
    );
    await expect(canvas.getByText("Quick task")).toBeInTheDocument();
  },
};
export const AddWidgetTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole("button", { name: "Add widget" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Add a widget" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add Quick task Planner 2 by 1" }),
    );
    await expect(canvas.getByText("Quick task")).toBeInTheDocument();
  },
};
export const AddWidgetPhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getAllByRole("button", { name: "Add widget" })[0]!);
    await expect(
      screen.findByRole("dialog", { name: "Add a widget" }),
    ).resolves.toBeInTheDocument();
  },
};

/** Move through the four-way position sheet; resize with the bar. */
export const MoveDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Move Today" }));
    await userEvent.click(screen.getByRole("button", { name: "Move right" }));
    const tile = canvasElement.querySelector<HTMLElement>('[data-registry-id="planner.today"]');
    expect(tile?.style.gridColumn).toBe("2 / span 2");
  },
};
export const MoveTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Move Today" }));
    await userEvent.click(screen.getByRole("button", { name: "Move right" }));
    const tile = canvasElement.querySelector<HTMLElement>('[data-registry-id="planner.today"]');
    expect(tile?.style.gridColumn).toBe("2 / span 2");
  },
};
export const MovePhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Move Today" }));
    await userEvent.click(screen.getByRole("button", { name: "Move down" }));
    const order = [
      ...canvasElement.querySelectorAll<HTMLElement>(
        "#widgets > .widget:not(.widget-row-item), #widgets > .widget-row",
      ),
    ];
    expect(order[2]?.dataset.registryId).toBe("planner.today");
  },
};

/** The pointer path: press a tile and the drop marker follows the pointer. */
async function dragPlay(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
  const grid = canvasElement.querySelector<HTMLElement>("#widgets");
  if (grid === null) throw new Error("Home grid is missing.");
  grid.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 1000,
    bottom: 600,
    width: 1000,
    height: 600,
    toJSON: () => ({}),
  });
  const tile = canvas.getByLabelText(/Today, 2 by 1/u);
  await fireEvent.pointerDown(tile, {
    button: 0,
    clientX: 120,
    clientY: 120,
    pointerType: "mouse",
  });
  await expect(grid.querySelector(".drop-marker")).not.toBeNull();
  await fireEvent.pointerMove(window, { clientX: 620, clientY: 260 });
  expect(tile).toHaveClass("dragging");
  await fireEvent.pointerUp(window);
  expect(tile).not.toHaveClass("dragging");
}

export const DragDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => dragPlay(canvasElement),
};
export const DragTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => dragPlay(canvasElement),
};
export const DragPhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => dragPlay(canvasElement),
};

export const ResizeDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Make Today 2 by 2" }));
    const tile = canvasElement.querySelector<HTMLElement>('[data-registry-id="planner.today"]');
    expect(tile).toHaveClass("widget-2x2");
  },
};
export const ResizeTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Make Today 2 by 2" }));
    const tile = canvasElement.querySelector<HTMLElement>('[data-registry-id="planner.today"]');
    expect(tile).toHaveClass("widget-2x2");
  },
};
export const ResizePhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Make Today 2 by 2" }));
    const tile = canvasElement.querySelector<HTMLElement>('[data-registry-id="planner.today"]');
    expect(tile).toHaveClass("widget-2x2");
  },
};

export const RemoveDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Remove Today from Home" }));
    await expect(canvas.getByText("Today removed")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(canvas.getByText("Today")).toBeInTheDocument();
  },
};
export const RemoveTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Remove Today from Home" }));
    await expect(canvas.getByText("Today removed")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(canvas.getByText("Today")).toBeInTheDocument();
  },
};
export const RemovePhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    await userEvent.click(canvas.getByLabelText(/Today, 2 by 1/u));
    await userEvent.click(canvas.getByRole("button", { name: "Remove Today from Home" }));
    await expect(canvas.getByText("Today removed")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(canvas.getByText("Today")).toBeInTheDocument();
  },
};

/** The keyboard path: arrows move, Delete leaves the same Undo cell. */
export const KeyboardDesktop: Story = {
  ...story(initialFor(false), "desktop"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    const tile = canvas.getByLabelText(/Today, 2 by 1/u);
    tile.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(tile).toHaveStyle({ gridRow: "3 / span 1" });
    await userEvent.keyboard("{Delete}");
    await expect(canvas.getByText("Today removed")).toBeInTheDocument();
  },
};
export const KeyboardTablet: Story = {
  ...story(initialFor(false), "tablet"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    const tile = canvas.getByLabelText(/Today, 2 by 1/u);
    tile.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(tile).toHaveStyle({ gridRow: "3 / span 1" });
    await userEvent.keyboard("{Delete}");
    await expect(canvas.getByText("Today removed")).toBeInTheDocument();
  },
};
export const KeyboardPhone: Story = {
  ...story(initialFor(true), "phone"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit" }));
    const tile = canvas.getByLabelText(/Today, 2 by 1/u);
    tile.focus();
    await userEvent.keyboard("{ArrowDown}");
    const order = [
      ...canvasElement.querySelectorAll<HTMLElement>(
        "#widgets > .widget:not(.widget-row-item), #widgets > .widget-row",
      ),
    ];
    expect(order[2]?.dataset.registryId).toBe("planner.today");
    await userEvent.keyboard("{Delete}");
    await expect(canvas.getByText("Today removed")).toBeInTheDocument();
  },
};
