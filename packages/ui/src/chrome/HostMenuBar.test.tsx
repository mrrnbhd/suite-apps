import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HostMenuBar, type HostMenuBarActions, type HostMenuBarProps } from "./HostMenuBar.js";
import type { HostTab } from "./HostTabBar.js";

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

const tabs: readonly HostTab[] = [
  { id: "canvas", title: "Canvas", kind: "pack" },
  { id: "home", title: "Home", kind: "screen" },
];

function bar(overrides: Partial<HostMenuBarProps> = {}) {
  return (
    <HostMenuBar
      tabs={tabs}
      activeTabId="canvas"
      sync={{ situation: "local", label: "Local only", tooltip: "Off", open: false }}
      commandOpen={false}
      actions={actions()}
      {...overrides}
    />
  );
}

describe("the host menu bar's popovers", () => {
  afterEach(() => {
    cleanup();
  });

  it("wears the window icon's mark by default", () => {
    render(bar());
    expect(screen.getByTestId("suite-mark")).toBeInTheDocument();
  });

  it("reports the new-tab picker for as long as it is open", async () => {
    const onPopoverChange = vi.fn();
    render(bar({ onPopoverChange, openPicker: 1 }));

    await screen.findByRole("listbox", { name: "Open a tab" });
    await waitFor(() => expect(onPopoverChange).toHaveBeenLastCalledWith(true));

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(onPopoverChange).toHaveBeenLastCalledWith(false));
  });

  it("describes the new-tab picker to a host overlay and draws no dialog", async () => {
    const onOverlay = vi.fn();
    render(bar({ onOverlay, openPicker: 1 }));

    await waitFor(() =>
      expect(onOverlay).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "new-tab",
          trigger: "new-tab",
          data: { packs: [], screens: [], openDocuments: [] },
        }),
      ),
    );
    expect(screen.queryByRole("listbox", { name: "Open a tab" })).not.toBeInTheDocument();
  });

  it("reports the tab strip's own menu through the same signal", () => {
    const onPopoverChange = vi.fn();
    render(bar({ onPopoverChange }));
    expect(onPopoverChange).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole("button", { name: "All tabs" }));
    expect(onPopoverChange).toHaveBeenLastCalledWith(true);
  });

  it("marks the command trigger for focus return and reports the live overlay", () => {
    render(
      bar({
        commandOpen: false,
        overlayOpen: "command",
        onOverlay: vi.fn(),
      }),
    );

    const command = screen.getByTestId("command-bar");
    expect(command).toHaveAttribute("data-overlay-trigger", "command");
    expect(command).toHaveAttribute("aria-controls", "command-surface");
    expect(command).toHaveAttribute("aria-expanded", "true");
  });

  it("reports the inline Command Surface when the host has no overlay", () => {
    render(bar({ commandOpen: true }));

    expect(screen.getByTestId("command-bar")).toHaveAttribute("aria-expanded", "true");
  });
});

describe("the host menu bar's Settings control", () => {
  afterEach(() => {
    cleanup();
  });

  it("draws no control when the host has no Settings surface", () => {
    render(bar());

    expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("draws the gear immediately after Sync and hands the press to the host", () => {
    const openSettings = vi.fn();
    render(bar({ actions: { ...actions(), openSettings } }));

    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings).toHaveAttribute("title", "Settings");
    // The right cluster draws sync, then the host's own controls: Sync → Settings.
    expect(screen.getByTestId("sync-status").nextElementSibling).toBe(settings);

    fireEvent.click(settings);
    expect(openSettings).toHaveBeenCalledWith(settings);
  });
});
