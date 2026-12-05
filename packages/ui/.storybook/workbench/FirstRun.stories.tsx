import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  cssVariables,
  DEFAULT_DENSITY,
  defaultTheme,
  presetById,
  scaleVariables,
} from "@suite/theme";
import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { AppMark } from "../../src/AppMark.js";
import { Button } from "../../src/Button.js";
import {
  FirstRun,
  type FirstRunInstall,
  type FirstRunMiniapp,
  type FirstRunProps,
  type FirstRunRow,
  type FirstRunTheme,
} from "../../src/chrome/FirstRun.js";
import { SuperappTabBar } from "../../src/chrome/SuperappTabBar.js";
import { SyncPill } from "../../src/menu/SyncPill.js";

/**
 * The workbench story for the superapp's first-run surface.
 *
 * The component is the shipped one; this file supplies the catalogue, a mock installer and the
 * post-wizard empty Home. The theme scope is story-only: the superapp paints the real tokens on
 * `:root`, while the story needs its controls to repaint the frame immediately.
 *
 * The frame owns the viewport (`ownFrame`) because the first run replaces the superapp chrome, and
 * it loads the package's superapp-chrome sheet (`hostChrome`) rather than a copy of its styles.
 */
const MINIAPPS: readonly FirstRunMiniapp[] = [
  {
    id: "canvas",
    name: "Canvas",
    description: "Boards, cards and the book reader",
    version: "0.1.13",
    publisher: "suite.run",
    publisherFingerprint: "9f2c 41a0 7d3e",
    capabilities: ["documents", "files", "network", "identity.miniapp"],
  },
  {
    id: "planner",
    name: "Planner",
    description: "Plans, tasks and reminders",
    version: "0.5.2",
    publisher: "suite.run",
    publisherFingerprint: "9f2c 41a0 7d3e",
    capabilities: ["documents", "network", "notifications"],
  },
  {
    id: "budget",
    name: "Budget",
    description: "Envelopes, accounts and reports",
    version: "0.4.2",
    publisher: "suite.run",
    publisherFingerprint: "9f2c 41a0 7d3e",
    capabilities: ["documents"],
  },
  {
    id: "help",
    name: "Help",
    description: "The user handbook and the developer docs",
    version: "0.1.3",
    publisher: "suite.run",
    publisherFingerprint: "9f2c 41a0 7d3e",
    capabilities: ["documents", "files"],
  },
];

/** The catalogue with one app this device cannot install. */
const PARTIAL_MINIAPPS: readonly FirstRunMiniapp[] = MINIAPPS.map((miniapp) =>
  miniapp.id === "help" ? { ...miniapp, status: "unavailable" } : miniapp,
);

const MIXED_ROWS: readonly FirstRunRow[] = [
  { id: "canvas", state: "installed", detail: "Installed" },
  { id: "planner", state: "installing", detail: "Installing…" },
  { id: "budget", state: "queued", detail: "Waiting" },
  { id: "help", state: "queued", detail: "Waiting" },
];

const FAILED_ROWS: readonly FirstRunRow[] = [
  { id: "canvas", state: "installed", detail: "Installed" },
  { id: "planner", state: "failed", detail: "Signature refused" },
  { id: "budget", state: "installed", detail: "Installed" },
  { id: "help", state: "installed", detail: "Installed" },
];

const DONE_ROWS: readonly FirstRunRow[] = [
  { id: "canvas", state: "installed", detail: "Installed" },
  { id: "planner", state: "installed", detail: "Installed" },
  { id: "budget", state: "installed", detail: "Installed" },
  { id: "help", state: "installed", detail: "Installed" },
];

const DOWNLOADING: FirstRunProps["installProgress"] = (id) =>
  id === "planner"
    ? { stage: "download", receivedBytes: 3 * 1024 * 1024, totalBytes: 4.8 * 1024 * 1024 }
    : null;

const FAILED: FirstRunProps["installProgress"] = (id) =>
  id === "planner"
    ? {
        stage: "failed",
        failedStage: "verify",
        detail: "The signature didn’t match the signed catalogue.",
      }
    : null;

function ThemeScope({
  theme,
  children,
}: {
  readonly theme: FirstRunTheme;
  readonly children: ReactNode;
}) {
  const mode = theme.mode === "system" ? "light" : theme.mode;
  const style = {
    ...cssVariables(presetById(theme.preset) ?? defaultTheme(), mode),
    ...scaleVariables(theme.density),
    colorScheme: mode,
  } as CSSProperties;
  return (
    <div style={style} className="h-full bg-[var(--canvas)] text-[var(--ink)]">
      {children}
    </div>
  );
}

function StoryFirstRun({
  initialStep,
  initialRows,
  miniapps = MINIAPPS,
  progress,
  failPlanner = false,
}: {
  readonly initialStep?: "apps" | "appearance" | "install";
  readonly initialRows?: readonly FirstRunRow[];
  readonly miniapps?: readonly FirstRunMiniapp[];
  readonly progress?: FirstRunProps["installProgress"];
  readonly failPlanner?: boolean;
}) {
  const [theme, setTheme] = useState<FirstRunTheme>({
    preset: "suite",
    mode: "light",
    density: DEFAULT_DENSITY,
  });
  const [done, setDone] = useState(false);

  async function install(id: string): Promise<FirstRunInstall> {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return id === "planner" && failPlanner
      ? { id, ok: false, detail: "The signature didn’t match the signed catalogue." }
      : { id, ok: true, detail: "Installed" };
  }

  return (
    <ThemeScope theme={theme}>
      {done ? (
        <EmptyHome
          onOpenMiniapp={() => setDone(false)}
          onCreateDocument={() => setDone(false)}
          onChooseMiniapp={() => setDone(false)}
        />
      ) : (
        <FirstRun
          miniapps={miniapps}
          theme={theme}
          onThemeChange={setTheme}
          onInstall={install}
          onComplete={() => setDone(true)}
          {...(initialStep === undefined ? {} : { initialStep })}
          {...(initialRows === undefined ? {} : { initialRows })}
          {...(progress === undefined ? {} : { installProgress: progress })}
        />
      )}
    </ThemeScope>
  );
}

function EmptyHome({
  onOpenMiniapp,
  onCreateDocument,
  onChooseMiniapp,
}: {
  readonly onOpenMiniapp: () => void;
  readonly onCreateDocument: () => void;
  readonly onChooseMiniapp: () => void;
}) {
  return (
    <div className="flex h-[720px] w-full max-w-[1240px] flex-col overflow-hidden rounded-xl border border-[var(--hairline)] bg-[var(--canvas)]">
      <SuperappTabBar
        tabs={[]}
        activeTabId={null}
        mark={
          <span className="flex items-center gap-2">
            <AppMark viewBox="0 0 24 24" paths={["M12 2 22 12 12 22 2 12z"]} label="Suite" />
            <span>Suite</span>
          </span>
        }
        onHome={onChooseMiniapp}
        homeLabel="Suite home"
        onNewTab={onChooseMiniapp}
        onOpenSearch={onChooseMiniapp}
        searchPlaceholder="Search apps, screens and commands"
        searchShortcut="Ctrl K"
        sync={<SyncPill situation="local" label="Local only" />}
      />
      <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col justify-center px-8 py-10">
        <p className="text-[length:var(--text-caption,11px)] uppercase tracking-wide text-[var(--ink-faint)]">
          Home
        </p>
        <h1 className="mt-2 text-[length:var(--text-display,34px)] text-[var(--ink)]">
          A clean start.
        </h1>
        <p className="mt-3 max-w-[58ch] text-[length:var(--text-body,13px)] leading-relaxed text-[var(--ink-muted)]">
          Your apps are installed. Open one to make a document, or add a new widget.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="primary" onClick={onOpenMiniapp}>
            Open Canvas
          </Button>
          <Button variant="secondary" onClick={onCreateDocument}>
            Create a document
          </Button>
          <Button variant="ghost" onClick={onChooseMiniapp}>
            Choose an app
          </Button>
        </div>
        <p className="mt-6 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
          You can change Home later from a Screen tab&apos;s menu.
        </p>
      </main>
    </div>
  );
}

const meta = {
  title: "Workbench/First run",
  component: StoryFirstRun,
  tags: ["miniapp:suite", "layer:workbench", "status:experimental"],
  parameters: { layout: "fullscreen", ownFrame: true, hostChrome: true },
  globals: { viewport: { value: "desktop" } },
} satisfies Meta<typeof StoryFirstRun>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Apps: Story = {};

export const PartialCatalogue: Story = {
  args: { miniapps: PARTIAL_MINIAPPS },
};

export const SelectionInteraction: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Planner/u }));
    await expect(canvas.getByRole("button", { name: /^Planner/u })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(
      canvas.getByText(
        (_, element) => element?.tagName === "P" && element.textContent === "3 of 4 chosen",
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(canvas.getByRole("heading", { name: "Make it yours." })).toBeVisible();
  },
};

export const Look: Story = {
  args: { initialStep: "appearance" },
};

export const DetailsOpen: Story = {
  args: { initialStep: "appearance" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Details for Canvas" }));
    await expect(canvas.getByRole("region", { name: "Canvas details" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("region", { name: "Canvas details" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Details for Canvas" })).toHaveFocus();
  },
};

export const Installing: Story = {
  args: { initialStep: "install", initialRows: MIXED_ROWS, progress: DOWNLOADING },
};

export const InstallFailed: Story = {
  args: { initialStep: "install", initialRows: FAILED_ROWS, progress: FAILED },
};

export const Done: Story = {
  args: { initialStep: "install", initialRows: DONE_ROWS },
};

export const PhoneApps: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
};

export const PhoneLook: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  args: { initialStep: "appearance" },
};

export const PhoneDetails: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  args: { initialStep: "appearance" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Details for Canvas" }));
    await expect(canvas.getByRole("dialog", { name: "Canvas" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("dialog", { name: "Canvas" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Details for Canvas" })).toHaveFocus();
  },
};

export const PhoneInstalling: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  args: { initialStep: "install", initialRows: MIXED_ROWS, progress: DOWNLOADING },
};

export const PhoneInstallFailed: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  args: { initialStep: "install", initialRows: FAILED_ROWS, progress: FAILED },
};

export const PhoneDone: Story = {
  globals: { viewport: { value: "phone" }, density: "comfortable" },
  args: { initialStep: "install", initialRows: DONE_ROWS },
};

export const Ready: Story = {
  render: () => (
    <ThemeScope theme={{ preset: "suite", mode: "light", density: DEFAULT_DENSITY }}>
      <EmptyHome onOpenMiniapp={() => {}} onCreateDocument={() => {}} onChooseMiniapp={() => {}} />
    </ThemeScope>
  ),
};
