import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "../contract/index.js";
import {
  closeTab,
  createTabStore,
  EMPTY_TABS,
  ensureScreenTab,
  focusTab,
  openPackTab,
  openScreenTab,
  packTab,
  packTabId,
  removePackTabs,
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
 * The rules that matter are pure: one tab per pack, an existing surface is focused
 * rather than opened twice, closing the active tab falls back instead of leaving a
 * hole, Home is an ordinary Screen tab, and a removed pack takes its tab with it.
 */

describe("opening and focusing", () => {
  it("opens one tab per pack and focuses a pack that is already open", () => {
    let state = openPackTab(EMPTY_TABS, "planner", "Planner");
    state = openPackTab(state, "budget", "Budget");
    state = openPackTab(state, "planner", "Planner");

    expect(state.tabs.map((tab) => tab.id)).toEqual([packTabId("planner"), packTabId("budget")]);
    expect(state.active).toBe(packTabId("planner"));
  });

  it("keeps a Screen and a pack with the same word apart", () => {
    const state = openScreenTab(openPackTab(EMPTY_TABS, "home", "Home"), "home", "Home");
    expect(state.tabs).toEqual([packTab("home", "Home"), screenTab("home", "Home")]);
  });

  it("ignores focusing a tab that is not open", () => {
    expect(focusTab(EMPTY_TABS, "pack:planner")).toEqual(EMPTY_TABS);
  });

  it("names the surface the chrome paints", () => {
    expect(surfaceOf(EMPTY_TABS)).toBe("launcher");
    expect(surfaceOf(openPackTab(EMPTY_TABS, "a", "A"))).toBe("pack");
    expect(surfaceOf(openScreenTab(EMPTY_TABS, "a", "A"))).toBe("screen");
  });
});

describe("closing and leaving", () => {
  it("closes the active tab and falls back to its left neighbour, then right", () => {
    let state = openPackTab(openPackTab(openPackTab(EMPTY_TABS, "a", "A"), "b", "B"), "c", "C");

    state = closeTab(state, packTabId("c"));
    expect(state.active).toBe(packTabId("b"));
    // The first tab has no left neighbour, so the next surviving one wins.
    expect(closeTab({ tabs: state.tabs, active: packTabId("a") }, packTabId("a")).active).toBe(
      packTabId("b"),
    );
  });

  it("closes a resting tab without moving the active one", () => {
    const state = openPackTab(openPackTab(EMPTY_TABS, "a", "A"), "b", "B");
    expect(closeTab(state, packTabId("a")).active).toBe(packTabId("b"));
  });

  it("opens Home as a tab and keeps the others open", () => {
    const state = showHome(openPackTab(EMPTY_TABS, "a", "A"), { id: "home", name: "Home" });
    expect(state.active).toBe(screenTabId("home"));
    expect(state.tabs.map((tab) => tab.id)).toEqual([screenTabId("home"), packTabId("a")]);
  });

  it("removes every tab a pack owned and moves off a removed active tab", () => {
    const state = openPackTab(openPackTab(EMPTY_TABS, "a", "A"), "b", "B");
    expect(removePackTabs(state, "b").tabs.map((tab) => tab.id)).toEqual([packTabId("a")]);
    expect(removePackTabs(state, "b").active).toBe(packTabId("a"));
  });

  it("keeps Home first even when the strip already has tabs", () => {
    const state = ensureScreenTab(
      openPackTab(EMPTY_TABS, "a", "A"),
      { id: "home", name: "Home" },
      true,
    );
    expect(state.tabs[0]?.id).toBe(screenTabId("home"));
  });

  it("renames a tab after its surface named itself, and ignores a blank name", () => {
    const state = openPackTab(EMPTY_TABS, "a", "A");
    expect(renameTab(state, packTabId("a"), "Notes").tabs[0]?.title).toBe("Notes");
    expect(renameTab(state, packTabId("a"), "  ")).toBe(state);
  });
});

describe("restoring", () => {
  it("drops a tab whose surface is gone and takes the current declared title", () => {
    const state = {
      tabs: [packTab("a", "Old"), packTab("gone", "Gone"), screenTab("home", "Old Home")],
      active: packTabId("gone"),
    };
    expect(retainTabs(state, [{ id: "a", name: "A" }], [{ id: "home", name: "Home" }])).toEqual({
      tabs: [packTab("a", "A"), screenTab("home", "Home")],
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

  it("round-trips pack and Screen tabs, and tolerates a malformed value", async () => {
    const store = memory();
    const tabs = createTabStore(store);
    const state = {
      tabs: [screenTab("home", "Home"), packTab("planner", "Planner")],
      active: packTabId("planner"),
    };

    await tabs.write(state);
    expect(await tabs.read()).toEqual(state);

    store.value = "{not json";
    expect(await tabs.read()).toEqual(EMPTY_TABS);
  });

  it("maps a version 1 strip of module ids to pack tabs instead of losing it", async () => {
    const store = memory();
    store.value = JSON.stringify({ version: 1, tabs: ["planner", "budget"], active: "budget" });
    const state = await createTabStore(store).read();
    expect(state.tabs.map((tab) => tab.id)).toEqual([packTabId("planner"), packTabId("budget")]);
    expect(state.active).toBe(packTabId("budget"));
  });
});
