import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";
import { AppMark } from "../../src/AppMark.js";
import { Button } from "../../src/Button.js";
import { MiniappMark } from "../../src/chrome/MiniappMark.js";
import {
  type NewTabMiniapp,
  NewTabPicker,
  type NewTabScreen,
} from "../../src/chrome/NewTabPicker.js";
import { type SuperappTab, SuperappTabBar } from "../../src/chrome/SuperappTabBar.js";
import { IconButton } from "../../src/IconButton.js";
import { SyncPill, type SyncSituation } from "../../src/menu/SyncPill.js";

/**
 * A Desk-shaped workbench: the real bar, the real picker and a fixture surface.
 *
 * This is the first place the superapp chrome is seen together outside Electron. It owns only the
 * fixture tab list; the components own their presentation, so the story cannot drift from the
 * component the superapp actually mounts.
 */
const suiteMark = <AppMark viewBox="0 0 24 24" paths={["M12 2 22 12 12 22 2 12z"]} label="Suite" />;

const canvasIcon = <MiniappMark id="canvas" size="sm" />;
const plannerIcon = <MiniappMark id="planner" size="sm" />;
const budgetIcon = <MiniappMark id="budget" size="sm" />;

const miniapps: readonly NewTabMiniapp[] = [
  {
    id: "canvas",
    name: "Canvas",
    description: "Boards, cards and the book reader",
    icon: canvasIcon,
    noun: { singular: "Canvas", plural: "Canvases" },
    documents: [
      { id: "q3", name: "Q3 board", openedAt: 1_795_600_000_000 },
      { id: "reading", name: "Reading list" },
    ],
  },
  {
    id: "planner",
    name: "Planner",
    description: "Plans, tasks and reminders",
    icon: plannerIcon,
    noun: { singular: "Planner", plural: "Planners" },
    documents: [{ id: "autumn", name: "Autumn plan", openedAt: 1_795_400_000_000 }],
  },
  {
    id: "budget",
    name: "Budget",
    description: "Envelopes, accounts and reports",
    icon: budgetIcon,
    noun: { singular: "Budget", plural: "Budgets" },
    documents: [{ id: "household", name: "Household budget" }],
  },
];

const screens: readonly NewTabScreen[] = [
  { id: "home", name: "Home", description: "Your starting screen" },
  { id: "week", name: "Week 48", description: "Plan, tasks and budget" },
];

const initialTabs: readonly SuperappTab[] = [
  { id: "canvas", title: "Canvas", kind: "miniapp", icon: canvasIcon },
  { id: "home", title: "Home", kind: "screen" },
  { id: "budget", title: "Budget", kind: "miniapp", icon: budgetIcon },
];

interface SuperappShellProps {
  readonly startTabs?: readonly SuperappTab[];
  readonly startActive?: string | null;
  readonly startPickerOpen?: boolean;
  readonly startSyncOpen?: boolean;
  readonly syncSituation?: SyncSituation;
  readonly syncLabel?: string;
}

function SuperappShell({
  startTabs = initialTabs,
  startActive = "canvas",
  startPickerOpen = false,
  startSyncOpen = false,
  syncSituation = "local",
  syncLabel = "Local only",
}: SuperappShellProps) {
  const [tabs, setTabs] = useState<readonly SuperappTab[]>(startTabs);
  const [active, setActive] = useState<string | null>(startActive);
  const [pickerOpen, setPickerOpen] = useState(startPickerOpen);
  const [syncOpen, setSyncOpen] = useState(startSyncOpen);
  const [commandOpen, setCommandOpen] = useState(false);
  const activeTab = tabs.find((tab) => tab.id === active) ?? null;

  function openTab(tab: SuperappTab) {
    setTabs((current) => (current.some((row) => row.id === tab.id) ? current : [...current, tab]));
    setActive(tab.id);
    setPickerOpen(false);
  }

  function openMiniapp(id: string) {
    const miniapp = miniapps.find((row) => row.id === id);
    if (miniapp === undefined) return;
    openTab({ id: miniapp.id, title: miniapp.name, kind: "miniapp", icon: miniapp.icon });
  }

  function openScreen(id: string) {
    const screen = screens.find((row) => row.id === id);
    if (screen === undefined) return;
    openTab({ id: screen.id, title: screen.name, kind: "screen" });
  }

  function openDocument(miniappId: string, documentId: string) {
    const miniapp = miniapps.find((row) => row.id === miniappId);
    const document = miniapp?.documents?.find((row) => row.id === documentId);
    if (miniapp === undefined || document === undefined) return;
    // The real superapp keeps one tab per miniapp and loads the document inside it; the fixture names
    // the tab after the document so the choice is visible in the bar.
    openTab({ id: document.id, title: document.name, kind: "miniapp", icon: miniapp.icon });
  }

  function newDocument(miniappId: string) {
    const miniapp = miniapps.find((row) => row.id === miniappId);
    if (miniapp === undefined) return;
    const noun = miniapp.noun?.singular ?? "document";
    openTab({ id: `new-${miniapp.id}`, title: `New ${noun}`, kind: "miniapp", icon: miniapp.icon });
  }

  function newScreen() {
    const id = `screen-${String(tabs.length + 1)}`;
    openTab({ id, title: "Untitled screen", kind: "screen" });
  }

  function openSettings() {
    openTab({ id: "settings", title: "Settings", kind: "settings" });
  }

  function closeTab(id: string) {
    setTabs((current) => {
      const index = current.findIndex((tab) => tab.id === id);
      const next = current.filter((tab) => tab.id !== id);
      if (id === active) {
        const neighbour = next[Math.max(0, index - 1)] ?? next[0] ?? null;
        setActive(neighbour?.id ?? null);
      }
      return next;
    });
  }

  return (
    <div className="relative mx-auto flex h-[720px] w-full max-w-[1240px] flex-col overflow-hidden rounded-xl border border-[var(--hairline)] bg-[var(--canvas)] shadow-[var(--shadow-xl)]">
      <SuperappTabBar
        tabs={tabs}
        activeTabId={active}
        onActivate={setActive}
        onClose={closeTab}
        onNewTab={() => setPickerOpen(true)}
        mark={suiteMark}
        onHome={() => setPickerOpen(true)}
        homeLabel="Home"
        onOpenSearch={() => setCommandOpen(true)}
        searchPlaceholder="Search apps, screens and commands"
        searchShortcut="Ctrl K"
        sync={
          <SyncPill
            situation={syncSituation}
            label={syncLabel}
            aria-expanded={syncOpen}
            aria-controls="sync-panel"
            onClick={() => setSyncOpen((open) => !open)}
          />
        }
        controls={
          <IconButton label="Settings" onClick={openSettings}>
            <span aria-hidden="true">{"\u2699"}</span>
          </IconButton>
        }
      />

      {syncOpen ? (
        <section
          id="sync-panel"
          aria-label="Sync relay"
          className="border-b border-[var(--hairline)] bg-[var(--surface)] px-6 py-4"
        >
          <p className="text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">
            The relay runs on this machine. The superapp supervises it; a miniapp asks for one
            pinned connection.
          </p>
          <p className="mt-2 text-[length:var(--text-caption,11px)] text-[var(--ink-faint)]">
            Address <code>wss://127.0.0.1:7177/sync</code> · code <code>SUITE-4KQ2</code>
          </p>
        </section>
      ) : null}

      <main className="min-h-0 flex-1 overflow-auto px-8 py-7">
        <p className="text-[length:var(--text-caption,11px)] uppercase tracking-wide text-[var(--ink-faint)]">
          {activeTab?.kind === "miniapp"
            ? "Miniapp"
            : activeTab?.kind === "screen"
              ? "Screen"
              : "Superapp"}
        </p>
        <h1 className="mt-2 text-[length:var(--text-display,34px)] text-[var(--ink)]">
          {activeTab?.title ?? "Nothing open"}
        </h1>
        <p className="mt-3 max-w-[58ch] text-[length:var(--text-body,13px)] text-[var(--ink-muted)]">
          This is the fixture surface. The workbench owns the tab list and the selected id; the real
          superapp owns the miniapp frame behind it.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {["Today", "This week", "Everything"].map((label) => (
            <section
              key={label}
              className="rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-4"
            >
              <h2 className="text-[length:var(--text-title,15px)] text-[var(--ink)]">{label}</h2>
              <p className="mt-1 text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">
                A fixture card so the surface has weight while the chrome is reviewed.
              </p>
            </section>
          ))}
        </div>
      </main>

      {commandOpen ? (
        <div
          role="dialog"
          aria-label="Command surface"
          className="absolute inset-x-0 top-16 mx-auto w-[min(560px,calc(100vw-2rem))] rounded-lg border border-[var(--hairline)] bg-[var(--surface)] p-4 shadow-[var(--shadow-xl)]"
        >
          <p className="text-[length:var(--text-label,12px)] text-[var(--ink-muted)]">
            Command surface
          </p>
          <Button className="mt-3" onClick={() => setCommandOpen(false)}>
            Close
          </Button>
        </div>
      ) : null}

      <NewTabPicker
        open={pickerOpen}
        miniapps={miniapps}
        screens={screens}
        onClose={() => setPickerOpen(false)}
        onOpenMiniapp={openMiniapp}
        onOpenDocument={openDocument}
        onNewDocument={newDocument}
        onOpenScreen={openScreen}
        onNewScreen={newScreen}
        onOpenSettings={openSettings}
      />
    </div>
  );
}

const meta = {
  title: "Workbench/Superapp shell",
  component: SuperappShell,
  tags: ["miniapp:suite", "layer:workbench", "status:experimental"],
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof SuperappShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "New tab" }));
    const dialog = await screen.findByRole("dialog", { name: "New tab" });
    await userEvent.type(within(dialog).getByRole("combobox"), "budget");
    // The miniapp row comes first; Enter opens its documents, and the first of those is the one
    // the fixture recorded.
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("button", { name: "Household budget" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  },
};

export const PickerOpen: Story = {
  args: { startPickerOpen: true },
};

export const FirstRun: Story = {
  args: { startTabs: [], startActive: null, startPickerOpen: true },
};

export const ManyTabs: Story = {
  args: {
    startTabs: [
      ...initialTabs,
      { id: "planner", title: "Planner", kind: "miniapp", icon: plannerIcon },
      { id: "week", title: "Week 48", kind: "screen" },
      { id: "help", title: "Help", kind: "miniapp" },
      { id: "settings", title: "Settings", kind: "settings" },
    ],
    startActive: "settings",
  },
};

export const SyncRefused: Story = {
  args: { startSyncOpen: true, syncSituation: "refused", syncLabel: "Sync failed" },
};
