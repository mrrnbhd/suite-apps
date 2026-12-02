/*
 * The overlay bridge.
 *
 * CommonJS because a sandboxed preload cannot use ESM. This page draws one bar surface
 * over the packs; it gets the descriptor to draw, one call for the chosen row and one
 * call for the close. It never names a path, a document or a pack.
 *
 * Channel names are spelled out; `channels.test.ts` fails if they drift from `src/shared.ts`.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("suiteOverlay", {
  action: (action) => ipcRenderer.invoke("suite:overlay:action", action),
  closed: (reason) => ipcRenderer.invoke("suite:overlay:closed", { reason }),
  onShow: (listener) => {
    ipcRenderer.on("suite:overlay:show", (_event, descriptor) => listener(descriptor));
  },
  onHide: (listener) => {
    ipcRenderer.on("suite:overlay:hide", () => listener());
  },
});
