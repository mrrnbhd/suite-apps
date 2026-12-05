import type { ChromeSurface, ChromeTab } from "@suite/ui/chrome";
import type { KeyValueStore } from "../contract/index.js";

/**
 * The shell's open-surface tabs, in the shape the shared chrome draws.
 *
 * A tab is a miniapp or a Screen, one instance each: focusing one that is already open
 * focuses its tab rather than opening a second. The model is pure so the rules are
 * tested without a WebView; `createTabStore` is the only part that persists anything.
 *
 * The container still knows nothing about a domain: a miniapp tab carries the id and the
 * title the module declared, and every rule here is the same for every id.
 */

export type TabState = {
  /** Open surfaces, in the order they were first opened. */
  readonly tabs: readonly ChromeTab[];
  /** The tab that is showing. Home is a tab, so this is only null before the first open. */
  readonly active: string | null;
};

export interface TabStore {
  read(): Promise<TabState>;
  write(state: TabState): Promise<void>;
}

const TAB_KEY = "tabs";
const TAB_VERSION = 2;

export const EMPTY_TABS: TabState = { tabs: [], active: null };

/** The tab id for one miniapp. The id, never the hypothesis, is what the chrome draws. */
export function miniappTabId(miniappId: string): string {
  return `miniapp:${miniappId}`;
}

/** The tab id for one Screen. A Screen and a miniapp may share a word, never a tab. */
export function screenTabId(screenId: string): string {
  return `screen:${screenId}`;
}

export function miniappTab(miniappId: string, title: string): ChromeTab {
  return { kind: "miniapp", id: miniappTabId(miniappId), miniappId, title };
}

export function screenTab(screenId: string, title: string): ChromeTab {
  return { kind: "screen", id: screenTabId(screenId), screenId, title };
}

function normalise(state: TabState): TabState {
  const tabs: ChromeTab[] = [];
  for (const tab of state.tabs) {
    if (tab.id.length === 0 || tabs.some((known) => known.id === tab.id)) continue;
    tabs.push(tab);
  }
  const active =
    state.active !== null && tabs.some((tab) => tab.id === state.active) ? state.active : null;
  return { tabs, active };
}

/** The surface the chrome paints, from the active tab. */
export function surfaceOf(state: TabState): ChromeSurface {
  const active = activeTab(state);
  if (active === null) return "launcher";
  return active.kind === "screen" ? "screen" : "miniapp";
}

export function activeTab(state: TabState): ChromeTab | null {
  return state.tabs.find((tab) => tab.id === state.active) ?? null;
}

/** Focus a surface, opening its tab only when it is not already open. */
export function openTab(state: TabState, next: ChromeTab): TabState {
  if (next.id.length === 0) return normalise(state);
  const exists = state.tabs.some((tab) => tab.id === next.id);
  const tabs = exists
    ? state.tabs.map((tab) => (tab.id === next.id ? { ...tab, title: next.title } : tab))
    : [...state.tabs, next];
  return { tabs, active: next.id };
}

export function openMiniappTab(state: TabState, miniappId: string, title: string): TabState {
  return openTab(state, miniappTab(miniappId, title));
}

export function openScreenTab(state: TabState, screenId: string, title: string): TabState {
  return openTab(state, screenTab(screenId, title));
}

/** Focus an existing tab. An unknown id is ignored rather than opened. */
export function focusTab(state: TabState, tabId: string): TabState {
  return state.tabs.some((tab) => tab.id === tabId) ? { ...state, active: tabId } : state;
}

/** Close one tab. The active tab moves to its left neighbour, then right, then Home. */
export function closeTab(state: TabState, tabId: string): TabState {
  const index = state.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== tabId);
  if (state.active !== tabId) return { tabs, active: state.active };
  const next = tabs[index - 1] ?? tabs[index] ?? null;
  return { tabs, active: next?.id ?? null };
}

/** Remove every tab one miniapp owned, for a removal from Settings. */
export function removeMiniappTabs(state: TabState, miniappId: string): TabState {
  const tabs = state.tabs.filter((tab) => tab.kind !== "miniapp" || tab.miniappId !== miniappId);
  const active =
    state.active !== null && tabs.some((tab) => tab.id === state.active)
      ? state.active
      : (tabs.at(-1)?.id ?? null);
  return { tabs, active };
}

/** Remove the tab one deleted Screen owned. */
export function removeScreenTabs(state: TabState, screenId: string): TabState {
  const tabs = state.tabs.filter((tab) => tab.kind !== "screen" || tab.screenId !== screenId);
  const active =
    state.active !== null && tabs.some((tab) => tab.id === state.active)
      ? state.active
      : (tabs.at(-1)?.id ?? null);
  return { tabs, active };
}

/**
 * Keep a saved strip only where the surface still exists, and take each title from
 * the declaration rather than from the saved copy. A miniapp that renamed itself while
 * installed is drawn under the name it declares now.
 */
export function retainTabs(
  state: TabState,
  miniapps: readonly { readonly id: string; readonly name: string }[],
  screens: readonly { readonly id: string; readonly name: string }[],
): TabState {
  const miniappTitles = new Map(
    miniapps.map((miniapp) => [miniappTabId(miniapp.id), miniapp.name]),
  );
  const screenTitles = new Map(screens.map((screen) => [screenTabId(screen.id), screen.name]));
  const tabs: ChromeTab[] = [];
  for (const tab of state.tabs) {
    if (tab.kind === "miniapp") {
      const title = miniappTitles.get(tab.id);
      if (title === undefined) continue;
      tabs.push({ ...tab, title });
      continue;
    }
    const title = screenTitles.get(tab.id);
    if (title === undefined) continue;
    tabs.push({ ...tab, title });
  }
  const active =
    state.active !== null && tabs.some((tab) => tab.id === state.active) ? state.active : null;
  return normalise({ tabs, active });
}

/** Rename one tab after the surface it shows named itself. */
export function renameTab(state: TabState, tabId: string, title: string): TabState {
  const trimmed = title.trim();
  if (trimmed.length === 0) return state;
  return {
    ...state,
    tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, title: trimmed } : tab)),
  };
}

/**
 * Put one Screen's tab in the strip, first when it is Home.
 *
 * Home is a role: the Screen that holds it is the first tab on a fresh launch, and the
 * mark opens it. It is still an ordinary tab, so closing it and opening it again goes
 * through the same rule as any other Screen.
 */
export function ensureScreenTab(
  state: TabState,
  screen: { readonly id: string; readonly name: string },
  first: boolean,
): TabState {
  const id = screenTabId(screen.id);
  const exists = state.tabs.some((tab) => tab.id === id);
  if (exists) {
    return {
      tabs: state.tabs.map((tab) => (tab.id === id ? { ...tab, title: screen.name } : tab)),
      active: state.active,
    };
  }
  const tab = screenTab(screen.id, screen.name);
  return {
    tabs: first ? [tab, ...state.tabs] : [...state.tabs, tab],
    active: state.active ?? id,
  };
}

/** Show Home without closing the surface that was in front. */
export function showHome(
  state: TabState,
  home: { readonly id: string; readonly name: string },
): TabState {
  const ensured = ensureScreenTab(state, home, true);
  return { ...ensured, active: screenTabId(home.id) };
}

function isTab(value: unknown): value is ChromeTab {
  if (typeof value !== "object" || value === null) return false;
  const tab = value as Record<string, unknown>;
  if (typeof tab.id !== "string" || typeof tab.title !== "string") return false;
  if (tab.kind === "miniapp") return typeof tab.miniappId === "string";
  if (tab.kind === "screen") return typeof tab.screenId === "string";
  return false;
}

function parse(raw: string | null): TabState {
  if (raw === null || raw.length === 0) return EMPTY_TABS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return EMPTY_TABS;
    const record = value as Record<string, unknown>;

    // Version 1 stored bare module ids and no titles. A miniapp tab is the same
    // surface with an id, so the upgrade is a mapping rather than a reset; the
    // declared name replaces the placeholder on the next `retainTabs`.
    if (record.version === 1 && Array.isArray(record.tabs)) {
      const tabs = record.tabs
        .filter((id): id is string => typeof id === "string" && id.length > 0)
        .map((id) => miniappTab(id, id));
      const active = typeof record.active === "string" ? miniappTabId(record.active) : null;
      return normalise({ tabs, active });
    }

    if (record.version !== TAB_VERSION || !Array.isArray(record.tabs)) return EMPTY_TABS;
    const tabs = record.tabs.filter(isTab);
    const active = typeof record.active === "string" ? record.active : null;
    return normalise({ tabs, active });
  } catch {
    // A strip that will not parse is an empty strip, never a start-up failure.
    return EMPTY_TABS;
  }
}

export function createTabStore(store: KeyValueStore): TabStore {
  return {
    async read() {
      return parse(await store.get(TAB_KEY));
    },
    async write(state) {
      await store.set(
        TAB_KEY,
        JSON.stringify({ version: TAB_VERSION, tabs: state.tabs, active: state.active }),
      );
    },
  };
}
