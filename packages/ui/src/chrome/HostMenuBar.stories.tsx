import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen } from "storybook/test";
import { HostMenuBar, type HostMenuBarSync } from "./HostMenuBar.js";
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
