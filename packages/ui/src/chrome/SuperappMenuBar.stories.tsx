import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import {
  libraryAppearance,
  screenSummaries,
  superappMenuBarActions,
  superappTabs,
  themeChoices,
} from "../../.storybook/workbench/chromeFixtures.js";
import { MiniappSettings, type MiniappSettingsSection } from "./MiniappSettings.js";
import {
  SuperappMenuBar,
  type SuperappMenuBarProps,
  type SuperappMenuBarSync,
} from "./SuperappMenuBar.js";

const localSync: SuperappMenuBarSync = {
  situation: "local",
  label: "Local only",
  tooltip: "The relay is off.",
  open: false,
};

const meta = {
  title: "Chrome/SuperappMenuBar",
  component: SuperappMenuBar,
  tags: ["miniapp:suite", "layer:superapp", "status:experimental"],
  args: {
    tabs: superappTabs,
    activeTabId: "tab-home",
    sync: localSync,
    commandOpen: false,
    miniappKey: "tab-home",
    syncPanelId: "sync-panel",
    actions: superappMenuBarActions,
  },
} satisfies Meta<typeof SuperappMenuBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The one superapp bar at the desktop width, with the search trigger and the new-tab picker. */
export const Desktop: Story = {
  args: { openPicker: 1 },
  globals: { viewport: { value: "desktop" } },
  play: async () => {
    await expect(await screen.findByRole("listbox", { name: "Open a tab" })).toBeInTheDocument();
  },
};

/**
 * The picker is a dialog drawn over the page, so an inline superapp hears it as a popover too:
 * the open, and the close from the route that ended it. Desk passes `onOverlay` instead
 * and draws the picker in the view above its miniapps; `onPopoverChange` is what the
 * failed-overlay fallback bar still uses when it has to draw inline. A superapp whose miniapps
 * are iframes in the page leaves both callbacks off.
 */
export const PickerSignalsTheSuperapp: Story = {
  args: { openPicker: 1, onPopoverChange: fn() },
  play: async ({ args }) => {
    await expect(await screen.findByRole("listbox", { name: "Open a tab" })).toBeInTheDocument();
    await waitFor(() => expect(args.onPopoverChange).toHaveBeenLastCalledWith(true));

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(args.onPopoverChange).toHaveBeenLastCalledWith(false));
    await expect(screen.queryByRole("dialog", { name: "New tab" })).not.toBeInTheDocument();
  },
};

/**
 * A superapp with a Settings surface: the gear is the opener, the real `MiniappSettings` is what
 * opens, and closing it — by Escape or by its own close button — returns focus to the gear.
 */
function SettingsSuperapp(args: SuperappMenuBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [section, setSection] = useState<MiniappSettingsSection>("appearance");
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setSettingsOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen]);

  return (
    <>
      <SuperappMenuBar
        {...args}
        actions={{
          ...args.actions,
          openSettings: (element) => {
            setTrigger(element);
            setSettingsOpen(true);
          },
        }}
      />
      <MiniappSettings
        open={settingsOpen}
        section={section}
        theme={{ preset: "suite", mode: "light", source: "system", density: "cozy" }}
        themeChoices={themeChoices}
        screens={screenSummaries}
        library={libraryAppearance}
        onSection={setSection}
        onClose={() => setSettingsOpen(false)}
        returnFocusTo={trigger}
        onSetTheme={() => {}}
        onOpenScreen={() => {}}
        onSetHomeScreen={() => {}}
      />
    </>
  );
}

/**
 * The gear is the bar's own way into Settings: immediately after Sync, named for a screen
 * reader and titled with the same word. A superapp that passes no action draws no control.
 * Both close routes leave the keyboard on the control that opened the surface.
 */
export const Settings: Story = {
  render: (args) => <SettingsSuperapp {...args} />,
  play: async () => {
    const gear = screen.getByRole("button", { name: "Settings" });

    await userEvent.click(gear);
    await expect(await screen.findByRole("dialog", { name: "Settings" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument(),
    );
    await expect(gear).toHaveFocus();

    await userEvent.click(gear);
    await userEvent.click(await screen.findByRole("button", { name: "Close settings" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument(),
    );
    await expect(gear).toHaveFocus();
  },
};

/** A tablet keeps both the tab strip and the search trigger in the superapp's own row. */
export const Tablet: Story = {
  globals: { viewport: { value: "tablet" } },
  play: async () => {
    await expect(screen.getByRole("banner", { name: "Suite" })).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: /Search or run a command/u })).toHaveAttribute(
      "aria-controls",
      "command-surface",
    );
  },
};

/** A phone: the same bar, with the active tab marked and the picker still one press away. */
export const Phone: Story = {
  globals: { viewport: { value: "phone" } },
  play: async () => {
    await expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "New tab" })).toBeInTheDocument();
  },
};
