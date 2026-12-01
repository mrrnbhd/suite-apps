import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HostMenuBar, type HostMenuBarActions } from "./HostMenuBar.js";

function actions(): HostMenuBarActions {
  return {
    activate: vi.fn(),
    close: vi.fn(),
    tabMenu: vi.fn(),
    newTab: vi.fn(),
    home: vi.fn(),
    settings: vi.fn(),
    openCommands: vi.fn(),
    toggleSync: vi.fn(),
    packMenuAction: vi.fn(),
    picker: {
      load: () => Promise.resolve({ packs: [], screens: [], openDocuments: [] }),
      openPack: vi.fn(),
      openDocument: vi.fn(),
      newDocument: vi.fn(),
      openScreen: vi.fn(),
      newScreen: vi.fn(),
    },
  };
}

function markup(syncPanelId?: string): string {
  return renderToStaticMarkup(
    createElement(HostMenuBar, {
      tabs: [],
      activeTabId: null,
      sync: { situation: "local", label: "Local only", tooltip: "Off", open: false },
      commandOpen: false,
      ...(syncPanelId === undefined ? {} : { syncPanelId }),
      actions: actions(),
    }),
  );
}

describe("the host menu bar", () => {
  it("points the sync pill at the host's panel when it has one", () => {
    const html = markup("sync-panel");
    expect(html).toContain('aria-controls="sync-panel"');
  });

  it("omits a sync panel id a host without that surface does not own", () => {
    expect(markup()).not.toContain('aria-controls="sync-panel"');
  });
});
