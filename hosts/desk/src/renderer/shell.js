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
  commandSurface: document.querySelector("#command-surface"),
  commandClose: document.querySelector("#command-close"),
  commandApp: document.querySelector("#command-app"),
  commandScope: document.querySelector("#command-scope"),
  commandQuery: document.querySelector("#command-query"),
  commandNote: document.querySelector("#command-note"),
  commandResults: document.querySelector("#command-results"),
  commandScopePanel: document.querySelector("#command-scope-panel"),
  commandScopeTitle: document.querySelector("#command-scope-title"),
  commandScopeAge: document.querySelector("#command-scope-age"),
  commandItems: document.querySelector("#command-items"),
  commandClearRecents: document.querySelector("#command-clear-recents"),
  commandHint: document.querySelector("#command-hint"),
  commandModes: [...document.querySelectorAll(".command-mode")],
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
let commandMode = "command";
let commandAppId = "*";
let commandScopeId = "global";
let commandListing = { commands: [], apps: [], recent: [], notice: null };
let commandItemsView = null;
let commandSearchView = null;
let commandChosen = 0;
let commandBusy = false;
let commandMessage = null;

function commandApp() {
  return (
    commandListing.apps.find((app) => (app.id ?? "") === commandAppId) ??
    commandListing.apps[0] ??
    null
  );
}

function commandAppValue(app) {
  return app.id ?? "";
}

function commandScopeChoices() {
  const app = commandApp();
  if (app === null || app.scopes.length === 0) return ["global"];
  return app.scopes;
}

function commandMatchesApp(command) {
  if (commandAppId === "*") return true;
  if (commandAppId === "") return command.source === "host";
  return command.packId === commandAppId;
}

function visibleCommands() {
  return commandListing.commands.filter(commandMatchesApp);
}

function visibleHits() {
  return commandSearchView?.hits ?? [];
}

function selectedCount() {
  if (commandMode === "search") return visibleHits().length;
  if (commandMode === "command") return visibleCommands().length;
  return 0;
}

function showCommandMessage(message) {
  commandMessage = message;
  elements.commandNote.hidden = message === null || message === undefined || message === "";
  elements.commandNote.textContent = message ?? "";
}

function renderCommandApps() {
  const fragment = document.createDocumentFragment();
  const all = element("option", "", "All apps");
  all.value = "*";
  fragment.append(all);
  for (const app of commandListing.apps) {
    const option = element("option", "", app.name);
    option.value = commandAppValue(app);
    fragment.append(option);
  }
  elements.commandApp.replaceChildren(fragment);
  elements.commandApp.value = commandAppId;

  const scopes = commandScopeChoices();
  if (!scopes.includes(commandScopeId)) commandScopeId = scopes[0] ?? "global";
  const scopeFragment = document.createDocumentFragment();
  for (const scope of scopes) {
    const option = element("option", "", scope);
    option.value = scope;
    scopeFragment.append(option);
  }
  elements.commandScope.replaceChildren(scopeFragment);
  elements.commandScope.value = commandScopeId;
  elements.commandScope.disabled = commandAppId === "*" || commandAppId === "";
}

function renderCommandResults() {
  elements.commandResults.replaceChildren();
  commandChosen = Math.min(commandChosen, Math.max(0, selectedCount() - 1));

  if (commandMode === "search") {
    const hits = visibleHits();
    if (hits.length === 0) {
      elements.commandResults.append(
        element("p", "empty", "No search results yet. Keep typing, or open the app to search it."),
      );
      return;
    }
    hits.forEach((hit, index) => {
      const row = element("button", "command-result");
      row.type = "button";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(index === commandChosen));
      row.append(
        element("span", "", hit.title),
        element("span", "command-result-subtitle", hit.subtitle ?? ""),
        element("span", "command-result-source", hit.packName),
      );
      row.addEventListener("click", () => {
        commandChosen = index;
        void invokeSelectedCommand();
      });
      elements.commandResults.append(row);
    });
    return;
  }

  if (commandMode === "capture") {
    elements.commandResults.append(
      element(
        "p",
        "empty",
        commandAppId === "*" || commandAppId === ""
          ? "Choose an app and a scope, then type what to capture."
          : "Type what to capture, then press Enter.",
      ),
    );
    return;
  }

  const commands = visibleCommands();
  if (commands.length === 0) {
    elements.commandResults.append(
      element("p", "empty", `No command matches “${elements.commandQuery.value.trim()}”.`),
    );
    return;
  }
  commands.forEach((command, index) => {
    const row = element("button", "command-result");
    row.type = "button";
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(index === commandChosen));
    row.append(
      element("span", "", command.title),
      element("span", "command-result-subtitle", command.subtitle ?? ""),
      element("span", "command-result-source", command.packName),
    );
    row.addEventListener("click", () => {
      commandChosen = index;
      void invokeSelectedCommand();
    });
    elements.commandResults.append(row);
  });
}

function renderCommandScopePanel() {
  const visible = commandMode === "capture" && commandAppId !== "*" && commandAppId !== "";
  elements.commandScopePanel.hidden = !visible;
  if (!visible) return;

  const app = commandApp();
  elements.commandScopeTitle.textContent = `${app?.name ?? commandAppId} · ${commandScopeId}`;
  elements.commandItems.replaceChildren();
  const view = commandItemsView;
  if (view === null) {
    elements.commandScopeAge.textContent = "Not loaded";
    elements.commandItems.append(
      element("li", "empty", "Choose the app's scope to load its rows."),
    );
    return;
  }

  if (view.ageMs === null) {
    elements.commandScopeAge.textContent = view.placeholder ? "Placeholder" : "Live";
  } else if (view.stale) {
    elements.commandScopeAge.textContent = `${Math.max(0, Math.round(view.ageMs / 1000))}s old`;
  } else {
    elements.commandScopeAge.textContent = "Live";
  }

  if (view.message !== null && view.message !== undefined) {
    elements.commandItems.append(
      element("li", view.stale ? "card-warning" : "widget-muted", view.message),
    );
  }
  for (const item of view.items ?? []) {
    const row = element("li");
    const button = element(
      "button",
      item.done ? "command-item command-item-done" : "command-item",
      item.title,
    );
    button.type = "button";
    button.addEventListener("click", () => {
      void runCommandAction(async () => {
        const outcome = await api.commandOpen(commandAppId, commandScopeId, item.id);
        showCommandMessage(outcome?.message ?? "The host did not answer.");
        await refreshCommandSurface();
      });
    });
    if (item.detail) button.append(element("span", "command-item-detail", item.detail));
    row.append(button);
    elements.commandItems.append(row);
  }
}

function renderCommandSurface() {
  elements.commandSurface.hidden = !commandOpen;
  if (!commandOpen) return;

  for (const button of elements.commandModes) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === commandMode));
  }
  elements.commandQuery.placeholder =
    commandMode === "capture"
      ? "What do you want to capture?"
      : commandMode === "search"
        ? "Search installed apps…"
        : "Type a command name…";
  elements.commandHint.textContent =
    commandMode === "capture"
      ? "Enter to capture · ↑↓ to choose a scope · Esc to close"
      : commandMode === "search"
        ? "Enter to open a result · Esc to close"
        : "↑↓ to choose · Enter to run · Esc to close";
  elements.commandClearRecents.disabled = commandListing.recent.length === 0;

  renderCommandApps();
  renderCommandResults();
  renderCommandScopePanel();
  showCommandMessage(commandMessage ?? commandListing.notice);
}

async function runCommandAction(action) {
  if (commandBusy) return;
  commandBusy = true;
  try {
    await action();
  } catch (error) {
    showCommandMessage(error instanceof Error ? error.message : "The host refused that action.");
  } finally {
    commandBusy = false;
  }
}

async function refreshCommandSurface() {
  if (!commandOpen) return;
  await runCommandAction(async () => {
    const listing = await api.commandList(
      elements.commandQuery.value,
      commandMode,
      commandAppId === "*" ? null : commandAppId,
      commandScopeId,
    );
    if (listing) commandListing = listing;

    const values = commandListing.apps.map(commandAppValue);
    if (!values.includes(commandAppId)) commandAppId = "*";
    const scopes = commandScopeChoices();
    if (!scopes.includes(commandScopeId)) commandScopeId = scopes[0] ?? "global";

    if (commandMode === "search") {
      commandSearchView = await api.commandSearch(elements.commandQuery.value, commandScopeId);
    } else {
      commandSearchView = null;
    }
    if (commandMode === "capture" && commandAppId !== "*" && commandAppId !== "") {
      commandItemsView = await api.commandItems(commandAppId, commandScopeId, 20);
    } else {
      commandItemsView = null;
    }
    commandChosen = 0;
    paint();
  });
}

async function invokeSelectedCommand() {
  if (commandMode === "search") {
    const hit = visibleHits()[commandChosen];
    if (hit === undefined) return;
    await runCommandAction(async () => {
      await api.commandOpenLink(hit.open);
      showCommandMessage(`Opened ${hit.title}.`);
    });
    return;
  }

  if (commandMode === "capture") {
    if (commandAppId === "*" || commandAppId === "") {
      showCommandMessage("Choose an app and a scope first.");
      return;
    }
    const text = elements.commandQuery.value.trim();
    if (text.length === 0) {
      showCommandMessage("Type what to capture first.");
      return;
    }
    await runCommandAction(async () => {
      const outcome = await api.commandCapture(commandAppId, commandScopeId, { title: text });
      showCommandMessage(outcome?.message ?? "The host did not answer.");
      if (outcome?.ok) elements.commandQuery.value = "";
      await refreshCommandSurface();
    });
    return;
  }

  const command = visibleCommands()[commandChosen];
  if (command === undefined) return;
  const text = elements.commandQuery.value.trim();
  const args = command.id === "planner.quick-task" && text.length > 0 ? { title: text } : {};
  await runCommandAction(async () => {
    const outcome = await api.commandInvoke(command.id, command.scope || "global", args);
    showCommandMessage(outcome?.message ?? "The host did not answer.");
    if (outcome?.ok && command.id === "planner.quick-task") elements.commandQuery.value = "";
    await refreshCommandSurface();
  });
}

function openCommandSurface() {
  commandOpen = true;
  commandMessage = null;
  commandMode = "command";
  commandChosen = 0;
  elements.commandQuery.value = "";
  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  commandAppId = active !== undefined && active.kind === "pack" ? active.packId : "*";
  commandScopeId = "global";
  paint();
  void refreshCommandSurface();
  elements.commandQuery.focus();
}

function closeCommandSurface() {
  commandOpen = false;
  commandMessage = null;
  paint();
}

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
  if (elements.commandSurface !== null) {
    elements.commandSurface.hidden = firstRun || !commandOpen;
  }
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
  renderCommandSurface();
  updateSettings();
  updateFirstRun();

  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  document.body.dataset.surface = state.surface;
  document.title = active ? `${active.title} — Suite Desk` : "Suite Desk";
}

function bindChrome() {
  elements.commandClose.addEventListener("click", closeCommandSurface);
  elements.commandSurface.addEventListener("click", (event) => {
    if (event.target === elements.commandSurface) closeCommandSurface();
  });

  for (const button of elements.commandModes) {
    button.addEventListener("click", () => {
      if (commandMode === button.dataset.mode) return;
      commandMode = button.dataset.mode;
      commandChosen = 0;
      commandMessage = null;
      paint();
      void refreshCommandSurface();
    });
  }
  elements.commandApp.addEventListener("change", () => {
    commandAppId = elements.commandApp.value;
    commandScopeId = commandScopeChoices()[0] ?? "global";
    commandChosen = 0;
    paint();
    void refreshCommandSurface();
  });
  elements.commandScope.addEventListener("change", () => {
    commandScopeId = elements.commandScope.value;
    commandChosen = 0;
    paint();
    void refreshCommandSurface();
  });
  elements.commandQuery.addEventListener("input", () => {
    void refreshCommandSurface();
  });
  elements.commandQuery.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const count = selectedCount();
      if (count === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      commandChosen = (commandChosen + step + count) % count;
      renderCommandResults();
    } else if (event.key === "Enter") {
      event.preventDefault();
      void invokeSelectedCommand();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeCommandSurface();
    }
  });
  elements.commandClearRecents.addEventListener("click", () => {
    void runCommandAction(async () => {
      const listing = await api.commandClearRecents();
      if (listing) commandListing = listing;
      commandChosen = 0;
      paint();
    });
  });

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
