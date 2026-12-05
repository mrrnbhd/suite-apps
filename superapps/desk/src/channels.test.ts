import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CHROME_INSTALL_PROGRESS,
  CHROME_IPC,
  CHROME_OVERLAY_ACTION,
  CHROME_OVERLAY_CLOSED,
  CHROME_PICK,
  CHROME_STATE,
  MINIAPP_EVENT,
  MINIAPP_IPC,
  MINIAPP_PROJECTION,
  OVERLAY_IPC,
} from "./shared.js";

const here = dirname(fileURLToPath(import.meta.url));
const chrome = readFileSync(join(here, "preload", "chrome.cjs"), "utf8");
const overlay = readFileSync(join(here, "preload", "overlay.cjs"), "utf8");
const miniapp = readFileSync(join(here, "preload", "miniapp.cjs"), "utf8");

describe("the chrome bridge", () => {
  it.each(Object.entries(CHROME_IPC))(
    "names the %s channel exactly as shared.ts does",
    (_name, channel) => {
      expect(chrome).toContain(`"${channel}"`);
    },
  );

  it("exposes install and lifecycle as superapp chrome, never to a miniapp", () => {
    expect(chrome).toContain("installMiniapp: () =>");
    expect(chrome).toContain("installCatalogueMiniapp: (id, version) =>");
    expect(chrome).toContain("uninstallMiniapp: (id, version) =>");
    expect(miniapp).not.toContain("suite:shell:install-miniapp");
    expect(miniapp).not.toContain("suite:shell:install-catalogue-miniapp");
    expect(miniapp).not.toContain("suite:shell:uninstall-miniapp");
  });

  it("re-reads the catalogue on one superapp channel, never from a miniapp", () => {
    expect(chrome).toContain("refreshCatalogue: () =>");
    expect(chrome).toContain(`"${CHROME_IPC.refreshCatalogue}"`);
    expect(miniapp).not.toContain(CHROME_IPC.refreshCatalogue);
  });

  it("listens on the channel the main process broadcasts to", () => {
    expect(chrome).toContain(`"${CHROME_STATE}"`);
  });

  it("listens for install progress on both superapp renderers and never on a miniapp", () => {
    expect(chrome).toContain("onInstallProgress: (listener) =>");
    expect(chrome).toContain(`"${CHROME_INSTALL_PROGRESS}"`);
    expect(miniapp).not.toContain(CHROME_INSTALL_PROGRESS);
  });

  it("listens for the picker request and hands it to the page", () => {
    expect(chrome).toContain(`"${CHROME_PICK}"`);
    expect(chrome).toContain("onPick: (listener) =>");
  });

  it("exposes the one global the chrome page looks for", () => {
    expect(chrome).toContain('exposeInMainWorld("suiteShell"');
  });

  it("asks the superapp for an overlay and listens for the close and live action", () => {
    expect(chrome).toContain('"suite:shell:overlay-open"');
    expect(chrome).toContain('"suite:shell:overlay-close"');
    expect(chrome).toContain(`"${CHROME_OVERLAY_CLOSED}"`);
    expect(chrome).toContain("onOverlayClosed: (listener) =>");
    expect(chrome).toContain(`"${CHROME_OVERLAY_ACTION}"`);
    expect(chrome).toContain("onOverlayAction: (listener) =>");
  });

  it("gives the chrome bridge no overlay action or descriptor channel", () => {
    expect(chrome).not.toContain('"suite:overlay:action"');
    expect(chrome).not.toContain('"suite:overlay:show"');
  });
});

describe("the overlay bridge", () => {
  it.each([
    ["show", OVERLAY_IPC.show],
    ["hide", OVERLAY_IPC.hide],
    ["action", OVERLAY_IPC.action],
    ["closed", OVERLAY_IPC.closed],
    ["command", OVERLAY_IPC.command],
  ])("names the %s channel exactly as shared.ts does", (_name, channel) => {
    expect(overlay).toContain(`"${channel}"`);
  });

  it("keeps the chrome's open and close channels out of the overlay bridge", () => {
    expect(overlay).not.toContain(`"${OVERLAY_IPC.open}"`);
    expect(overlay).not.toContain(`"${OVERLAY_IPC.close}"`);
    expect(chrome).toContain(`"${OVERLAY_IPC.open}"`);
    expect(chrome).toContain(`"${OVERLAY_IPC.close}"`);
  });

  it("keeps the live command proxy out of the chrome bridge", () => {
    expect(chrome).not.toContain(`"${OVERLAY_IPC.command}"`);
    expect(overlay).toContain(`"${OVERLAY_IPC.command}"`);
  });

  it("exposes the one global the overlay page looks for", () => {
    expect(overlay).toContain('exposeInMainWorld("suiteOverlay"');
  });

  it("lets the overlay hear the install progress its Settings surface shows", () => {
    expect(overlay).toContain("onInstallProgress: (listener) =>");
    expect(overlay).toContain(`"${CHROME_INSTALL_PROGRESS}"`);
    expect(miniapp).not.toContain(CHROME_INSTALL_PROGRESS);
  });

  it("carries no superapp action or miniapp channel the overlay does not need", () => {
    expect(overlay).not.toContain("suite:shell:open-miniapp");
    expect(overlay).not.toContain("suite:documents:");
    expect(overlay).not.toContain("suite:miniapp:");
  });
});

describe("the miniapp bridge", () => {
  it.each(Object.entries(MINIAPP_IPC))(
    "names the %s channel exactly as shared.ts does",
    (_name, channel) => {
      expect(miniapp).toContain(`"${channel}"`);
    },
  );

  it.each(Object.entries(MINIAPP_PROJECTION))(
    "names the %s projection channel exactly as shared.ts does",
    (_name, channel) => {
      expect(miniapp).toContain(`"${channel}"`);
    },
  );

  it.each(Object.entries(MINIAPP_EVENT))(
    "names the %s miniapp event exactly as shared.ts does",
    (_name, channel) => {
      expect(miniapp).toContain(`"${channel}"`);
    },
  );

  it("exposes the one global a miniapp looks for", () => {
    expect(miniapp).toContain('exposeInMainWorld("suite"');
  });

  it("exposes the launch context as an async call", () => {
    expect(miniapp).toContain("launch: () => ipcRenderer.invoke");
  });

  it("exposes the files service under the miniapp-side method names", () => {
    expect(miniapp).toContain("files: {");
    for (const method of [
      "list",
      "stat",
      "mkdir",
      "read",
      "write",
      "rename",
      "remove",
      "backup",
      "lock",
      "pickOpen",
      "pickSave",
      "importFile",
      "importFolder",
    ]) {
      expect(miniapp).toContain(`${method}:`);
    }
  });

  it("exposes the library half of the documents service and the recent list", () => {
    expect(miniapp).toContain("documents: {");
    for (const method of ["reveal", "pendingChanges", "onChanged"]) {
      expect(miniapp).toContain(`${method}:`);
    }
    expect(miniapp).toContain("recents: {");
    expect(miniapp).toContain("forget:");
  });

  it("keeps an external handle's token out of the object the miniapp receives", () => {
    // The token lives in a WeakMap; the handle carries functions and `info`,
    // and only the bridge can spend it.
    expect(miniapp).toContain("issuedTokens.set(handle, issued.token)");
    expect(miniapp).not.toContain("token: issued.token");
  });

  it("does not hand a miniapp a filesystem or a process", () => {
    expect(miniapp).not.toMatch(/node:fs|node:path|require\("fs"\)|process\.binding/u);
    expect(miniapp).not.toMatch(/readFile|writeFile|resolve\(/u);
  });
});
