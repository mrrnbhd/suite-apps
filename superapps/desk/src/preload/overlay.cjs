/*
 * The overlay bridge.
 *
 * CommonJS because a sandboxed preload cannot use ESM. This page draws one bar surface
 * over the miniapps; it gets the descriptor to draw, one call for the chosen row, one call
 * for the close and one validated proxy request for the live Command Surface. It never
 * names a path, a document or a miniapp.
 *
 * Channel names are spelled out; `channels.test.ts` fails if they drift from `src/shared.ts`.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("suiteOverlay", {
  action: (action) => ipcRenderer.invoke("suite:overlay:action", action),
  closed: (reason) => ipcRenderer.invoke("suite:overlay:closed", { reason }),
  command: (request) => ipcRenderer.invoke("suite:overlay:command", request),
  backupExport: (passphrase) => ipcRenderer.invoke("suite:overlay:backup-export", passphrase),
  backupChoose: () => ipcRenderer.invoke("suite:overlay:backup-choose"),
  backupInspect: (token, passphrase) =>
    ipcRenderer.invoke("suite:overlay:backup-inspect", token, passphrase),
  backupRestore: (request) => ipcRenderer.invoke("suite:overlay:backup-restore", request),
  reset: () => ipcRenderer.invoke("suite:overlay:reset"),
  onShow: (listener) => {
    ipcRenderer.on("suite:overlay:show", (_event, descriptor) => listener(descriptor));
  },
  onHide: (listener) => {
    ipcRenderer.on("suite:overlay:hide", () => listener());
  },
  /**
   * The stage of a catalogue install Settings started. The same channel the chrome page
   * listens on; the overlay is the visible surface while its own install runs.
   */
  onInstallProgress: (listener) => {
    const handler = (_event, update) => listener(update);
    ipcRenderer.on("suite:shell:install-progress", handler);
    return () => ipcRenderer.removeListener("suite:shell:install-progress", handler);
  },
});
