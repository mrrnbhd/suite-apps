import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "../contract/index.js";
import {
  closeTab,
  createTabStore,
  EMPTY_TABS,
  ensureScreenTab,
  focusTab,
  miniappTab,
  miniappTabId,
  openMiniappTab,
  openScreenTab,
  removeMiniappTabs,
  renameTab,
  retainTabs,
  screenTab,
  screenTabId,
  showHome,
  surfaceOf,
} from "./tabs.js";

/**
 * Open-surface tabs.
 *
 * The rules that matter are pure: one tab per miniapp, an existing surface is focused
 * rather than opened twice, closing the active tab falls back instead of leaving a
 * hole, Home is an ordinary Screen tab, and a removed miniapp takes its tab with it.
 */

describe("opening and focusing", () => {
  it("opens one tab per miniapp and focuses a miniapp that is already open", () => {
    let state = openMiniappTab(EMPTY_TABS, "planner", "Planner");
    state = openMiniappTab(state, "budget", "Budget");
    state = openMiniappTab(state, "planner", "Planner");

    expect(state.tabs.map((tab) => tab.id)).toEqual([
      miniappTabId("planner"),
      miniappTabId("budget"),
    ]);
    expect(state.active).toBe(miniappTabId("planner"));
  });

  it("keeps a Screen and a miniapp with the same word apart", () => {
    const state = openScreenTab(openMiniappTab(EMPTY_TABS, "home", "Home"), "home", "Home");
    expect(state.tabs).toEqual([miniappTab("home", "Home"), screenTab("home", "Home")]);
  });

  it("ignores focusing a tab that is not open", () => {
    expect(focusTab(EMPTY_TABS, "miniapp:planner")).toEqual(EMPTY_TABS);
  });

  it("names the surface the chrome paints", () => {
    expect(surfaceOf(EMPTY_TABS)).toBe("launcher");
    expect(surfaceOf(openMiniappTab(EMPTY_TABS, "a", "A"))).toBe("miniapp");
    expect(surfaceOf(openScreenTab(EMPTY_TABS, "a", "A"))).toBe("screen");
  });
});

describe("closing and leaving", () => {
  it("closes the active tab and falls back to its left neighbour, then right", () => {
    let state = openMiniappTab(
      openMiniappTab(openMiniappTab(EMPTY_TABS, "a", "A"), "b", "B"),
      "c",
      "C",
    );

    state = closeTab(state, miniappTabId("c"));
    expect(state.active).toBe(miniappTabId("b"));
    // The first tab has no left neighbour, so the next surviving one wins.
    expect(
      closeTab({ tabs: state.tabs, active: miniappTabId("a") }, miniappTabId("a")).active,
    ).toBe(miniappTabId("b"));
  });

  it("closes a resting tab without moving the active one", () => {
    const state = openMiniappTab(openMiniappTab(EMPTY_TABS, "a", "A"), "b", "B");
    expect(closeTab(state, miniappTabId("a")).active).toBe(miniappTabId("b"));
  });

  it("opens Home as a tab and keeps the others open", () => {
    const state = showHome(openMiniappTab(EMPTY_TABS, "a", "A"), { id: "home", name: "Home" });
    expect(state.active).toBe(screenTabId("home"));
    expect(state.tabs.map((tab) => tab.id)).toEqual([screenTabId("home"), miniappTabId("a")]);
  });

  it("removes every tab a miniapp owned and moves off a removed active tab", () => {
    const state = openMiniappTab(openMiniappTab(EMPTY_TABS, "a", "A"), "b", "B");
    expect(removeMiniappTabs(state, "b").tabs.map((tab) => tab.id)).toEqual([miniappTabId("a")]);
    expect(removeMiniappTabs(state, "b").active).toBe(miniappTabId("a"));
  });

  it("keeps Home first even when the strip already has tabs", () => {
    const state = ensureScreenTab(
      openMiniappTab(EMPTY_TABS, "a", "A"),
      { id: "home", name: "Home" },
      true,
    );
    expect(state.tabs[0]?.id).toBe(screenTabId("home"));
  });

  it("renames a tab after its surface named itself, and ignores a blank name", () => {
    const state = openMiniappTab(EMPTY_TABS, "a", "A");
    expect(renameTab(state, miniappTabId("a"), "Notes").tabs[0]?.title).toBe("Notes");
    expect(renameTab(state, miniappTabId("a"), "  ")).toBe(state);
  });
});

describe("restoring", () => {
  it("drops a tab whose surface is gone and takes the current declared title", () => {
    const state = {
      tabs: [miniappTab("a", "Old"), miniappTab("gone", "Gone"), screenTab("home", "Old Home")],
      active: miniappTabId("gone"),
    };
    expect(retainTabs(state, [{ id: "a", name: "A" }], [{ id: "home", name: "Home" }])).toEqual({
      tabs: [miniappTab("a", "A"), screenTab("home", "Home")],
      active: null,
    });
  });
});

describe("persistence", () => {
  function memory(): KeyValueStore & { value: string | null } {
    const store = {
      value: null as string | null,
      async get() {
        return store.value;
      },
      async set(_key: string, value: string) {
        store.value = value;
      },
      async delete() {
        store.value = null;
      },
      async keys() {
        return [];
      },
    };
    return store;
  }

  it("round-trips miniapp and Screen tabs, and tolerates a malformed value", async () => {
    const store = memory();
    const tabs = createTabStore(store);
    const state = {
      tabs: [screenTab("home", "Home"), miniappTab("planner", "Planner")],
      active: miniappTabId("planner"),
    };

    await tabs.write(state);
    expect(await tabs.read()).toEqual(state);

    store.value = "{not json";
    expect(await tabs.read()).toEqual(EMPTY_TABS);
  });

  it("maps a version 1 strip of module ids to miniapp tabs instead of losing it", async () => {
    const store = memory();
    store.value = JSON.stringify({ version: 1, tabs: ["planner", "budget"], active: "budget" });
    const state = await createTabStore(store).read();
    expect(state.tabs.map((tab) => tab.id)).toEqual([
      miniappTabId("planner"),
      miniappTabId("budget"),
    ]);
    expect(state.active).toBe(miniappTabId("budget"));
  });
});
