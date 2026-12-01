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
  mountLibrary,
  mountSyncPanel,
  mountTabBar,
} from "./tab-bar.js";

const api = globalThis.suiteShell;

const elements = {
  hostBar: document.querySelector("#host-bar"),
  firstRun: document.querySelector("#first-run"),
  content: document.querySelector(".content"),
  settings: document.querySelector("#settings-surface"),
  settingsClose: document.querySelector("#settings-close"),
  settingsNav: document.querySelectorAll("#settings-nav button"),
  settingsAppearance: document.querySelector("#settings-appearance"),
  settingsHome: document.querySelector("#settings-home"),
  settingsPacks: document.querySelector("#settings-packs"),
  settingsPresets: document.querySelector("#settings-presets"),
  settingsModes: document.querySelector("#settings-modes"),
  settingsDensities: document.querySelector("#settings-densities"),
  settingsScreens: document.querySelector("#settings-screens"),
  settingsApps: document.querySelector("#settings-apps"),
  screen: document.querySelector("#screen"),
  screenName: document.querySelector("#screen-name"),
  screenEyebrow: document.querySelector(".screen-title .eyebrow"),
  widgets: document.querySelector("#widgets"),
  notice: document.querySelector("#notice"),
  reminderStatus: document.querySelector("#reminder-status"),
  editToggle: document.querySelector("#edit-toggle"),
  screensToggle: document.querySelector("#screens-toggle"),
  screensPanel: document.querySelector("#screens-panel"),
  screensList: document.querySelector("#screens-list"),
  screensNote: document.querySelector("#screens-note"),
  screenNewName: document.querySelector("#screen-new-name"),
  createScreen: document.querySelector("#create-screen"),
  importScreen: document.querySelector("#import-screen"),
  editBar: document.querySelector("#edit-bar"),
  widgetChoice: document.querySelector("#widget-choice"),
  widgetSearch: document.querySelector("#widget-search"),
  addWidget: document.querySelector("#add-widget"),
  empty: document.querySelector("#empty"),
  openHome: document.querySelector("#open-home"),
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

const SIZES = ["1x1", "1x2", "2x1", "2x2", "full"];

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
let editing = false;
let managingScreens = false;
let widgetQuery = "";
let syncOpen = false;
let tabBar = null;
let syncPanel = null;
let firstRunWizard = null;
/** Reports the real bar height to the main process, which keeps pack views below it. */
let chromeHeightObserver = null;
let reportedChromeHeight = 0;
/** The host Settings surface is chrome state, like the Screens manager. */
let settingsOpen = false;
let settingsSection = "appearance";
let shouldFocusSearch = true;
/** The mounted pack-library roots. A Screen rebuild replaces the widget they sit in. */
const libraries = new Set();
let screenLibrary = null;
let settingsLibrary = null;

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
  elements.notice.hidden = false;
  elements.notice.textContent = message;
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

function sizeLabel(size) {
  if (size === "full") return "Full row";
  if (size === "2x1") return "2 × 1";
  if (size === "1x2") return "1 × 2";
  if (size === "2x2") return "2 × 2";
  return "1 × 1";
}

/** Every registry id one placement draws, including the children of a row. */
function entryRegistryIds(entry) {
  if (entry.kind !== "row") return [entry.registryId];
  return entry.items.map((item) => item.widget.registryId);
}

function nextSize(size) {
  const index = SIZES.indexOf(size);
  return SIZES[(index + 1) % SIZES.length];
}

function openHomeTab() {
  shouldFocusSearch = true;
  run(api.home());
}

/** The picker's New screen: show the Screens manager with the name field ready. */
function composeScreen() {
  managingScreens = true;
  paint();
  elements.screenNewName?.focus();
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

/** The pack library's props: the host snapshot and the search word the page owns. */
function libraryProps() {
  return {
    state,
    query,
    onQuery: (next) => {
      query = next;
      for (const library of libraries) library.update(libraryProps());
    },
    actions: chromeActions(),
  };
}

/** Mount the library into a container that already exists, and keep the handle. */
function mountLibraryAt(container) {
  const library = mountLibrary(container, libraryProps());
  libraries.add(library);
  return library;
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
  if (elements.screen !== null) elements.screen.hidden = firstRun;
  if (elements.empty !== null) elements.empty.hidden = firstRun || state.surface !== "launcher";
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

/** Apply one Settings choice: merge it with the resolved theme the host already draws. */
function chooseTheme(patch) {
  const theme = state.theme ?? {};
  run(
    api.setTheme({
      preset: theme.preset ?? "suite",
      mode: theme.source ?? "system",
      density: theme.density ?? "cozy",
      ...patch,
    }),
  );
}

function settingsChoice(label, selected, onClick) {
  const button = actionButton(
    label,
    onClick,
    selected ? "settings-choice is-selected" : "settings-choice",
  );
  button.setAttribute("aria-pressed", String(selected));
  return button;
}

function renderSettingsAppearance() {
  const theme = state.theme ?? {};
  const presets = state.themeChoices ?? [];
  const mode = theme.source ?? theme.mode ?? "system";
  const density = theme.density ?? "cozy";

  elements.settingsPresets.replaceChildren(
    ...presets.map((preset) =>
      settingsChoice(preset.name, theme.preset === preset.id, () =>
        chooseTheme({ preset: preset.id }),
      ),
    ),
  );
  elements.settingsModes.replaceChildren(
    ...[
      ["light", "Light"],
      ["dark", "Dark"],
      ["system", "Follow the system"],
    ].map(([value, label]) =>
      settingsChoice(label, mode === value, () => chooseTheme({ mode: value })),
    ),
  );
  elements.settingsDensities.replaceChildren(
    ...[
      ["compact", "Compact"],
      ["cozy", "Cozy"],
      ["comfortable", "Comfortable"],
    ].map(([value, label]) =>
      settingsChoice(label, density === value, () => chooseTheme({ density: value })),
    ),
  );
}

function renderSettingsHome() {
  const screens = state.screenList ?? [];
  if (screens.length === 0) {
    elements.settingsScreens.replaceChildren(element("p", "empty", "No Screens on this device."));
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const screen of screens) {
    const row = element("li", "settings-screen");
    const name = element("div", "settings-screen-name");
    name.append(element("span", "", screen.name));
    if (screen.home) name.append(element("span", "screen-badge", "Home"));
    if (screen.open) name.append(element("span", "screen-badge", "Open"));
    if (screen.readable === false) name.append(element("span", "screen-badge", "Unavailable"));
    row.append(name);

    const tools = element("div", "settings-screen-tools");
    const open = actionButton("Open", () => run(api.openScreen(screen.id)));
    open.setAttribute("aria-label", `Open ${screen.name}`);
    const home = actionButton(screen.home ? "This is Home" : "Set as Home", () =>
      run(api.setHomeScreen(screen.id)),
    );
    home.disabled = screen.home || screen.readable === false;
    home.setAttribute("aria-label", `Make ${screen.name} the Home Screen`);
    tools.append(open, home);
    row.append(tools);
    fragment.append(row);
  }
  elements.settingsScreens.replaceChildren(fragment);
}

function renderSettingsPacks() {
  if (elements.settingsApps === null) return;
  if (settingsLibrary === null) {
    settingsLibrary = mountLibraryAt(elements.settingsApps);
    return;
  }
  settingsLibrary.update(libraryProps());
}

/**
 * The host Settings surface.
 *
 * Appearance is host state, Home is a role over the Screen set, and Packs is the same
 * catalogue widget a Screen can hold. The page reads `state` and calls host actions; it
 * never keeps a preference or a document here.
 */
function renderSettings() {
  const surface = elements.settings;
  if (surface === null) return;
  const visible = settingsOpen && state.firstRun !== true;
  surface.hidden = !visible;
  if (!visible) return;

  for (const button of elements.settingsNav) {
    button.setAttribute("aria-pressed", String(button.dataset.section === settingsSection));
  }
  elements.settingsAppearance.hidden = settingsSection !== "appearance";
  elements.settingsHome.hidden = settingsSection !== "home";
  elements.settingsPacks.hidden = settingsSection !== "packs";

  if (settingsSection === "appearance") renderSettingsAppearance();
  else if (settingsSection === "home") renderSettingsHome();
  else renderSettingsPacks();
}

function openSettings(section) {
  settingsOpen = true;
  if (typeof section === "string" && SETTINGS_SECTIONS.includes(section)) {
    settingsSection = section;
  }
  paint();
  const active = [...elements.settingsNav].find(
    (button) => button.dataset.section === settingsSection,
  );
  active?.focus();
}

function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  paint();
}

function matchesWidgetQuery(choice) {
  const needle = widgetQuery.trim().toLowerCase();
  if (needle.length === 0) return true;
  return `${choice.title} ${choice.appId} ${choice.appName}`.toLowerCase().includes(needle);
}
function actionButton(label, onClick, className) {
  const button = element("button", className ? `action ${className}` : "action", label);
  button.type = "button";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick(button);
  });
  return button;
}

function appWidgetBody(widget) {
  const fragment = document.createDocumentFragment();
  fragment.append(element("p", "widget-meta", `From ${widget.appName}`));

  if (widget.fields.length === 0) {
    fragment.append(element("p", "widget-muted", "This widget declares no fields."));
  } else {
    const fields = element("div", "fields");
    for (const field of widget.fields) {
      const row = element("div", "field");
      const label = element("span", "field-label", field.label);
      row.append(label, element("span", "pill", field.type));
      if (field.required) row.append(element("span", "pill pill-required", "required"));
      fields.append(row);
    }
    fragment.append(fields);
  }

  if (widget.settings.length > 0) {
    const settings = element("div", "widget-settings");
    for (const setting of widget.settings) {
      settings.append(
        element("p", "widget-muted", `${setting.label}: ${setting.value || "not set"}`),
      );
    }
    fragment.append(settings);
  }
  if (widget.unknownSettings.length > 0) {
    fragment.append(
      element(
        "p",
        "widget-muted",
        `Saved settings this widget does not declare: ${widget.unknownSettings.join(", ")}.`,
      ),
    );
  }
  if (widget.issues.length > 0) {
    fragment.append(
      element("p", "card-warning", `Check this widget's settings: ${widget.issues.join("; ")}.`),
    );
  }
  if (widget.note !== null) fragment.append(element("p", "widget-note", widget.note));
  return fragment;
}

function sizeForCells(w, h) {
  if (w >= 4) return "full";
  if (w >= 2 && h >= 2) return "2x2";
  if (w >= 2) return "2x1";
  if (h >= 2) return "1x2";
  return "1x1";
}

let pendingRemove = null;

/** Remove asks once: a second press within four seconds is the confirmation. */
function requestRemove(registryId, button) {
  if (pendingRemove !== null) {
    clearTimeout(pendingRemove.timer);
    if (pendingRemove.registryId === registryId) {
      pendingRemove = null;
      runAction(api.removeWidget(registryId));
      return;
    }
    pendingRemove.button.textContent = "Remove";
    pendingRemove.button.classList.remove("action-confirm");
  }
  const timer = window.setTimeout(() => {
    button.textContent = "Remove";
    button.classList.remove("action-confirm");
    if (pendingRemove?.registryId === registryId) pendingRemove = null;
  }, 4000);
  pendingRemove = { registryId, button, timer };
  button.textContent = "Remove?";
  button.classList.add("action-confirm");
}

function beginDrag(event, tile, widget) {
  if (!editing || event.button !== 0) return;
  const grid = elements.widgets;
  if (grid.dataset.narrow === "true") return;
  const rect = grid.getBoundingClientRect();
  if (rect.width === 0) return;
  const cellW = rect.width / 4;
  const cellH = tile.offsetHeight + 14;
  const w = widget.w ?? 1;
  const h = widget.h ?? 1;
  const marker = element("div", "drop-marker");
  marker.setAttribute("aria-hidden", "true");
  grid.append(marker);
  tile.classList.add("dragging");
  let target = { x: widget.x ?? 0, y: widget.y ?? 0 };
  let done = false;

  const move = (moveEvent) => {
    const x = Math.max(0, Math.min(4 - w, Math.round((moveEvent.clientX - rect.left) / cellW)));
    const y = Math.max(0, Math.round((moveEvent.clientY - rect.top) / cellH));
    target = { x, y };
    marker.style.gridColumn = `${x + 1} / span ${w}`;
    marker.style.gridRow = `${y + 1} / span ${h}`;
  };
  const end = () => {
    if (done) return;
    done = true;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    marker.remove();
    tile.classList.remove("dragging");
    if (target.x !== (widget.x ?? 0) || target.y !== (widget.y ?? 0)) {
      runAction(api.placeWidget(widget.registryId, target.x, target.y));
    }
  };

  move(event);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  event.preventDefault();
}

function beginResize(event, tile, widget) {
  if (!editing || event.button !== 0) return;
  const grid = elements.widgets;
  if (grid.dataset.narrow === "true") return;
  const rect = grid.getBoundingClientRect();
  if (rect.width === 0) return;
  const cellW = rect.width / 4;
  const cellH = tile.offsetHeight + 14;
  const x = widget.x ?? 0;
  const y = widget.y ?? 0;
  const marker = element("div", "drop-marker");
  marker.setAttribute("aria-hidden", "true");
  grid.append(marker);
  tile.classList.add("dragging");
  let target = widget.size;
  let done = false;

  const move = (moveEvent) => {
    const w = Math.max(1, Math.min(4 - x, Math.round((moveEvent.clientX - rect.left) / cellW) - x));
    const h = Math.max(1, Math.min(2, Math.round((moveEvent.clientY - rect.top) / cellH) - y));
    target = sizeForCells(w, h);
    marker.style.gridColumn = `${x + 1} / span ${w}`;
    marker.style.gridRow = `${y + 1} / span ${h}`;
  };
  const end = () => {
    if (done) return;
    done = true;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    marker.remove();
    tile.classList.remove("dragging");
    if (target !== widget.size) runAction(api.resizeWidget(widget.registryId, target));
  };

  move(event);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  event.preventDefault();
}

function editControls(widget, index, total, embedded, tile) {
  const controls = element("div", "widget-edit");

  if (!embedded) {
    const drag = actionButton("\u28ff", () => {}, "widget-drag");
    drag.setAttribute("aria-label", `Move ${widget.title}`);
    drag.title = "Drag to move";
    drag.addEventListener("pointerdown", (event) => beginDrag(event, tile, widget));
    controls.append(drag);

    const earlier = actionButton("Move earlier", () =>
      runAction(api.moveWidget(widget.registryId, "earlier")),
    );
    earlier.disabled = index === 0;

    const later = actionButton("Move later", () =>
      runAction(api.moveWidget(widget.registryId, "later")),
    );
    later.disabled = index === total - 1;

    const size = element("select", "widget-size-select");
    size.setAttribute("aria-label", `Size for ${widget.title}`);
    for (const optionSize of SIZES) {
      const option = element("option", "", sizeLabel(optionSize));
      option.value = optionSize;
      option.selected = optionSize === widget.size;
      size.append(option);
    }
    size.addEventListener("change", () => {
      runAction(api.resizeWidget(widget.registryId, size.value));
    });

    controls.append(earlier, later, size);
  }

  const remove = actionButton(
    "Remove",
    () => requestRemove(widget.registryId, remove),
    "action-danger",
  );

  controls.append(remove);
  return controls;
}

/**
 * Place one tile on the four-cell grid.
 *
 * On a phone the layout is one column and every entry reports x/y 0; positioning there
 * would stack them all in row 1, so the renderer lets the grid flow instead.
 */
function placeTile(tile, entry, narrow) {
  if (narrow || entry.x === undefined || entry.y === undefined) return;
  tile.style.gridColumn = `${entry.x + 1} / span ${entry.w ?? 1}`;
  tile.style.gridRow = `${entry.y + 1} / span ${entry.h ?? 1}`;
}

function widgetTile(widget, index, total, embedded = false, narrow = false) {
  const tile = element("section", `widget widget-${widget.size} widget-${widget.source}`);
  tile.dataset.registryId = widget.registryId;
  placeTile(tile, widget, embedded || narrow);
  tile.setAttribute("role", "group");
  tile.setAttribute(
    "aria-label",
    embedded ? `${widget.title}, in a row` : `${widget.title}, ${sizeLabel(widget.size)}`,
  );
  if (editing) tile.tabIndex = 0;

  const head = element("div", "widget-head");
  const title = element("h2", "widget-title", widget.title);
  head.append(title);
  if (widget.source === "host") head.append(element("span", "pill pill-host", "Suite Desk"));
  if (widget.source === "app" && widget.appName !== null) {
    head.append(element("span", "pill", widget.appName));
  }
  if (widget.source === "unknown") head.append(element("span", "pill pill-refused", "unknown"));
  head.append(element("span", "widget-size", sizeLabel(widget.size)));
  tile.append(head);

  const body = element("div", "widget-body");
  if (widget.source === "host" && widget.registryId === "desk.apps") {
    screenLibrary = mountLibraryAt(body);
  } else if (widget.source === "host") {
    if (widget.note !== null) body.append(element("p", "widget-note", widget.note));
  } else if (widget.source === "app") {
    body.append(appWidgetBody(widget));
  } else {
    if (widget.note !== null) body.append(element("p", "widget-note", widget.note));
    if (widget.unknownSettings.length > 0) {
      body.append(
        element(
          "p",
          "widget-muted",
          `Saved settings kept with it: ${widget.unknownSettings.join(", ")}.`,
        ),
      );
    }
  }
  tile.append(body);

  if (editing) {
    tile.append(editControls(widget, index, total, embedded, tile));
    if (!embedded) {
      const grip = element("div", "widget-resize");
      grip.setAttribute("aria-hidden", "true");
      grip.title = "Drag to resize";
      grip.addEventListener("pointerdown", (event) => beginResize(event, tile, widget));
      tile.append(grip);
    }
    tile.addEventListener("keydown", (event) => {
      if (event.target !== tile) return;
      const removeButton = tile.querySelector(".action-danger");
      if (event.key === "Delete") {
        event.preventDefault();
        if (removeButton !== null) requestRemove(widget.registryId, removeButton);
        return;
      }
      if (embedded) return;
      if (event.key === "ArrowUp") {
        event.preventDefault();
        runAction(api.moveWidget(widget.registryId, "earlier"));
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        runAction(api.moveWidget(widget.registryId, "later"));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        const current = SIZES.indexOf(widget.size);
        const previous = SIZES[(current - 1 + SIZES.length) % SIZES.length];
        runAction(api.resizeWidget(widget.registryId, previous));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        runAction(api.resizeWidget(widget.registryId, nextSize(widget.size)));
      }
    });
  }

  return tile;
}

/**
 * Draw one row or carousel.
 *
 * The children are ordinary widget tiles in document order, so keyboard and screen
 * reader order are the visual order and no child traps focus. The CSS turns the track
 * into one snapping line at phone width, which is the responsive half the shared
 * layout model promises.
 */
function rowTile(row, narrow = false) {
  const section = element("section", `widget-row widget-${row.size}`);
  section.dataset.layout = row.layout;
  section.dataset.mode = row.mode;
  section.setAttribute("role", "group");
  section.setAttribute("aria-label", `Row of ${row.items.length} widgets`);
  placeTile(section, row, narrow);

  const track = element("div", "widget-row-track");
  for (const item of row.items) {
    const tile = widgetTile(item.widget, 0, 0, true);
    tile.classList.add("widget-row-item");
    tile.style.setProperty("--row-weight", String(item.weight));
    track.append(tile);
  }
  section.append(track);
  return section;
}

function renderWidgets(view) {
  const fragment = document.createDocumentFragment();
  elements.widgets.dataset.narrow = view.narrow ? "true" : "false";
  screenLibrary = null;
  view.widgets.forEach((entry, index) => {
    fragment.append(
      entry.kind === "row"
        ? rowTile(entry, view.narrow)
        : widgetTile(entry, index, view.widgets.length, false, view.narrow),
    );
  });
  if (view.widgets.length === 0) {
    if (view.id === state.homeScreenId) {
      const empty = element("section", "home-empty");
      empty.setAttribute("aria-label", "Empty Home");
      empty.append(element("p", "eyebrow", "Home"));
      empty.append(element("h2", "", "A clean start."));
      const packs = state.packs ?? [];
      const first = packs.find((pack) => pack.id === "canvas") ?? packs[0] ?? null;
      empty.append(
        element(
          "p",
          "lede",
          first === null
            ? "No apps are installed yet. Add one, then make a document or add a widget."
            : "Your apps are installed. Open one to make a document, or add a new widget.",
        ),
      );
      const actions = element("div", "home-empty-actions");
      if (first === null) {
        actions.append(
          actionButton("Install from a file…", () => run(api.installPack()), "action-primary"),
        );
        actions.append(actionButton("Choose an app", () => run(api.newTab())));
      } else {
        actions.append(
          actionButton(`Open ${first.name}`, () => run(api.openPack(first.id)), "action-primary"),
        );
        actions.append(actionButton("Create a document", () => run(api.newDocument(first.id))));
        actions.append(actionButton("Choose an app", () => run(api.newTab())));
      }
      empty.append(actions);
      fragment.append(empty);
    } else {
      fragment.append(element("p", "empty", "This Screen has no widgets. Choose Edit to add one."));
    }
  }
  /*
   * Keep the person's place across the rebuild.
   *
   * Every edit used to destroy the whole widget tree, so the focused tile vanished and the
   * next keypress went to the body: keyboard editing was unusable after one action. The
   * tile that was focused is recorded by registry id and given focus back below, so a run
   * of ↑ ↑ → Delete works without reaching for the mouse.
   */
  const focused = document.activeElement;
  const focusedRegistryId =
    focused instanceof HTMLElement && elements.widgets.contains(focused)
      ? (focused.closest(".widget")?.dataset.registryId ?? null)
      : null;

  // The tiles are new, so the library inside the old desk.apps body is released here.
  for (const library of [...libraries]) {
    if (elements.widgets.contains(library.container)) {
      library.unmount();
      libraries.delete(library);
    }
  }
  elements.widgets.replaceChildren(fragment);

  if (focusedRegistryId !== null && editing) {
    const restored = [...elements.widgets.querySelectorAll(".widget")].find(
      (tile) => tile.dataset.registryId === focusedRegistryId,
    );
    restored?.focus();
  }
}

function renderChoices(view) {
  const placed = new Set(view.widgets.flatMap(entryRegistryIds));
  const choices = view.choices.filter(
    (choice) => !placed.has(choice.registryId) && matchesWidgetQuery(choice),
  );
  elements.widgetChoice.replaceChildren();
  for (const choice of choices) {
    const option = element(
      "option",
      "",
      `${choice.title} — ${choice.appName} · ${sizeLabel(choice.size)}`,
    );
    option.value = choice.registryId;
    elements.widgetChoice.append(option);
  }
  if (choices.length === 0) {
    const option = element(
      "option",
      "",
      widgetQuery.trim().length === 0
        ? "Every available widget is already here"
        : `No widget matches “${widgetQuery.trim()}”`,
    );
    option.disabled = true;
    elements.widgetChoice.append(option);
  }
  elements.addWidget.disabled = choices.length === 0;
}

/**
 * The Screens manager.
 *
 * Home is a role, not a file name: Set Home changes which Screen the next launch opens.
 * The last Screen is kept, and deleting Home asks which Screen replaces it before the
 * button can run. The page draws only the list the host sends.
 */
function renderScreensPanel() {
  elements.screensToggle.textContent = managingScreens ? "Done" : "Screens";
  elements.screensToggle.setAttribute("aria-expanded", String(managingScreens));
  elements.screensPanel.hidden = !managingScreens;
  if (!managingScreens) return;

  elements.screensNote.hidden = state.screenManagerNote === null;
  elements.screensNote.textContent = state.screenManagerNote ?? "";
  elements.screensList.replaceChildren();

  const screens = state.screenList;
  for (const screen of screens) {
    const row = element("li", "screen-row");
    row.dataset.screenId = screen.id;

    const heading = element("div", "screen-row-heading");
    const badges = element("span", "screen-badges");
    if (screen.home) badges.append(element("span", "screen-badge", "Home"));
    if (screen.open) badges.append(element("span", "screen-badge", "Open"));
    heading.append(element("span", "screen-row-name", screen.name), badges);
    row.append(heading);

    const tools = element("div", "screen-row-tools");
    const open = actionButton("Open", () => runAction(api.openScreen(screen.id)));
    open.disabled = screen.open;
    open.setAttribute("aria-label", `Open ${screen.name}`);

    const home = actionButton("Set Home", () => runAction(api.setHomeScreen(screen.id)));
    home.disabled = screen.home;
    home.setAttribute("aria-label", `Make ${screen.name} the Home Screen`);

    const duplicate = actionButton("Duplicate", () => runAction(api.duplicateScreen(screen.id)));
    duplicate.setAttribute("aria-label", `Duplicate ${screen.name}`);

    const exportScreen = actionButton("Export", () => runAction(api.exportScreen(screen.id)));
    exportScreen.setAttribute("aria-label", `Export ${screen.name} as a .screen file`);

    const remove = actionButton(
      "Delete",
      () => runAction(api.deleteScreen(screen.id, null)),
      "action-danger",
    );
    const last = screens.length <= 1;
    remove.disabled = last;
    remove.setAttribute(
      "aria-label",
      last ? `Delete ${screen.name} (the last Screen cannot be deleted)` : `Delete ${screen.name}`,
    );

    tools.append(open, home, duplicate, exportScreen, remove);
    row.append(tools);

    const rename = element("div", "screen-rename");
    const input = element("input", "field screen-rename-input");
    input.value = screen.name;
    input.maxLength = 120;
    input.setAttribute("aria-label", `New name for ${screen.name}`);
    const renameButton = actionButton("Rename", () =>
      runAction(api.renameScreen(screen.id, input.value)),
    );
    renameButton.setAttribute("aria-label", `Rename ${screen.name}`);
    rename.append(input, renameButton);
    row.append(rename);

    if (screen.home && !last) {
      const replacement = element("div", "screen-replacement");
      replacement.append(
        element(
          "p",
          "screens-note",
          "Choose which Screen becomes Home before this one is deleted.",
        ),
      );
      const select = element("select", "screen-replacement-select");
      select.setAttribute("aria-label", `New Home in place of ${screen.name}`);
      for (const choice of screens) {
        if (choice.id === screen.id) continue;
        const option = element("option", null, choice.name);
        option.value = choice.id;
        select.append(option);
      }
      const confirm = actionButton(
        "Delete Home and use the chosen Screen",
        () => runAction(api.deleteScreen(screen.id, select.value)),
        "action-danger",
      );
      replacement.append(select, confirm);
      row.append(replacement);
    }

    elements.screensList.append(row);
  }

  if (screens.length <= 1) {
    elements.screensList.append(
      element(
        "li",
        "screens-note",
        "This is the last Screen. The host keeps it so there is always a surface to add another on.",
      ),
    );
  }
  elements.createScreen.disabled = false;
}

/**
 * The relay state the tray app used to own.
 *
 * This is host chrome and a read-only view: the page asks main to start or
 * stop and draws the answer. The address, pin and code are the values a person
 * copies; a crash is a sentence here rather than a silent exit.
 */
function updateSyncPanel() {
  if (elements.syncRoot === null) return;
  if (syncPanel === null) syncPanel = mountSyncPanel(elements.syncRoot, chromeActions());
  syncPanel.update({
    relay: { ...EMPTY_RELAY, ...(state.relay ?? {}) },
    visible: syncOpen && state.firstRun !== true,
  });
}

function updateFocus() {
  if (!shouldFocusSearch) return;
  if (state.surface !== "screen" || screenLibrary === null) return;
  shouldFocusSearch = false;
  screenLibrary.container.querySelector('input[type="search"]')?.focus();
}

function renderScreen() {
  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  const screenTab = active !== undefined && active.kind === "screen" ? active : null;
  const view =
    screenTab === null ? undefined : state.screens.find((s) => s.id === screenTab.screenId);
  const visible = state.surface === "screen" && screenTab !== null;

  elements.screen.hidden = !visible;
  elements.empty.hidden = state.surface !== "launcher";

  if (!visible) {
    editing = false;
    managingScreens = false;
    screenLibrary = null;
    return;
  }

  elements.notice.hidden = state.notice === null;
  elements.notice.textContent = state.notice ?? "";
  elements.reminderStatus.hidden = state.reminderStatus === null;
  elements.reminderStatus.textContent = state.reminderStatus ?? "";
  elements.screenName.textContent = view ? view.name : screenTab.title;
  elements.screenEyebrow.textContent = view ? "Screen" : "Unavailable screen";

  if (view === undefined || !view.available) {
    editing = false;
    managingScreens = false;
    elements.editToggle.hidden = true;
    elements.screensToggle.hidden = true;
    elements.screensPanel.hidden = true;
    elements.editBar.hidden = true;
    elements.widgets.replaceChildren(
      element(
        "p",
        "empty",
        `${screenTab.title} is not a screen this build has. The tab is kept so you can close it.`,
      ),
    );
    return;
  }

  elements.editToggle.hidden = false;
  elements.screensToggle.hidden = false;
  if (managingScreens) editing = false;
  elements.editToggle.textContent = editing ? "Done" : "Edit";
  elements.editToggle.setAttribute("aria-pressed", String(editing));
  elements.editBar.hidden = !editing;
  renderScreensPanel();
  renderChoices(view);
  renderWidgets(view);
  updateFocus();
}

function paint() {
  applyTheme();
  updateHostBar();
  updateSyncPanel();
  renderScreen();
  renderCommandSurface();
  renderSettings();
  updateFirstRun();

  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  document.body.dataset.surface = state.surface;
  document.title = active ? `${active.title} — Suite Desk` : "Suite Desk";
}

function bindChrome() {
  elements.openHome.addEventListener("click", openHomeTab);

  elements.commandClose.addEventListener("click", closeCommandSurface);
  elements.commandSurface.addEventListener("click", (event) => {
    if (event.target === elements.commandSurface) closeCommandSurface();
  });

  elements.settingsClose?.addEventListener("click", closeSettings);
  elements.settings?.addEventListener("click", (event) => {
    if (event.target === elements.settings) closeSettings();
  });
  for (const button of elements.settingsNav) {
    button.addEventListener("click", () => {
      const section = button.dataset.section;
      if (section === undefined || section === settingsSection) return;
      settingsSection = section;
      paint();
    });
  }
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

  elements.editToggle.addEventListener("click", () => {
    editing = !editing;
    managingScreens = false;
    paint();
  });

  elements.screensToggle.addEventListener("click", () => {
    managingScreens = !managingScreens;
    editing = false;
    paint();
  });

  elements.createScreen.addEventListener("click", () => {
    const name = elements.screenNewName.value.trim();
    if (name.length === 0) return;
    runAction(api.createScreen(name));
    elements.screenNewName.value = "";
  });

  elements.importScreen.addEventListener("click", () => runAction(api.importScreen()));

  elements.widgetSearch.addEventListener("input", () => {
    widgetQuery = elements.widgetSearch.value;
    paint();
  });
  elements.widgetSearch.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    elements.widgetSearch.value = "";
    widgetQuery = "";
    paint();
  });

  elements.addWidget.addEventListener("click", () => {
    const registryId = elements.widgetChoice.value;
    if (registryId.length === 0) return;
    runAction(api.addWidget(registryId));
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
