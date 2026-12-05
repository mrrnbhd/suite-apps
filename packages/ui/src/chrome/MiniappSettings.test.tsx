import { fireEvent, render, screen as view } from "@testing-library/react";
import { createElement, useEffect, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MiniappLibraryProps } from "./MiniappLibrary.js";
import {
  type BackupSummaryView,
  MiniappSettings,
  type MiniappSettingsDataProps,
  type MiniappSettingsProps,
  miniappSettingsSections,
} from "./MiniappSettings.js";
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

const library: MiniappLibraryProps = {
  miniapps: [],
  catalogue: [],
  cataloguePresent: true,
  catalogueSource: "The local catalogue directory is in use.",
  query: "",
  onQuery: vi.fn(),
  onOpenMiniapp: vi.fn(),
  onInstallMiniapp: vi.fn(),
  onReaskConsent: vi.fn(),
  onUninstallMiniapp: vi.fn(),
  onAddMiniapp: vi.fn(),
  onRotateKey: vi.fn(),
  onAddRevocation: vi.fn(),
};

function settingsProps(overrides: Partial<MiniappSettingsProps> = {}): MiniappSettingsProps {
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

function markup(overrides: Partial<MiniappSettingsProps> = {}): string {
  return renderToStaticMarkup(createElement(MiniappSettings, settingsProps(overrides)));
}

const backupSummary: BackupSummaryView = {
  createdAt: 1_700_000_000_000,
  bytes: 4096,
  documents: 2,
  miniappFiles: 1,
  state: 5,
  identity: 1,
  installedMiniapps: [
    { id: "planner", publisher: "suite", version: "1.0.0", capabilities: ["documents"] },
  ],
};

function backupProps(overrides: Partial<MiniappSettingsDataProps> = {}): MiniappSettingsDataProps {
  return {
    busy: false,
    notice: null,
    selected: null,
    onExport: vi.fn(),
    onChooseRestore: vi.fn(),
    onInspect: vi.fn(),
    onRestore: vi.fn(),
    onCancelRestore: vi.fn(),
    resetBusy: false,
    resetNotice: null,
    onReset: vi.fn(),
    ...overrides,
  };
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
      'class="settings-body',
      "Close settings",
      'id="settings-nav"',
      'aria-label="Settings sections"',
      'data-section="appearance"',
      'data-section="home"',
      'data-section="miniapps"',
      'id="settings-appearance"',
      'id="settings-home"',
      'id="settings-miniapps"',
    ]) {
      expect(html).toContain(fragment);
    }
    expect(miniappSettingsSections).toEqual(["appearance", "home", "miniapps", "data"]);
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
      "The superapp applies this to every open app. A miniapp installed later opens in the same choice.",
    );
  });

  it("marks the current section and hides the other two", () => {
    const appearance = markup({ section: "appearance" });
    expect(appearance).toMatch(/id="settings-home"[^>]*hidden/u);
    expect(appearance).toMatch(/id="settings-miniapps"[^>]*hidden/u);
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

  it("draws the same miniapp library in Miniapps", () => {
    const html = markup({ section: "miniapps" });
    expect(html).toContain('id="settings-apps"');
    expect(html).toContain("apps-widget");
    expect(html).toContain("Add from a file…");
    expect(html).toContain("The local catalogue directory is in use.");
  });

  it("draws superapp chrome inside the dialog and focuses the app a toast named", () => {
    const html = markup({
      section: "miniapps",
      toast: <p>Canvas updated to 0.5.0.</p>,
      focusMiniappId: "canvas",
    });
    expect(html).toContain("Canvas updated to 0.5.0.");
    expect(html).toContain('data-testid="miniapp-library"');
  });

  it("lets a toast put focus on the record instead of the section tab", () => {
    const packed: MiniappLibraryProps = {
      ...library,
      miniapps: [
        {
          id: "canvas",
          name: "Canvas",
          version: "0.4.0",
          description: "Boards, cards and the book reader.",
          capabilities: ["documents"],
          source: "installed",
          publisher: { id: "suite", fingerprint: "aa:bb" },
          update: null,
          olderVersions: [],
          denials: [],
        },
      ],
    };
    render(
      <MiniappSettings
        {...settingsProps({ section: "miniapps", library: packed })}
        focusMiniappId="canvas"
      />,
    );
    const record = view.getByLabelText("App record");
    expect(record).toHaveTextContent("Canvas");
    expect(record).toHaveFocus();
    expect(view.getByRole("button", { name: "Miniapps" })).not.toHaveFocus();
  });

  it("is hidden when it is closed", () => {
    expect(markup({ open: false })).toMatch(/id="settings-surface"[^>]*hidden/u);
    expect(markup({ open: true })).not.toMatch(/id="settings-surface"[^>]*hidden/u);
  });
});

/**
 * A superapp in miniature: the bar's trigger, the surface it opened, and Escape. Both Desk and
 * Go render this exact pair, so the focus contract is proven here rather than assumed.
 */
function SettingsSuperapp() {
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
      <MiniappSettings
        {...settingsProps()}
        open={open}
        onClose={() => setOpen(false)}
        returnFocusTo={trigger}
      />
    </>
  );
}

describe("the Backup section", () => {
  it("appears only when the superapp provides it", () => {
    expect(markup()).not.toContain('data-section="data"');
    const html = markup({ section: "data", data: backupProps() });
    expect(html).toContain('data-section="data"');
    expect(html).toContain("Backup");
    expect(html).toContain('id="settings-data"');
    expect(html).not.toMatch(/id="settings-data"[^>]*hidden/u);
  });

  it("requires a matching passphrase before export", () => {
    const onExport = vi.fn();
    render(
      <MiniappSettings {...settingsProps({ section: "data", data: backupProps({ onExport }) })} />,
    );
    const button = view.getByRole("button", { name: "Export a backup" });
    expect(button).toBeDisabled();
    fireEvent.change(view.getByLabelText("Export passphrase"), {
      target: { value: "longenough" },
    });
    expect(button).toBeDisabled();
    fireEvent.change(view.getByLabelText("Confirm passphrase"), {
      target: { value: "different" },
    });
    expect(view.getByText("The passphrases do not match.")).toBeInTheDocument();
    expect(button).toBeDisabled();
    fireEvent.change(view.getByLabelText("Confirm passphrase"), {
      target: { value: "longenough" },
    });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onExport).toHaveBeenCalledWith("longenough");
  });

  it("can reveal and re-hide an export passphrase", () => {
    render(<MiniappSettings {...settingsProps({ section: "data", data: backupProps() })} />);
    const input = view.getByLabelText("Export passphrase");
    expect(input).toHaveAttribute("type", "password");
    fireEvent.click(view.getByRole("button", { name: "Show export passphrase" }));
    expect(input).toHaveAttribute("type", "text");
    fireEvent.click(view.getByRole("button", { name: "Hide export passphrase" }));
    expect(input).toHaveAttribute("type", "password");
  });

  it("shows the bundle summary and requires the replace confirmation", () => {
    const onRestore = vi.fn();
    render(
      <MiniappSettings
        {...settingsProps({
          section: "data",
          data: backupProps({
            selected: { name: "suite-backup.suitebackup", summary: backupSummary },
            onRestore,
          }),
        })}
      />,
    );
    expect(view.getByText(/2 documents/u)).toBeInTheDocument();
    expect(view.getByText(/Installed apps recorded: planner 1\.0\.0/u)).toBeInTheDocument();
    const restore = view.getByRole("button", { name: "Restore this backup" });
    expect(restore).toBeDisabled();
    fireEvent.change(view.getByLabelText("Restore passphrase"), {
      target: { value: "passphrase" },
    });
    expect(restore).toBeDisabled();
    fireEvent.click(view.getByLabelText(/I understand this replaces/u));
    expect(restore).toBeEnabled();
    fireEvent.click(view.getByLabelText(/Replace this device's identity/u));
    fireEvent.click(restore);
    expect(onRestore).toHaveBeenCalledWith({
      passphrase: "passphrase",
      includeIdentity: true,
      confirmReplace: true,
    });
  });

  it("asks the superapp to choose and inspect a file before restoring", () => {
    const onChooseRestore = vi.fn();
    const onInspect = vi.fn();
    const { rerender } = render(
      <MiniappSettings
        {...settingsProps({
          section: "data",
          data: backupProps({ onChooseRestore, onInspect }),
        })}
      />,
    );
    fireEvent.click(view.getByRole("button", { name: "Choose a backup…" }));
    expect(onChooseRestore).toHaveBeenCalled();

    rerender(
      <MiniappSettings
        {...settingsProps({
          section: "data",
          data: backupProps({
            selected: { name: "backup.suitebackup", summary: null },
            onInspect,
          }),
        })}
      />,
    );
    fireEvent.change(view.getByLabelText("Restore passphrase"), {
      target: { value: "passphrase" },
    });
    fireEvent.click(view.getByRole("button", { name: "Open this backup" }));
    expect(onInspect).toHaveBeenCalledWith("passphrase");
  });

  it("clears the passphrase when the surface closes", () => {
    function BackupSuperapp() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen(false)}>
            Close
          </button>
          <button type="button" onClick={() => setOpen(true)}>
            Reopen
          </button>
          <MiniappSettings
            {...settingsProps({ section: "data", open, data: backupProps() })}
            onClose={() => setOpen(false)}
          />
        </>
      );
    }
    render(<BackupSuperapp />);
    fireEvent.change(view.getByLabelText("Export passphrase"), {
      target: { value: "secret-passphrase" },
    });
    expect(view.getByLabelText("Export passphrase")).toHaveValue("secret-passphrase");
    fireEvent.click(view.getByRole("button", { name: "Close" }));
    fireEvent.click(view.getByRole("button", { name: "Reopen" }));
    expect(view.getByLabelText("Export passphrase")).toHaveValue("");
  });

  it("shows a superapp notice without exposing a passphrase", () => {
    const html = markup({
      section: "data",
      data: backupProps({ notice: "Wrote suite-backup-2026-12-03.suitebackup." }),
    });
    expect(html).toContain("Wrote suite-backup-2026-12-03.suitebackup.");
  });
});

describe("the Reset Suite block", () => {
  it("names what a reset removes and what stays", () => {
    const html = markup({ section: "data", data: backupProps() });
    expect(html).toContain("Reset Suite");
    for (const word of [
      "documents",
      "app files",
      "consent and publisher trust",
      "Screens",
      "theme and settings",
      "recents",
      "reminders",
      "installed apps",
      "device identity",
    ]) {
      expect(html).toContain(word);
    }
    expect(html).toContain("The app code stays.");
    expect(html).toContain("Export a backup first");
  });

  it("requires the confirmation before the destructive action", () => {
    const onReset = vi.fn();
    render(
      <MiniappSettings {...settingsProps({ section: "data", data: backupProps({ onReset }) })} />,
    );
    fireEvent.click(view.getByRole("button", { name: "Reset Suite…" }));

    const reset = view.getByRole("button", { name: "Reset Suite" });
    const checkbox = view.getByLabelText(/I understand Reset Suite removes/u);
    expect(reset).toBeDisabled();
    expect(checkbox).toHaveFocus();
    fireEvent.click(checkbox);
    expect(reset).toBeEnabled();
    fireEvent.click(reset);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("cancels back to the entry point and keeps the change undone", () => {
    const onReset = vi.fn();
    render(
      <MiniappSettings {...settingsProps({ section: "data", data: backupProps({ onReset }) })} />,
    );
    const entry = view.getByRole("button", { name: "Reset Suite…" });
    fireEvent.click(entry);
    fireEvent.click(view.getByRole("button", { name: "Cancel" }));

    expect(onReset).not.toHaveBeenCalled();
    expect(view.getByRole("button", { name: "Reset Suite…" })).toHaveFocus();
    expect(view.queryByRole("button", { name: "Reset Suite" })).not.toBeInTheDocument();
  });

  it("shows a failure sentence in place and stays usable", () => {
    render(
      <MiniappSettings
        {...settingsProps({
          section: "data",
          data: backupProps({
            resetNotice: "The data could not be cleared. Nothing was changed.",
          }),
        })}
      />,
    );
    expect(view.getByRole("alert")).toHaveTextContent(
      "The data could not be cleared. Nothing was changed.",
    );
    expect(view.getByRole("button", { name: "Reset Suite…" })).toBeEnabled();
  });
});

describe("closing Settings", () => {
  it("returns focus to the control that opened it", () => {
    render(<SettingsSuperapp />);
    const trigger = view.getByRole("button", { name: "Settings" });

    fireEvent.click(view.getByRole("button", { name: "Close settings" }));

    expect(view.getByRole("dialog", { hidden: true })).toHaveAttribute("hidden");
    expect(trigger).toHaveFocus();
  });

  it("does the same when Escape closes it", () => {
    render(<SettingsSuperapp />);
    const trigger = view.getByRole("button", { name: "Settings" });

    fireEvent.keyDown(document, { key: "Escape" });

    expect(view.getByRole("dialog", { hidden: true })).toHaveAttribute("hidden");
    expect(trigger).toHaveFocus();
  });

  it("does not move focus when the superapp named no opener", () => {
    function NoTrigger() {
      const [open, setOpen] = useState(true);
      return <MiniappSettings {...settingsProps()} open={open} onClose={() => setOpen(false)} />;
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
