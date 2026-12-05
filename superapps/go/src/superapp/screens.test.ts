import { exportScreenFile, isScreenRow, ScreenDocument } from "@suite/miniapp/screens";
import { describe, expect, it, vi } from "vitest";
import type { KeyValueStore } from "../contract/index.js";
import {
  defaultHomeScreen,
  GO_APPS_WIDGET,
  HOME_SCREEN_ID,
  openScreenSet,
  screenIdFor,
  screenName,
} from "./screens.js";

function memory(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    async get(key) {
      return values.get(key) ?? null;
    },
    async set(key, value) {
      values.set(key, value);
    },
    async delete(key) {
      values.delete(key);
    },
    async keys() {
      return [...values.keys()];
    },
  };
}

/**
 * The superapp's Screen set.
 *
 * It owns the bytes, not the shape: `@suite/miniapp/screens` decides what a Screen is, and
 * these tests are about the superapp's rules — Home always exists, a created Screen is
 * written, a removal needs a replacement for Home, and a portable file round-trips.
 */

describe("a fresh set", () => {
  it("starts on Home with the superapp's own app-library widget", async () => {
    const set = await openScreenSet(memory());
    const home = set.screen(set.homeId());

    expect(set.homeId()).toBe(HOME_SCREEN_ID);
    expect(home?.name).toBe("Home");
    expect(home?.widgets).toHaveLength(1);
    const widget = home?.widgets.find((entry) => !isScreenRow(entry));
    expect(widget).toMatchObject({ registryId: GO_APPS_WIDGET, size: "full" });
    expect(set.summaries()).toEqual([{ id: HOME_SCREEN_ID, name: "Home", readable: true }]);
  });

  it("draws the default composition it would write, without writing it", async () => {
    const store = memory();
    await openScreenSet(store);
    expect(await store.keys()).toEqual([]);
    expect(defaultHomeScreen().widgets[0]).toMatchObject({ registryId: GO_APPS_WIDGET });
  });
});

describe("creating, renaming and removing", () => {
  it("creates a Screen with a lower kebab-case id and persists it", async () => {
    const store = memory();
    const set = await openScreenSet(store);
    const id = await set.create("Reading List");

    expect(id).toBe("reading-list");
    expect(set.summaries().map((screen) => screen.name)).toContain("Reading List");
    expect(await store.keys()).toContain(`screen:${id}`);

    const reopened = await openScreenSet(store);
    expect(reopened.screen(id)?.name).toBe("Reading List");
  });

  it("renames the document header, not a copy of the name", async () => {
    const set = await openScreenSet(memory());
    const id = await set.create("Work");
    expect(await set.rename(id, "  Work   stuff ")).toBe(true);
    expect(set.screen(id)?.name).toBe("Work stuff");
  });

  it("keeps the last Screen; Home needs a replacement before it can go", async () => {
    const set = await openScreenSet(memory());
    const work = await set.create("Work");

    const last = await set.remove(work, null);
    expect(last.ok).toBe(true);
    expect((await set.remove(HOME_SCREEN_ID, null)).ok).toBe(false);

    const other = await set.create("Other");
    await set.setHome(other);
    const removed = await set.remove(HOME_SCREEN_ID, null);
    expect(removed).toMatchObject({ ok: true, homeId: other });
  });
});

describe("widgets", () => {
  it("adds, resizes, moves and removes an app widget without knowing what it is", async () => {
    const set = await openScreenSet(memory());
    expect(await set.add(HOME_SCREEN_ID, "notes.card", "2x1")).toBe(true);
    expect(await set.resizeWidget(HOME_SCREEN_ID, "notes.card", "full")).toBe(true);
    expect(await set.moveWidget(HOME_SCREEN_ID, "notes.card", "earlier")).toBe(true);
    expect(await set.placeWidget(HOME_SCREEN_ID, "notes.card", 0, 2)).toBe(true);

    const screen = set.screen(HOME_SCREEN_ID);
    expect(screen?.widgets.map((entry) => (isScreenRow(entry) ? "row" : entry.registryId))).toEqual(
      ["notes.card", GO_APPS_WIDGET],
    );

    expect(await set.removeWidget(HOME_SCREEN_ID, "notes.card")).toBe(true);
    expect(set.screen(HOME_SCREEN_ID)?.widgets).toHaveLength(1);
  });

  it("pushes colliding tiles down and undoes the whole place", async () => {
    const set = await openScreenSet(memory());
    await set.add(HOME_SCREEN_ID, "a.tile", "1x1");
    await set.add(HOME_SCREEN_ID, "b.tile", "1x1");
    await set.add(HOME_SCREEN_ID, "moving.tile", "2x1");

    expect(await set.placeWidget(HOME_SCREEN_ID, "moving.tile", 1, 1)).toBe(true);

    const beforeUndo = set.screen(HOME_SCREEN_ID);
    const flat = (beforeUndo?.widgets ?? []).flatMap((entry) =>
      isScreenRow(entry) ? [] : [entry],
    );
    const byId = new Map(flat.map((entry) => [entry.registryId, entry]));
    expect(byId.get("moving.tile")).toMatchObject({ x: 1, y: 1 });
    expect(byId.get("a.tile")).toMatchObject({ y: 1 });
    expect(byId.get("b.tile")).toMatchObject({ y: 2 });

    expect(await set.undo(HOME_SCREEN_ID)).toBe(true);
    const restored = (set.screen(HOME_SCREEN_ID)?.widgets ?? []).flatMap((entry) =>
      isScreenRow(entry) ? [] : [entry],
    );
    expect(restored.find((entry) => entry.registryId === "moving.tile")).toMatchObject({
      x: 2,
      y: 1,
    });
  });

  it("pushes a row down when a tile is dropped on its cells", async () => {
    const set = await openScreenSet(memory());
    const document = ScreenDocument.create({
      ...defaultHomeScreen(),
      id: "work",
      name: "Work",
      widgets: [
        {
          kind: "row",
          size: "full",
          x: 0,
          y: 0,
          layout: "row",
          items: [
            { registryId: "planner.quick-task", weight: 2 },
            { registryId: "budget.saved-views", weight: 1 },
          ],
        },
        { registryId: "moving.tile", size: "1x1", x: 0, y: 5 },
      ],
    });
    const imported = await set.importScreen(exportScreenFile(document, { home: false }));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    expect(await set.placeWidget(imported.id, "moving.tile", 0, 0)).toBe(true);
    const screen = set.screen(imported.id);
    const row = screen?.widgets.find((entry) => isScreenRow(entry));
    expect(row).toMatchObject({ y: 1 });
    expect(
      screen?.widgets.find((entry) => !isScreenRow(entry) && entry.registryId === "moving.tile"),
    ).toMatchObject({ x: 0, y: 0 });
  });

  it("expires one-step Undo after six seconds", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(0);
      const set = await openScreenSet(memory());
      expect(await set.add(HOME_SCREEN_ID, "timed.tile", "1x1")).toBe(true);
      vi.advanceTimersByTime(6001);
      expect(await set.undo(HOME_SCREEN_ID)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses the sixty-fifth placement", async () => {
    const set = await openScreenSet(memory());
    const work = await set.create("Cap");
    for (let index = 0; index < 64; index += 1) {
      expect(await set.add(work, `tile.w${index}`, "1x1")).toBe(true);
    }
    expect(await set.add(work, "tile.65", "1x1")).toBe(false);
  });

  it("keeps an unknown registry id and its settings in the document", async () => {
    const set = await openScreenSet(memory());
    expect(await set.add(HOME_SCREEN_ID, "future.widget", "1x1")).toBe(true);
    const screen = set.screen(HOME_SCREEN_ID);
    const widgets = screen?.widgets.filter((entry) => !isScreenRow(entry)) ?? [];
    expect(
      widgets.some((entry) => !isScreenRow(entry) && entry.registryId === "future.widget"),
    ).toBe(true);
  });
});

describe("portable .screen files", () => {
  it("exports Home as a portable file and imports it into another set", async () => {
    const source = await openScreenSet(memory());
    const bytes = source.exportScreen(HOME_SCREEN_ID);
    expect(bytes).not.toBeNull();

    const target = await openScreenSet(memory());
    const imported = await target.importScreen(bytes ?? new Uint8Array());
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.home).toBe(true);
      expect(target.homeId()).toBe(imported.id);
    }
  });

  it("refuses a file that is not a Screen and writes nothing", async () => {
    const store = memory();
    const set = await openScreenSet(store);
    const result = await set.importScreen(new Uint8Array([1, 2, 3]));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message.length).toBeGreaterThan(0);
    expect(await store.keys()).toEqual([]);
  });
});

describe("names and ids", () => {
  it("bounds a typed name and makes a unique id", () => {
    expect(screenName("   ")).toBe("Untitled Screen");
    expect(screenName("A  b")).toBe("A b");
    expect(screenIdFor("Reading List", new Set())).toBe("reading-list");
    expect(screenIdFor("Reading List", new Set(["reading-list"]))).toBe("reading-list-2");
  });
});
