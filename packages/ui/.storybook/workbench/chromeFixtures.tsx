import type { MenuSlotAction } from "@suite/miniapp/contracts";
import type {
  CataloguePackRow,
  ChromeTab,
  CommandListingView,
  PackRow,
  ScreenDetail,
  ScreenSummary,
  ThemeChoiceRow,
} from "../../src/chrome/types.js";
import type { HostTab } from "../../src/chrome/HostTabBar.js";
import { AppMark } from "../../src/AppMark.js";

/**
 * The same data both hosts hand the shared chrome.
 *
 * The fixtures are deliberately host-shaped but host-free: no store, no bridge, no
 * document. A story that drifts from the props Go can supply is not proof, so the story
 * uses the package's own view types rather than a loose object literal.
 */

export const themeChoices: readonly ThemeChoiceRow[] = [
  { id: "suite", name: "Suite" },
  { id: "solarized", name: "Solarized" },
  { id: "warm", name: "Warm" },
];

export const packs: readonly PackRow[] = [
  {
    id: "canvas",
    name: "Canvas",
    version: "0.4.0",
    description: "Boards, cards and the book reader.",
    capabilities: ["documents"],
    source: "installed",
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    update: { id: "canvas", version: "0.5.0" },
    olderVersions: ["0.3.1"],
    denials: [{ capability: "recents", label: "recent files" }],
  },
  {
    id: "planner",
    name: "Planner",
    version: "1.2.0",
    description: "Plans, tasks and reminders.",
    capabilities: ["documents", "notifications"],
    source: "installed",
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    update: null,
    olderVersions: [],
    denials: [],
  },
  {
    id: "workshop",
    name: "Workshop",
    version: "0.1.0",
    description: null,
    capabilities: [],
    source: "development",
    publisher: null,
    update: null,
    olderVersions: [],
    denials: [],
  },
];

export const catalogue: readonly CataloguePackRow[] = [
  {
    id: "budget",
    name: "Budget",
    version: "1.0.0",
    description: "Envelopes, accounts and reports.",
    trusted: true,
    refusal: null,
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    capabilities: ["documents"],
    platform: { state: "available", reason: null },
    sizeBytes: 4096,
  },
  {
    id: "help",
    name: "Help",
    version: "0.9.0",
    description: "The handbook, on this machine.",
    trusted: false,
    refusal: "The publisher is not trusted on this host.",
    publisher: { id: "unknown", fingerprint: "12:34" },
    capabilities: ["documents"],
    platform: { state: "available", reason: null },
    sizeBytes: 2048,
  },
  {
    id: "travel",
    name: "Travel",
    version: "0.2.0",
    description: null,
    trusted: true,
    refusal: null,
    publisher: { id: "suite", fingerprint: "aa:bb:cc:dd" },
    capabilities: [],
    platform: { state: "unavailable", reason: "This pack needs a newer Suite Desk." },
    sizeBytes: 1024,
  },
];

export const libraryAppearance = {
  packs,
  catalogue,
  cataloguePresent: true,
  catalogueSource: "The operator-signed catalogue index is in use.",
  query: "",
  onQuery: () => {},
  onOpenPack: () => {},
  onInstallPack: () => Promise.resolve(),
  onReaskConsent: () => {},
  onUninstallPack: () => {},
  onAddPack: () => Promise.resolve(),
  onRotateKey: () => Promise.resolve(),
  onAddRevocation: () => Promise.resolve(),
};

/** The same rows the Home widget gets, with the callbacks the grid asks for. */
export const homeGridAppearance = {
  packs,
  catalogue,
  query: "",
  onQuery: () => {},
  onOpen: () => {},
  onAddApps: () => {},
  onInstall: () => Promise.resolve(),
  onUninstall: () => {},
  onReaskConsent: () => {},
  onAddPack: () => Promise.resolve(),
};

export const screenSummaries: readonly ScreenSummary[] = [
  { id: "home", name: "Home", home: true, open: true, readable: true },
  { id: "week-49", name: "Week 49", home: false, open: false, readable: true },
  { id: "archive", name: "Archive", home: false, open: false, readable: false },
];

export const screens: readonly ScreenDetail[] = [
  {
    id: "home",
    name: "Home",
    available: true,
    narrow: false,
    placements: 5,
    placementLimit: 64,
    choices: [
      {
        registryId: "desk.apps",
        title: "Apps",
        source: "host",
        appId: "desk",
        appName: "Suite Desk",
        size: "full",
      },
      {
        registryId: "planner.today",
        title: "Today",
        source: "app",
        appId: "planner",
        appName: "Planner",
        size: "2x1",
      },
      {
        registryId: "planner.quick-task",
        title: "Quick task",
        source: "app",
        appId: "planner",
        appName: "Planner",
        size: "2x1",
      },
      {
        registryId: "budget.saved-views",
        title: "Saved views",
        source: "app",
        appId: "budget",
        appName: "Budget",
        size: "2x1",
      },
      {
        registryId: "canvas.recent-cards",
        title: "Recent cards",
        source: "app",
        appId: "canvas",
        appName: "Canvas",
        size: "2x2",
      },
      {
        registryId: "help.keep-reading",
        title: "Keep reading",
        source: "app",
        appId: "help",
        appName: "Help",
        size: "1x2",
      },
    ],
    widgets: [
      {
        kind: "widget",
        registryId: "desk.apps",
        size: "full",
        x: 0,
        y: 0,
        w: 4,
        h: 1,
        source: "host",
        title: "Apps",
        appId: null,
        appName: null,
        note: null,
        fields: [],
        settings: [],
        unknownSettings: [],
        issues: [],
      },
      {
        kind: "widget",
        registryId: "planner.today",
        size: "2x1",
        x: 0,
        y: 1,
        w: 2,
        h: 1,
        source: "app",
        title: "Today",
        appId: "planner",
        appName: "Planner",
        note: "Captured tasks appear here once the app writes them.",
        fields: [{ id: "title", label: "Title", type: "text", required: true }],
        settings: [{ id: "scope", label: "Scope", value: "today" }],
        unknownSettings: ["legacy"],
        issues: [],
      },
      {
        kind: "row",
        registryId: "#row-1",
        size: "full",
        x: 0,
        y: 2,
        w: 4,
        h: 1,
        layout: "row",
        mode: "wrap",
        items: [
          {
            weight: 2,
            widget: {
              kind: "widget",
              registryId: "budget.saved-views",
              size: "2x1",
              source: "app",
              title: "Saved views",
              appId: "budget",
              appName: "Budget",
              note: null,
              fields: [],
              settings: [],
              unknownSettings: [],
              issues: [],
            },
          },
          {
            weight: 1,
            widget: {
              kind: "widget",
              registryId: "canvas.boards",
              size: "1x1",
              source: "app",
              title: "Boards",
              appId: "canvas",
              appName: "Canvas",
              note: null,
              fields: [],
              settings: [],
              unknownSettings: [],
              issues: [],
            },
          },
        ],
      },
      {
        kind: "widget",
        registryId: "gone.weather",
        size: "1x1",
        x: 2,
        y: 1,
        w: 1,
        h: 1,
        source: "unknown",
        title: "Weather",
        appId: null,
        appName: null,
        note: "This build cannot resolve gone.weather.",
        fields: [],
        settings: [],
        unknownSettings: ["city"],
        issues: [],
      },
    ],
  },
];

export const screensActions = {
  openScreen: () => {},
  setHomeScreen: () => {},
  duplicateScreen: () => {},
  deleteScreen: () => {},
  exportScreen: () => {},
  importScreen: () => {},
  renameScreen: () => {},
  createScreen: () => {},
  addWidget: () => {},
  removeWidget: () => {},
  moveWidget: () => {},
  resizeWidget: () => {},
  placeWidget: () => {},
  reorderWidget: () => {},
  undoScreen: () => {},
  openCatalogue: () => {},
  newTab: () => {},
  installPack: () => {},
  openPack: () => {},
  newDocument: () => {},
};

export const screenTab: ChromeTab = {
  kind: "screen",
  id: "tab-home",
  screenId: "home",
  title: "Home",
};

export const screensView = {
  tabs: [screenTab],
  activeTabId: "tab-home",
  surface: "screen" as const,
  firstRun: false,
  screens,
  screenList: screenSummaries,
  homeScreenId: "home",
  screenManagerNote: "The Archive screen is kept but this build cannot read it.",
  notice: null,
  reminderStatus: null,
  packs: packs.map((pack) => ({ id: pack.id, name: pack.name })),
  compose: 0,
};

export const commandListing: CommandListingView = {
  apps: [
    { id: null, name: "Suite Desk", scopes: [] },
    { id: "planner", name: "Planner", scopes: ["today", "inbox"] },
  ],
  recent: ["desk.settings", "planner.quick-task"],
  notice: null,
  commands: [
    {
      id: "desk.settings",
      title: "Open Settings",
      subtitle: "Suite Desk",
      scope: "global",
      source: "host",
      packId: null,
      packName: "Suite Desk",
    },
    {
      id: "desk.new-screen",
      title: "New Screen",
      subtitle: "Suite Desk",
      scope: "global",
      source: "host",
      packId: null,
      packName: "Suite Desk",
    },
    {
      id: "planner.quick-task",
      title: "Quick task",
      subtitle: "Planner",
      scope: "today",
      source: "pack",
      packId: "planner",
      packName: "Planner",
    },
  ],
};

export const hostTabs: readonly HostTab[] = [
  {
    id: "canvas",
    title: "Canvas",
    kind: "pack",
    icon: <AppMark viewBox="0 0 24 24" paths={["M4 4h7v7H4zM13 13h7v7h-7z"]} />,
  },
  {
    id: "tab-home",
    title: "Home",
    kind: "screen",
    icon: <AppMark viewBox="0 0 24 24" paths={["M4 11 12 4l8 7v9h-6v-6h-4v6H4z"]} />,
  },
];

export const pickerData = {
  packs: [
    {
      id: "canvas",
      name: "Canvas",
      description: "Boards, cards and the book reader",
      noun: { singular: "Canvas", plural: "Canvases" },
      documents: [
        { id: "q3", name: "Q3 board", openedAt: 1_795_600_000_000 },
        { id: "reading", name: "Reading list", openedAt: 1_795_500_000_000 },
      ],
      unavailable: false,
    },
    {
      id: "planner",
      name: "Planner",
      description: "Plans, tasks and reminders",
      noun: { singular: "Planner", plural: "Planners" },
      documents: [{ id: "week-49", name: "Week 49", openedAt: 1_795_400_000_000 }],
      unavailable: false,
    },
  ],
  screens: [
    { id: "home", name: "Home" },
    { id: "week-49", name: "Week 49" },
  ],
  openDocuments: [{ packId: "planner", documentId: "week-49" }],
};

const noopAction = (_action: MenuSlotAction): void => {};

export const hostMenuBarActions = {
  activate: () => {},
  close: () => {},
  tabMenu: () => {},
  newTab: () => {},
  home: () => {},
  settings: () => {},
  openSettings: () => {},
  openCommands: () => {},
  toggleSync: () => {},
  packMenuAction: noopAction,
  picker: {
    load: () => Promise.resolve(pickerData),
    openPack: () => {},
    openDocument: () => {},
    newDocument: () => {},
    openScreen: () => {},
    newScreen: () => {},
  },
};
