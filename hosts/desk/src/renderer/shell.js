/*
 * The chrome page.
 *
 * It draws the tab strip, and the Screen the active tab names. A pack tab is covered by
 * its own WebContentsView, so this page draws only the tab strip and the empty state
 * while a pack is active. A Screen tab is host chrome: the composition fills the same
 * area the launcher used to.
 *
 * The page is a read-only view of the state the main process pushes. It never reads a
 * file, keeps no document state, and calls host actions that answer with the new state.
 */

import { compareVersions } from "./catalogueReducer.js";
import {
  EMPTY_RELAY,
  mountCommandSurface,
  mountFirstRun,
  mountLauncherEmpty,
  mountScreen,
  mountSettings,
  mountSyncPanel,
  mountTabBar,
} from "./tab-bar.js";

const api = globalThis.suiteShell;

const elements = {
  hostBar: document.querySelector("#host-bar"),
  firstRun: document.querySelector("#first-run"),
  content: document.querySelector(".content"),
  settingsRoot: document.querySelector("#settings-root"),
  screenRoot: document.querySelector("#screen-root"),
  emptyRoot: document.querySelector("#empty-root"),
  syncRoot: document.querySelector("#sync-root"),
  commandRoot: document.querySelector("#command-root"),
};

let state = {
  tabs: [],
  activeTabId: null,
  surface: "launcher",
  firstRun: false,
  screens: [],
  screenList: [],
  homeScreenId: "",
  screenManagerNote: null,
  packs: [],
  catalogue: [],
  catalogueSource: "",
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
  relay: { ...EMPTY_RELAY },
};
let query = "";
let syncOpen = false;
let tabBar = null;
let syncPanel = null;
let emptyState = null;
let firstRunWizard = null;
/** Reports the real bar height to the main process, which keeps pack views below it. */
let chromeHeightObserver = null;
let reportedChromeHeight = 0;
/** The host Settings surface is chrome state, like the Screens manager. */
let settingsOpen = false;
let settingsSection = "appearance";
/** Increments when the pack search should take focus; the Screen clears it once. */
let searchFocus = 0;
/** The one notice an action's refusal shows until the host pushes its own state. */
let localNotice = null;
/** Increments when the picker asks for a new Screen; the Screen opens the manager. */
let composeRequest = 0;
let settings = null;
let screen = null;

/**
 * Command Surface state (#225).
 *
 * The page owns only what a person typed and which row is highlighted. The host
 * owns discovery, consent, ranking and every provider call, so no pack code and
 * no document state live here.
 */
let commandOpen = false;
let commandSurface = null;

function showNotice(message) {
  localNotice = message;
  paint();
}

function run(promise) {
  Promise.resolve(promise).catch((error) => {
    showNotice(error instanceof Error ? error.message : "The host refused that action.");
  });
}

/** A widget action answers with the new state; draw it without waiting for the push. */
function runAction(promise) {
  Promise.resolve(promise)
    .then((next) => {
      if (next && Array.isArray(next.tabs)) {
        state = next;
        paint();
      }
    })
    .catch((error) => {
      showNotice(error instanceof Error ? error.message : "The host refused that action.");
    });
}

/** A relay action answers with the relay view only; the rest of the state is unchanged. */
function runRelayAction(promise) {
  Promise.resolve(promise)
    .then((next) => {
      if (next && typeof next.state === "string") {
        state.relay = next;
        paint();
      }
    })
    .catch((error) => {
      showNotice(error instanceof Error ? error.message : "The host refused that action.");
    });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function applyTheme() {
  const root = document.documentElement;
  root.style.colorScheme = state.theme.mode;
  root.dataset.theme = state.theme.preset;
  root.dataset.themeMode = state.theme.mode;
  root.dataset.density = state.theme.density;
  root.classList.toggle("dark", state.theme.mode === "dark");
  for (const [name, value] of Object.entries({
    ...state.theme.values,
    ...state.theme.scale,
  })) {
    root.style.setProperty(name, value);
  }
}

function openHomeTab() {
  searchFocus += 1;
  run(api.home());
}

/** The picker's New screen: show the Screens manager with the name field ready. */
function composeScreen() {
  composeRequest += 1;
  paint();
}

/** Tell the main process how tall the chrome really is. */
function reportChromeHeight() {
  if (elements.hostBar === null) return;
  const height = Math.ceil(elements.hostBar.getBoundingClientRect().height);
  if (!Number.isFinite(height) || height <= 0 || height === reportedChromeHeight) return;
  reportedChromeHeight = height;
  void api.chromeHeight(height);
}

/**
 * The one actions object every React surface receives.
 *
 * The shell keeps the host state and the one notice; a surface calls an action and the
 * answer comes back through the same helpers the vanilla page used.
 */
let chrome = null;

function chromeActions() {
  if (chrome === null)
    chrome = { api, run, runAction, runRelay: runRelayAction, notify: showNotice };
  return chrome;
}

/** Open the Command Surface; the component resets to Command and takes the input. */
function openCommandSurface() {
  commandOpen = true;
  paint();
}

function closeCommandSurface() {
  commandOpen = false;
  paint();
}

/** Mount the Command Surface once, then hand it the snapshot on every paint. */
function updateCommandSurface() {
  if (elements.commandRoot === null) return;
  const props = {
    state,
    open: commandOpen && state.firstRun !== true,
    actions: chromeActions(),
    onClose: closeCommandSurface,
  };
  if (commandSurface === null) {
    commandSurface = mountCommandSurface(elements.commandRoot, props);
    return;
  }
  commandSurface.update(props);
}

/** The one search word, shared by the Screen widget and Settings → Packs. */
function setLibraryQuery(next) {
  query = next;
  paint();
}

/** The Screen composition: header, Screens manager, edit surface and widget grid. */
function updateScreen() {
  if (elements.screenRoot === null) return;
  const view = {
    // A refusal from an action is the page's own notice until the host pushes state.
    state: localNotice === null ? state : { ...state, notice: localNotice },
    query,
    searchFocus,
    compose: composeRequest,
  };
  if (screen === null) {
    screen = mountScreen(elements.screenRoot, {
      view,
      actions: chromeActions(),
      onQuery: setLibraryQuery,
    });
    return;
  }
  screen.update(view);
}

/** Mount the React strip once, then hand it the host's snapshot on every paint. */
function updateHostBar() {
  if (elements.hostBar === null) return;
  if (tabBar === null) {
    tabBar = mountTabBar(elements.hostBar, {
      activate: (id) => run(api.activateTab(id)),
      close: (id) => run(api.closeTab(id)),
      tabMenu: (id) => {
        void api.tabMenu(id);
      },
      newTab: () => run(api.newTab()),
      home: openHomeTab,
      picker: {
        load: () => api.picker(),
        openPack: (id) => run(api.openPack(id)),
        openDocument: (packId, documentId) => run(api.openDocument(packId, documentId)),
        newDocument: (packId) => run(api.newDocument(packId)),
        openScreen: (id) => run(api.openScreen(id)),
        newScreen: composeScreen,
      },
      settings: (section) => openSettings(section),
      openCommands: () => {
        if (commandOpen) closeCommandSurface();
        else openCommandSurface();
      },
      toggleSync: () => {
        syncOpen = !syncOpen;
        paint();
      },
      // The pack's own control was used. The id is the pack's word for it, so the host
      // forwards it unchanged and never decides what it means.
      packMenuAction: (action) => api.packMenuAction(action),
    });
  }
  tabBar.update({
    tabs: state.tabs,
    activeTabId: state.activeTabId,
    syncOpen,
    commandOpen,
    relay: { ...EMPTY_RELAY, ...(state.relay ?? {}) },
    packMenu: state.packMenu ?? null,
  });
  // The pack row is present or absent per surface, and both rows follow density, so the
  // bar's height changes while the app runs. Watch the element instead of assuming 44px.
  if (chromeHeightObserver === null && typeof ResizeObserver === "function") {
    chromeHeightObserver = new ResizeObserver(reportChromeHeight);
    chromeHeightObserver.observe(elements.hostBar);
  }
  reportChromeHeight();
}

/**
 * The catalogue as the wizard sees it.
 *
 * One row per app id: a catalogue that still lists two versions offers the highest one, so the
 * person never sees duplicate rows or starts two installs for one id. Status comes from the
 * active install, which also keeps a resumed wizard from calling an installed app "available".
 */
function firstRunPacks() {
  const current = new Map(
    (state.installedVersions ?? [])
      .filter((version) => version.current)
      .map((version) => [version.id, version.version]),
  );
  const entries = new Map();
  for (const entry of state.catalogue ?? []) {
    if (!entry.trusted || entry.publisher === null) continue;
    const existing = entries.get(entry.id);
    if (existing === undefined || compareVersions(entry.version, existing.version) > 0) {
      entries.set(entry.id, entry);
    }
  }

  return [...entries.values()].map((entry) => {
    const installed = current.get(entry.id);
    const status =
      installed === undefined
        ? "available"
        : compareVersions(entry.version, installed) > 0
          ? "update"
          : "installed";
    return {
      id: entry.id,
      name: entry.name,
      ...(entry.description === null ? {} : { description: entry.description }),
      version: entry.version,
      status,
      ...(entry.publisher === null
        ? {}
        : { publisher: `${entry.publisher.id} · key ${entry.publisher.fingerprint}` }),
      capabilities: entry.capabilities ?? [],
    };
  });
}

function firstRunTheme() {
  const theme = state.theme ?? {};
  return {
    preset: theme.preset ?? "suite",
    // Keep "follow the system" as a choice; the resolved light/dark is only what is painted now.
    mode: theme.source ?? (theme.mode === "dark" ? "dark" : "light"),
    density: theme.density ?? "cozy",
  };
}

/**
 * The first-run wizard replaces the chrome until the host records completion.
 *
 * It owns the pack selection and the install rows; the host owns the catalogue, the theme and
 * the installer. The wizard is mounted once and updated with the host's current snapshot.
 */
function updateFirstRun() {
  const firstRun = state.firstRun === true;
  if (firstRun) settingsOpen = false;
  if (elements.firstRun !== null) elements.firstRun.hidden = !firstRun;
  if (elements.content !== null) elements.content.hidden = firstRun;
  if (elements.hostBar !== null) elements.hostBar.hidden = firstRun;
  if (!firstRun) {
    if (firstRunWizard !== null) {
      firstRunWizard.unmount();
      firstRunWizard = null;
    }
    return;
  }
  if (elements.firstRun === null) return;
  if (firstRunWizard === null) {
    firstRunWizard = mountFirstRun(elements.firstRun, {
      packs: firstRunPacks(),
      theme: firstRunTheme(),
      onThemeChange: (theme) => run(api.setTheme(theme)),
      onInstall: async (id) => {
        const result = await api.installFirstRunPack(id);
        return {
          id,
          ok: result?.ok === true,
          detail: typeof result?.detail === "string" ? result.detail : "The install was refused.",
        };
      },
      onComplete: () => api.completeFirstRun(),
    });
  }
  firstRunWizard.update(firstRunPacks(), firstRunTheme());
}

const SETTINGS_SECTIONS = ["appearance", "home", "packs"];

function openSettings(section) {
  settingsOpen = true;
  if (typeof section === "string" && SETTINGS_SECTIONS.includes(section)) {
    settingsSection = section;
  }
  paint();
}

function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  paint();
}

/** Mount Settings once, then hand it the snapshot on every paint. */
function updateSettings() {
  if (elements.settingsRoot === null) return;
  const view = {
    state,
    open: settingsOpen && state.firstRun !== true,
    section: settingsSection,
    query,
  };
  if (settings === null) {
    settings = mountSettings(elements.settingsRoot, {
      view,
      actions: chromeActions(),
      onSection: (next) => {
        if (!SETTINGS_SECTIONS.includes(next) || next === settingsSection) return;
        settingsSection = next;
        paint();
      },
      onClose: closeSettings,
      onQuery: setLibraryQuery,
    });
    return;
  }
  settings.update(view);
}

/** The empty state under the tab strip: hidden by a tab and by the first run. */
function updateLauncherEmpty() {
  if (elements.emptyRoot === null) return;
  const visible = state.surface === "launcher" && state.firstRun !== true;
  if (emptyState === null) {
    emptyState = mountLauncherEmpty(elements.emptyRoot, { visible, onHome: openHomeTab });
    return;
  }
  emptyState.update({ visible, onHome: openHomeTab });
}

function updateSyncPanel() {
  if (elements.syncRoot === null) return;
  if (syncPanel === null) syncPanel = mountSyncPanel(elements.syncRoot, chromeActions());
  syncPanel.update({
    relay: { ...EMPTY_RELAY, ...(state.relay ?? {}) },
    visible: syncOpen && state.firstRun !== true,
  });
}

function paint() {
  applyTheme();
  updateHostBar();
  updateSyncPanel();
  updateLauncherEmpty();
  updateScreen();
  updateCommandSurface();
  updateSettings();
  updateFirstRun();

  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  document.body.dataset.surface = state.surface;
  document.title = active ? `${active.title} — Suite Desk` : "Suite Desk";
}

function bindChrome() {
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && settingsOpen) {
      event.preventDefault();
      closeSettings();
      return;
    }
    if (event.key === "Escape" && commandOpen) {
      event.preventDefault();
      closeCommandSurface();
      return;
    }
    const command = event.ctrlKey || event.metaKey;
    if (!command) return;

    if (event.key.toLowerCase() === "t") {
      event.preventDefault();
      openHomeTab();
    } else if (event.key.toLowerCase() === "w" && state.activeTabId !== null) {
      event.preventDefault();
      run(api.closeTab(state.activeTabId));
    } else if (event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (commandOpen) closeCommandSurface();
      else openCommandSurface();
    }
  });
}

async function start() {
  if (!api) {
    document.body.replaceChildren(
      element("p", "notice", "The Suite bridge is unavailable. The preload did not load."),
    );
    return;
  }

  bindChrome();
  let received = false;
  api.onPick?.(() => tabBar?.showPicker());
  api.onOpenSettings?.((section) => openSettings(section));
  api.onState((next) => {
    if (!next) return;
    received = true;
    state = next;
    localNotice = null;
    paint();
  });

  try {
    const initial = await api.state();
    if (!received && initial) state = initial;
    paint();
  } catch (error) {
    showNotice(error instanceof Error ? error.message : "The host did not answer.");
  }
}

start().catch((error) => {
  showNotice(error instanceof Error ? error.message : "The shell could not start.");
});
