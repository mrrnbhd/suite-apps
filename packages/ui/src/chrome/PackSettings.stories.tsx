import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";
import {
  libraryAppearance,
  screenSummaries,
  themeChoices,
} from "../../.storybook/workbench/chromeFixtures.js";
import {
  type BackupSummaryView,
  PackSettings,
  type PackSettingsDataProps,
  type PackSettingsProps,
} from "./PackSettings.js";
import { PackToast } from "./PackToast.js";
import type { PackInstallNotice } from "./types.js";

/** The host state the settings page edits, held here so a press visibly applies. */
function StatefulSettings(args: PackSettingsProps) {
  const [section, setSection] = useState(args.section);
  const [theme, setTheme] = useState(args.theme);
  const [query, setQuery] = useState(args.library.query);
  return (
    <PackSettings
      {...args}
      section={section}
      theme={theme}
      library={{ ...args.library, query, onQuery: setQuery }}
      onSection={setSection}
      onSetTheme={(choice) =>
        setTheme({
          ...theme,
          preset: choice.preset,
          source: choice.mode,
          density: choice.density,
        })
      }
    />
  );
}

const meta = {
  title: "Chrome/PackSettings",
  component: PackSettings,
  tags: ["pack:suite", "layer:host", "status:experimental"],
  args: {
    open: true,
    section: "appearance",
    theme: {
      preset: "suite",
      mode: "light",
      source: "system",
      density: "cozy",
    },
    themeChoices,
    screens: screenSummaries,
    library: libraryAppearance,
    onSection: () => {},
    onClose: () => {},
    onSetTheme: () => {},
    onOpenScreen: () => {},
    onSetHomeScreen: () => {},
  },
  render: (args) => <StatefulSettings {...args} />,
} satisfies Meta<typeof PackSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Appearance at the desktop width: palette, brightness and density in three groups. */
export const Desktop: Story = {
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Solarized" }));
    await expect(
      canvas.getByRole("button", { name: "Solarized" }),
    ).toHaveAttribute("aria-pressed", "true");
  },
};

/** The Home role at the tablet width: every Screen, its badges and the two actions. */
export const HomeTab: Story = {
  args: { section: "home" },
  globals: { viewport: { value: "tablet" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/Home is a role, not a fixed tab\./u),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Set as Home: Week 49" }),
    ).toBeEnabled();
  },
};

/** Packs at the desktop width: the rail, the list and the selected app's record. */
export const PacksDesktop: Story = {
  args: { section: "packs" },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("App record")).toHaveTextContent(
      "Canvas",
    );
    await expect(canvas.getByRole("button", { name: "Update Canvas to v0.5.0" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Planner/u }));
    await expect(canvas.getByLabelText("App record")).toHaveTextContent(
      "Planner",
    );
  },
};

const toastNotice: PackInstallNotice = {
  kind: "update",
  id: "canvas",
  name: "Canvas",
  version: "0.5.0",
  opened: false,
  kept: false,
  at: 1,
};

/** The folded-rail tablet at 900×800: an 860px box and the tight row. */
export const PacksTablet: Story = {
  args: { section: "packs" },
  globals: { viewport: { value: "tabletLedger" } },
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector(".settings-box");
    const nav = canvasElement.querySelector(".settings-nav");
    const row = canvasElement.querySelector(".pack-ledger-rows > div");
    expect(box).not.toBeNull();
    expect(nav).not.toBeNull();
    expect(row).not.toBeNull();
    expect(Math.round(box?.getBoundingClientRect().width ?? 0)).toBe(860);
    expect(getComputedStyle(nav as Element).flexDirection).toBe("row");
    expect(row?.textContent).not.toContain("→");
  },
};

/** The install toast inside Settings: one line, Details and Dismiss, no record. */
export const PacksToast: Story = {
  args: {
    section: "packs",
    toast: (
      <PackToast
        notices={[toastNotice]}
        placement="dialog"
        onDetails={() => {}}
        onDismiss={() => {}}
      />
    ),
  },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Canvas updated to 0.5.0.",
    );
    await expect(
      within(canvas.getByTestId("pack-toast")).getByRole("button", {
        name: "Details for Canvas",
      }),
    ).toBeEnabled();
  },
};

/** A failed install stays on its row, with Retry, while Settings remains usable. */
export const PacksFailed: Story = {
  args: {
    section: "packs",
    library: {
      ...libraryAppearance,
      installProgress: (id: string) =>
        id === "budget"
          ? {
              stage: "failed",
              failedStage: "verify",
              detail:
                "The archive does not match the digest the catalogue displayed.",
            }
          : null,
    },
  },
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Verification failed.",
    );
    await expect(canvas.getByRole("button", { name: "Retry Budget install" })).toBeEnabled();
  },
};

/** A failed install on a phone: the list keeps the alert and the Retry. */
export const PacksFailedPhone: Story = {
  args: {
    section: "packs",
    library: {
      ...libraryAppearance,
      installProgress: (id: string) =>
        id === "budget"
          ? {
              stage: "failed",
              failedStage: "verify",
              detail:
                "The archive does not match the digest the catalogue displayed.",
            }
          : null,
    },
  },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Verification failed.",
    );
    await expect(canvas.getByRole("button", { name: "Retry Budget install" })).toBeEnabled();
  },
};

/** Packs on a phone: the same library a Screen can hold, with the shared search word. */
export const Packs: Story = {
  args: { section: "packs" },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("searchbox", { name: "Search apps" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Add from a file…" }),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /^Budget/u }));
    await expect(
      screen.getByRole("dialog", { name: "Budget details" }),
    ).toBeInTheDocument();
  },
};

const backupSummary: BackupSummaryView = {
  createdAt: 1_764_800_000_000,
  bytes: 4096,
  documents: 2,
  packFiles: 1,
  state: 5,
  identity: 1,
  installedPacks: [
    {
      id: "planner",
      publisher: "suite",
      version: "1.0.0",
      capabilities: ["documents"],
    },
  ],
};

const backupSettings: PackSettingsDataProps = {
  busy: false,
  notice: null,
  selected: {
    name: "suite-backup-2026-12-03.suitebackup",
    summary: backupSummary,
  },
  onExport: () => {},
  onChooseRestore: () => {},
  onInspect: () => {},
  onRestore: () => {},
  onCancelRestore: () => {},
  resetBusy: false,
  resetNotice: null,
  onReset: () => {},
};

/** Backup on a phone: what the file holds, the identity choice and the replace confirmation. */
export const Backup: Story = {
  args: { section: "data", data: backupSettings },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/Installed apps recorded: planner 1\.0\.0/u),
    ).toBeInTheDocument();
    const restore = canvas.getByRole("button", { name: "Restore this backup" });
    await expect(restore).toBeDisabled();
    await userEvent.type(
      canvas.getByLabelText("Restore passphrase"),
      "passphrase",
    );
    await userEvent.click(canvas.getByLabelText(/I understand this replaces/u));
    await userEvent.click(
      canvas.getByLabelText(/Replace this device's identity/u),
    );
    await expect(restore).toBeEnabled();
  },
};

const backupExportSettings: PackSettingsDataProps = {
  ...backupSettings,
  selected: null,
};

/** The export fields, with the reveal control and the mismatch sentence. */
export const BackupExport: Story = {
  args: { section: "data", data: backupExportSettings },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const passphrase = canvas.getByLabelText("Export passphrase");
    await userEvent.type(passphrase, "correct horse battery staple");
    await userEvent.type(
      canvas.getByLabelText("Confirm passphrase"),
      "different",
    );
    await expect(
      canvas.getByText("The passphrases do not match."),
    ).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "Show export passphrase" }),
    );
    await expect(passphrase).toHaveAttribute("type", "text");
  },
};

/** Reset Suite on a phone: the acknowledgement gates the destructive action. */
export const Reset: Story = {
  args: { section: "data", data: backupExportSettings },
  globals: { viewport: { value: "phone" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entry = canvas.getByRole("button", { name: "Reset Suite…" });
    await userEvent.click(entry);

    const acknowledgement = canvas.getByLabelText(
      /I understand Reset Suite removes/u,
    );
    const reset = canvas.getByRole("button", { name: "Reset Suite" });
    await expect(acknowledgement).toHaveFocus();
    await expect(reset).toBeDisabled();
    await userEvent.click(acknowledgement);
    await expect(reset).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(
      canvas.getByRole("button", { name: "Reset Suite…" }),
    ).toHaveFocus();
    await expect(
      canvas.queryByRole("button", { name: "Reset Suite" }),
    ).not.toBeInTheDocument();
  },
};
