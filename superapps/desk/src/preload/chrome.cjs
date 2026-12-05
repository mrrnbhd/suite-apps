/*
 * The chrome bridge.
 *
 * CommonJS because a sandboxed preload cannot use ESM. Channel names are spelled
 * out; `channels.test.ts` fails if they drift from `src/shared.ts`.
 *
 * The page can ask for state and name a tab or miniapp. It never names a path, a
 * document, or a process.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("suiteShell", {
  state: () => ipcRenderer.invoke("suite:shell:state"),
  chromeHeight: (height) => ipcRenderer.invoke("suite:shell:chrome-height", height),
  popover: (open) => ipcRenderer.invoke("suite:shell:popover", open),
  openMiniapp: (miniappId) => ipcRenderer.invoke("suite:shell:open-miniapp", miniappId),
  activateTab: (tabId) => ipcRenderer.invoke("suite:shell:activate-tab", tabId),
  closeTab: (tabId) => ipcRenderer.invoke("suite:shell:close-tab", tabId),
  tabMenu: (tabId) => ipcRenderer.invoke("suite:shell:tab-menu", tabId),
  newTab: () => ipcRenderer.invoke("suite:shell:new-tab"),
  home: () => ipcRenderer.invoke("suite:shell:home"),
  picker: () => ipcRenderer.invoke("suite:shell:picker"),
  overlayOpen: (descriptor) => ipcRenderer.invoke("suite:shell:overlay-open", descriptor),
  overlayClose: () => ipcRenderer.invoke("suite:shell:overlay-close"),
  openDocument: (miniappId, documentId) =>
    ipcRenderer.invoke("suite:shell:open-document", miniappId, documentId),
  newDocument: (miniappId) => ipcRenderer.invoke("suite:shell:new-document", miniappId),
  reloadTab: (tabId) => ipcRenderer.invoke("suite:shell:reload-tab", tabId),
  miniappMenuAction: (action) => ipcRenderer.invoke("suite:shell:miniapp-menu-action", action),
  openExternal: (url) => ipcRenderer.invoke("suite:shell:open-external", url),
  installMiniapp: () => ipcRenderer.invoke("suite:shell:install-miniapp"),
  installCatalogueMiniapp: (id, version) =>
    ipcRenderer.invoke("suite:shell:install-catalogue-miniapp", id, version),
  installFirstRunMiniapp: (id, version) =>
    ipcRenderer.invoke("suite:shell:install-first-run-miniapp", id, version),
  completeFirstRun: () => ipcRenderer.invoke("suite:shell:complete-first-run"),
  refreshCatalogue: () => ipcRenderer.invoke("suite:shell:refresh-catalogue"),
  setTheme: (choice) => ipcRenderer.invoke("suite:shell:set-theme", choice),
  reaskConsent: (miniappId, capability) =>
    ipcRenderer.invoke("suite:shell:reask-consent", miniappId, capability),
  importRevocation: () => ipcRenderer.invoke("suite:shell:import-revocation"),
  rotatePublisher: () => ipcRenderer.invoke("suite:shell:rotate-publisher"),
  uninstallMiniapp: (id, version) =>
    ipcRenderer.invoke("suite:shell:uninstall-miniapp", id, version),
  addWidget: (registryId) => ipcRenderer.invoke("suite:shell:add-widget", registryId),
  removeWidget: (registryId) => ipcRenderer.invoke("suite:shell:remove-widget", registryId),
  moveWidget: (registryId, direction) =>
    ipcRenderer.invoke("suite:shell:move-widget", registryId, direction),
  resizeWidget: (registryId, size) =>
    ipcRenderer.invoke("suite:shell:resize-widget", registryId, size),
  placeWidget: (registryId, x, y) =>
    ipcRenderer.invoke("suite:shell:place-widget", registryId, x, y),
  undoScreenWidget: () => ipcRenderer.invoke("suite:shell:undo-screen-widget"),
  reorderWidget: (registryId, beforeRegistryId) =>
    ipcRenderer.invoke("suite:shell:reorder-widget", registryId, beforeRegistryId),
  createScreen: (name) => ipcRenderer.invoke("suite:shell:create-screen", name),
  renameScreen: (screenId, name) => ipcRenderer.invoke("suite:shell:rename-screen", screenId, name),
  duplicateScreen: (screenId) => ipcRenderer.invoke("suite:shell:duplicate-screen", screenId),
  deleteScreen: (screenId, replacementId) =>
    ipcRenderer.invoke("suite:shell:delete-screen", screenId, replacementId),
  setHomeScreen: (screenId) => ipcRenderer.invoke("suite:shell:set-home-screen", screenId),
  openScreen: (screenId) => ipcRenderer.invoke("suite:shell:open-screen", screenId),
  exportScreen: (screenId) => ipcRenderer.invoke("suite:shell:export-screen", screenId),
  importScreen: () => ipcRenderer.invoke("suite:shell:import-screen"),
  relayStart: () => ipcRenderer.invoke("suite:shell:relay-start"),
  relayStop: () => ipcRenderer.invoke("suite:shell:relay-stop"),
  commandList: (query, mode, miniappId, scope) =>
    ipcRenderer.invoke("suite:shell:command-list", query, mode, miniappId, scope),
  commandInvoke: (commandId, scope, args) =>
    ipcRenderer.invoke("suite:shell:command-invoke", commandId, scope, args),
  commandScopes: (miniappId) => ipcRenderer.invoke("suite:shell:command-scopes", miniappId),
  commandItems: (miniappId, scopeId, limit) =>
    ipcRenderer.invoke("suite:shell:command-items", miniappId, scopeId, limit),
  commandCapture: (miniappId, scopeId, values) =>
    ipcRenderer.invoke("suite:shell:command-capture", miniappId, scopeId, values),
  commandOpen: (miniappId, scopeId, itemId) =>
    ipcRenderer.invoke("suite:shell:command-open", miniappId, scopeId, itemId),
  commandSearch: (query, scope) => ipcRenderer.invoke("suite:shell:command-search", query, scope),
  commandOpenLink: (link) => ipcRenderer.invoke("suite:shell:command-open-link", link),
  commandClearRecents: () => ipcRenderer.invoke("suite:shell:command-clear-recents"),
  backupExport: (passphrase) => ipcRenderer.invoke("suite:shell:backup-export", passphrase),
  backupChoose: () => ipcRenderer.invoke("suite:shell:backup-choose"),
  backupInspect: (token, passphrase) =>
    ipcRenderer.invoke("suite:shell:backup-inspect", token, passphrase),
  backupRestore: (request) => ipcRenderer.invoke("suite:shell:backup-restore", request),
  reset: () => ipcRenderer.invoke("suite:shell:reset"),
  onState: (listener) => {
    ipcRenderer.on("suite:shell:state-changed", (_event, state) => listener(state));
  },
  /**
   * The stage of a catalogue install this page started. The listener returns its own
   * removal so a surface that unmounts stops receiving a finished install.
   */
  onInstallProgress: (listener) => {
    const handler = (_event, update) => listener(update);
    ipcRenderer.on("suite:shell:install-progress", handler);
    return () => ipcRenderer.removeListener("suite:shell:install-progress", handler);
  },
  onPick: (listener) => {
    ipcRenderer.on("suite:shell:pick", () => listener());
  },
  onOpenSettings: (listener) => {
    ipcRenderer.on("suite:shell:open-settings", (_event, section) => listener(section));
  },
  onOverlayClosed: (listener) => {
    ipcRenderer.on("suite:shell:overlay-closed", (_event, message) => listener(message));
  },
  onOverlayAction: (listener) => {
    ipcRenderer.on("suite:shell:overlay-action", (_event, action) => listener(action));
  },
});
