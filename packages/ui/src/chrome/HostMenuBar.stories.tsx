import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "../Button.js";
import { Modal } from "../Modal.js";
import { HostMenuBar, type HostMenuBarProps, type HostMenuBarSync } from "./HostMenuBar.js";
import { hostMenuBarActions, hostTabs } from "../../.storybook/workbench/chromeFixtures.js";

const localSync: HostMenuBarSync = {
  situation: "local",
  label: "Local only",
  tooltip: "The relay is off.",
  open: false,
};

const meta = {
  title: "Workbench/HostMenuBar",
  component: HostMenuBar,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: {
    tabs: hostTabs,
    activeTabId: "tab-home",
    sync: localSync,
    commandOpen: false,
    packKey: "tab-home",
    syncPanelId: "sync-panel",
    actions: hostMenuBarActions,
  },
} satisfies Meta<typeof HostMenuBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The one host bar at the desktop width, with the search trigger and the new-tab picker. */
export const Desktop: Story = {
  args: { openPicker: 1 },
  globals: { viewport: { value: "desktop" } },
  play: async () => {
    await expect(await screen.findByRole("listbox", { name: "Open a tab" })).toBeInTheDocument();
  },
};

/**
 * The picker is a dialog drawn over the page, so the host hears it as a popover too: the
 * open, and the close from the route that ended it. Desk hides the active pack view for
 * that span; a host whose packs are iframes in the page leaves the callback off.
 */
export const PickerSignalsTheHost: Story = {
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
 * A host with a Settings surface: the gear opens it, and closing it with Escape gives
 * focus back to the control that opened it.
 */
function SettingsHost(args: HostMenuBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <>
      <HostMenuBar
        {...args}
        actions={{ ...args.actions, openSettings: () => setSettingsOpen(true) }}
      />
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        label="Settings"
        size="sm"
      >
        <p className="text-[length:var(--text-body,13px)] text-[var(--ink-muted)]">
          Appearance, packs, sync and backups.
        </p>
        <Button className="mt-4" onClick={() => setSettingsOpen(false)}>
          Close
        </Button>
      </Modal>
    </>
  );
}

/**
 * The gear is the bar's own way into Settings: immediately after Sync, named for a screen
 * reader and titled with the same word. A host that passes no action draws no control.
 */
export const Settings: Story = {
  render: (args) => <SettingsHost {...args} />,
  play: async () => {
    const gear = screen.getByRole("button", { name: "Settings" });
    await userEvent.click(gear);
    await expect(await screen.findByRole("dialog", { name: "Settings" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    await expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
    await expect(gear).toHaveFocus();
  },
};

/** A tablet keeps both the tab strip and the search trigger in the host's own row. */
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
