import { createElement, useEffect, useState } from "react";
import { fireEvent, render, screen as view } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PackLibraryProps } from "./PackLibrary.js";
import { PackSettings, type PackSettingsProps, packSettingsSections } from "./PackSettings.js";
import type { ChromeTheme, ScreenSummary } from "./types.js";

const theme: ChromeTheme = {
  preset: "suite",
  mode: "dark",
  source: "system",
  density: "cozy",
};

const screen = (overrides: Partial<ScreenSummary> = {}): ScreenSummary => ({
  id: "desk-home",
  name: "Home",
  home: true,
  open: false,
  readable: true,
  ...overrides,
});

const library: PackLibraryProps = {
  packs: [],
  catalogue: [],
  catalogueSource: "The local catalogue directory is in use.",
  query: "",
  onQuery: vi.fn(),
  onOpenPack: vi.fn(),
  onInstallPack: vi.fn(),
  onReaskConsent: vi.fn(),
  onUninstallPack: vi.fn(),
  onAddPack: vi.fn(),
  onRotateKey: vi.fn(),
  onAddRevocation: vi.fn(),
};

function settingsProps(overrides: Partial<PackSettingsProps> = {}): PackSettingsProps {
  return {
    open: true,
    section: "appearance",
    theme,
    themeChoices: [
      { id: "suite", name: "Suite" },
      { id: "slate", name: "Slate" },
    ],
    screens: [screen()],
    library,
    onSection: vi.fn(),
    onClose: vi.fn(),
    onSetTheme: vi.fn(),
    onOpenScreen: vi.fn(),
    onSetHomeScreen: vi.fn(),
    ...overrides,
  };
}

function markup(overrides: Partial<PackSettingsProps> = {}): string {
  return renderToStaticMarkup(createElement(PackSettings, settingsProps(overrides)));
}

describe("the Settings surface", () => {
  it("keeps the dialog's ids, roles and labels", () => {
    const html = markup();
    for (const fragment of [
      'id="settings-surface"',
      'class="command-surface settings-surface"',
      'role="dialog"',
      'aria-modal="true"',
      'aria-labelledby="settings-title"',
      'id="settings-title"',
      "Host settings",
      "Close settings",
      'id="settings-nav"',
      'aria-label="Settings sections"',
      'data-section="appearance"',
      'data-section="home"',
      'data-section="packs"',
      'id="settings-appearance"',
      'id="settings-home"',
      'id="settings-packs"',
    ]) {
      expect(html).toContain(fragment);
    }
    expect(packSettingsSections).toEqual(["appearance", "home", "packs"]);
  });

  it("draws the three appearance choice groups from the resolved theme", () => {
    const html = markup();
    expect(html).toContain("Palette");
    expect(html).toContain("Brightness");
    expect(html).toContain("Density");
    for (const label of [
      "Suite",
      "Slate",
      "Light",
      "Dark",
      "Follow the system",
      "Compact",
      "Cozy",
      "Comfortable",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('class="action settings-choice is-selected"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(
      "The host applies this to every open app. A pack installed later opens in the same choice.",
    );
  });

  it("marks the current section and hides the other two", () => {
    const appearance = markup({ section: "appearance" });
    expect(appearance).toMatch(/id="settings-home"[^>]*hidden/u);
    expect(appearance).toMatch(/id="settings-packs"[^>]*hidden/u);
    expect(appearance).not.toMatch(/id="settings-appearance"[^>]*hidden/u);

    const home = markup({ section: "home" });
    expect(home).toMatch(/id="settings-appearance"[^>]*hidden/u);
    expect(home).not.toMatch(/id="settings-home"[^>]*hidden/u);
  });

  it("lists every Screen with its badges and actions", () => {
    const html = markup({
      section: "home",
      screens: [
        screen(),
        screen({ id: "focus", name: "Focus", home: false, open: true }),
        screen({ id: "lost", name: "Lost", home: false, readable: false }),
      ],
    });
    expect(html).toContain("Home is a role, not a fixed tab.");
    expect(html).toContain("This is Home");
    expect(html).toContain("Set as Home");
    expect(html).toContain("Unavailable");
    expect(html).toContain("Open");
    expect(html).toContain('aria-label="Set as Home: Focus"');
    expect(html).toContain('aria-label="Open Lost"');
    expect(html).toMatch(/disabled=""[^>]*aria-label="Set as Home: Lost"/u);
  });

  it("says so when the device has no Screens", () => {
    const html = markup({ section: "home", screens: [] });
    expect(html).toContain("No Screens on this device.");
  });

  it("draws the same pack library in Packs", () => {
    const html = markup({ section: "packs" });
    expect(html).toContain('id="settings-apps"');
    expect(html).toContain("apps-widget");
    expect(html).toContain("Add pack…");
    expect(html).toContain("The local catalogue directory is in use.");
  });

  it("is hidden when it is closed", () => {
    expect(markup({ open: false })).toMatch(/id="settings-surface"[^>]*hidden/u);
    expect(markup({ open: true })).not.toMatch(/id="settings-surface"[^>]*hidden/u);
  });
});

/**
 * A host in miniature: the bar's trigger, the surface it opened, and Escape. Both Desk and
 * Go render this exact pair, so the focus contract is proven here rather than assumed.
 */
function SettingsHost() {
  const [open, setOpen] = useState(true);
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button type="button" ref={setTrigger}>
        Settings
      </button>
      <PackSettings
        {...settingsProps()}
        open={open}
        onClose={() => setOpen(false)}
        returnFocusTo={trigger}
      />
    </>
  );
}

describe("closing Settings", () => {
  it("returns focus to the control that opened it", () => {
    render(<SettingsHost />);
    const trigger = view.getByRole("button", { name: "Settings" });

    fireEvent.click(view.getByRole("button", { name: "Close settings" }));

    expect(view.getByRole("dialog", { hidden: true })).toHaveAttribute("hidden");
    expect(trigger).toHaveFocus();
  });

  it("does the same when Escape closes it", () => {
    render(<SettingsHost />);
    const trigger = view.getByRole("button", { name: "Settings" });

    fireEvent.keyDown(document, { key: "Escape" });

    expect(view.getByRole("dialog", { hidden: true })).toHaveAttribute("hidden");
    expect(trigger).toHaveFocus();
  });

  it("does not move focus when the host named no opener", () => {
    function NoTrigger() {
      const [open, setOpen] = useState(true);
      return <PackSettings {...settingsProps()} open={open} onClose={() => setOpen(false)} />;
    }
    render(
      <>
        <button type="button">Elsewhere</button>
        <NoTrigger />
      </>,
    );
    const elsewhere = view.getByRole("button", { name: "Elsewhere" });
    elsewhere.focus();

    fireEvent.click(view.getByRole("button", { name: "Close settings" }));

    expect(view.getByRole("dialog", { hidden: true })).toHaveAttribute("hidden");
    expect(elsewhere).toHaveFocus();
  });
});
