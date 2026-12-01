import { FirstRun, type FirstRunPack, type FirstRunTheme } from "@suite/ui/chrome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ShellState } from "../../../shared.js";
import { compareVersions } from "../../catalogueReducer.js";
import type { ChromeActions, ChromeApi } from "./bridge.js";
import { CommandSurface } from "./CommandSurface.js";
import { LauncherEmpty } from "./LauncherEmpty.js";
import { ScreenSurface } from "./ScreenSurface.js";
import { type SettingsSection, SettingsSurface, settingsSections } from "./SettingsSurface.js";
import { EMPTY_RELAY, SyncPanel } from "./SyncPanel.js";
import { TabBar, type TabBarActions } from "./TabBar.js";

/**
 * The chrome page as one React tree.
 *
 * It is a read-only view of the state the main process pushes: it never reads a file,
 * keeps no document state, and every action answers with the new state. The host owns
 * the tabs, the Screens, the catalogue, the theme and the notice.
 */

/** The page before the first push. A fresh data root is behind the first-run wizard. */
const DEFAULT_STATE: ShellState = {
  tabs: [],
  activeTabId: null,
  surface: "launcher",
  firstRun: false,
  screens: [],
  screenList: [],
  homeScreenId: "",
  screenManagerNote: null,
  packs: [],
  catalogue: [],
  catalogueSource: "",
  installedVersions: [],
  theme: {
    preset: "suite",
    mode: "dark",
    source: "system",
    density: "cozy",
    values: {},
    scale: {},
  },
  themeChoices: [],
  notice: null,
  reminderStatus: null,
  relay: EMPTY_RELAY,
  packMenu: null,
};

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/**
 * The catalogue as the wizard sees it.
 *
 * One row per app id: a catalogue that still lists two versions offers the highest one, so the
 * person never sees duplicate rows or starts two installs for one id. Status comes from the
 * active install, which also keeps a resumed wizard from calling an installed app "available".
 */
export function firstRunPacks(state: ShellState): readonly FirstRunPack[] {
  const current = new Map(
    state.installedVersions
      .filter((version) => version.current)
      .map((version) => [version.id, version.version]),
  );
  const entries = new Map<string, ShellState["catalogue"][number]>();
  for (const entry of state.catalogue) {
    if (!entry.trusted || entry.publisher === null) continue;
    const existing = entries.get(entry.id);
    if (existing === undefined || compareVersions(entry.version, existing.version) > 0) {
      entries.set(entry.id, entry);
    }
  }

  return [...entries.values()].map((entry) => {
    const installed = current.get(entry.id);
    const status =
      installed === undefined
        ? "available"
        : compareVersions(entry.version, installed) > 0
          ? "update"
          : "installed";
    return {
      id: entry.id,
      name: entry.name,
      ...(entry.description === null ? {} : { description: entry.description }),
      version: entry.version,
      status,
      ...(entry.publisher === null
        ? {}
        : { publisher: `${entry.publisher.id} · key ${entry.publisher.fingerprint}` }),
      capabilities: entry.capabilities ?? [],
    };
  });
}

export function firstRunTheme(state: ShellState): FirstRunTheme {
  const theme = state.theme;
  return {
    preset: theme.preset ?? "suite",
    // Keep "follow the system" as a choice; the resolved light/dark is only what is painted now.
    mode: theme.source ?? (theme.mode === "dark" ? "dark" : "light"),
    density: theme.density ?? "cozy",
  };
}

export interface ChromeAppProps {
  readonly api: ChromeApi;
}

export function ChromeApp({ api }: ChromeAppProps) {
  const [state, setState] = useState<ShellState>(DEFAULT_STATE);
  const [syncOpen, setSyncOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("appearance");
  const [query, setQuery] = useState("");
  const [searchFocus, setSearchFocus] = useState(0);
  const [compose, setCompose] = useState(0);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [hostBar, setHostBar] = useState<HTMLDivElement | null>(null);
  const [openPicker, setOpenPicker] = useState(0);

  const received = useRef(false);
  const reportedHeight = useRef(0);

  /** Show the page's own notice; the next host push replaces it. */
  const notify = useCallback((text: string) => {
    setLocalNotice(text);
  }, []);

  const run = useCallback(
    (action: Promise<unknown> | unknown) => {
      Promise.resolve(action).catch((error: unknown) => {
        notify(message(error, "The host refused that action."));
      });
    },
    [notify],
  );

  /** A widget or Screen action answers with the new state; draw it without the push. */
  const runAction = useCallback(
    (action: Promise<ShellState | undefined>) => {
      Promise.resolve(action)
        .then((next) => {
          if (!next || !Array.isArray(next.tabs)) return;
          setState(next);
          // A new state is the host's own notice; the page's refusal is spent.
          setLocalNotice(null);
        })
        .catch((error: unknown) => {
          notify(message(error, "The host refused that action."));
        });
    },
    [notify],
  );

  /** A relay action answers with the relay view only; the rest of the state is unchanged. */
  const runRelay = useCallback(
    (action: Promise<ShellState["relay"] | undefined>) => {
      Promise.resolve(action)
        .then((next) => {
          if (next && typeof next.state === "string") {
            setState((current) => ({ ...current, relay: next }));
            setLocalNotice(null);
          }
        })
        .catch((error: unknown) => {
          notify(message(error, "The host refused that action."));
        });
    },
    [notify],
  );

  const actions = useMemo<ChromeActions>(
    () => ({ api, run, runAction, runRelay, notify }),
    [api, run, runAction, runRelay, notify],
  );

  const openHomeTab = useCallback(() => {
    setSearchFocus((count) => count + 1);
    run(api.home());
  }, [api, run]);

  const composeScreen = useCallback(() => {
    setCompose((count) => count + 1);
  }, []);

  const openSettings = useCallback((section?: string) => {
    setSettingsOpen(true);
    if (typeof section === "string" && settingsSections.includes(section as SettingsSection)) {
      setSettingsSection(section as SettingsSection);
    }
  }, []);

  const tabActions = useMemo<TabBarActions>(
    () => ({
      activate: (id) => run(api.activateTab(id)),
      close: (id) => run(api.closeTab(id)),
      tabMenu: (id) => {
        void api.tabMenu(id);
      },
      newTab: () => run(api.newTab()),
      home: openHomeTab,
      picker: {
        load: () => api.picker(),
        openPack: (id) => run(api.openPack(id)),
        openDocument: (packId, documentId) => run(api.openDocument(packId, documentId)),
        newDocument: (packId) => run(api.newDocument(packId)),
        openScreen: (id) => run(api.openScreen(id)),
        newScreen: composeScreen,
      },
      settings: openSettings,
      openCommands: () => setCommandOpen((open) => !open),
      toggleSync: () => setSyncOpen((open) => !open),
      // The pack's own control was used. The id is the pack's word for it, so the host
      // forwards it unchanged and never decides what it means.
      packMenuAction: (action) => {
        void api.packMenuAction(action);
      },
    }),
    [api, run, openHomeTab, composeScreen, openSettings],
  );

  // The host's pushes, the picker request and the View menu's Settings item.
  useEffect(() => {
    api.onPick(() => setOpenPicker((count) => count + 1));
    api.onOpenSettings((section) => openSettings(section));
    api.onState((next) => {
      if (!next) return;
      received.current = true;
      setState(next);
      setLocalNotice(null);
    });
    api
      .state()
      .then((initial) => {
        if (!received.current && initial) setState(initial);
      })
      .catch((error: unknown) => {
        notify(message(error, "The host did not answer."));
      });
  }, [api, openSettings, notify]);

  // The page's own keyboard, unchanged: Escape closes a surface, Mod+T/W/K are the host's.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && settingsOpen) {
        event.preventDefault();
        setSettingsOpen(false);
        return;
      }
      if (event.key === "Escape" && commandOpen) {
        event.preventDefault();
        setCommandOpen(false);
        return;
      }
      const command = event.ctrlKey || event.metaKey;
      if (!command) return;

      if (event.key.toLowerCase() === "t") {
        event.preventDefault();
        openHomeTab();
      } else if (event.key.toLowerCase() === "w" && state.activeTabId !== null) {
        event.preventDefault();
        run(api.closeTab(state.activeTabId));
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [api, commandOpen, openHomeTab, run, settingsOpen, state.activeTabId]);

  // The host applies one theme to every open app and every pack opened later.
  useEffect(() => {
    const root = document.documentElement;
    const theme = state.theme;
    root.style.colorScheme = theme.mode;
    root.dataset.theme = theme.preset;
    root.dataset.themeMode = theme.mode;
    root.dataset.density = theme.density;
    root.classList.toggle("dark", theme.mode === "dark");
    for (const [name, value] of Object.entries({ ...theme.values, ...theme.scale })) {
      root.style.setProperty(name, value);
    }
  }, [state.theme]);

  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  useEffect(() => {
    document.body.dataset.surface = state.surface;
    document.title = active ? `${active.title} — Suite Desk` : "Suite Desk";
  }, [active, state.surface]);

  // The bar is one row on a Screen and two when a pack published material, and both rows
  // follow density, so the main process is told what the bar really is.
  useEffect(() => {
    if (hostBar === null) return;
    const report = (): void => {
      const height = Math.ceil(hostBar.getBoundingClientRect().height);
      if (!Number.isFinite(height) || height <= 0 || height === reportedHeight.current) return;
      reportedHeight.current = height;
      void api.chromeHeight(height);
    };
    report();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(report);
    observer.observe(hostBar);
    return () => observer.disconnect();
  }, [api, hostBar]);

  const noticeState: ShellState = localNotice === null ? state : { ...state, notice: localNotice };

  return (
    <>
      <div id="host-bar" hidden={state.firstRun} ref={setHostBar}>
        <TabBar
          snapshot={{
            tabs: state.tabs,
            activeTabId: state.activeTabId,
            syncOpen,
            commandOpen,
            relay: { ...EMPTY_RELAY, ...(state.relay ?? {}) },
            packMenu: state.packMenu ?? null,
          }}
          actions={tabActions}
          openPicker={openPicker}
        />
      </div>

      <div id="first-run" hidden={state.firstRun !== true}>
        {state.firstRun ? (
          <FirstRun
            packs={firstRunPacks(state)}
            theme={firstRunTheme(state)}
            onThemeChange={(theme) => run(api.setTheme(theme))}
            onInstall={async (id) => {
              const result = await api.installFirstRunPack(id);
              return {
                id,
                ok: result?.ok === true,
                detail:
                  typeof result?.detail === "string" ? result.detail : "The install was refused.",
              };
            }}
            onComplete={async () => {
              await api.completeFirstRun();
            }}
          />
        ) : null}
      </div>

      <SyncPanel
        view={{
          relay: { ...EMPTY_RELAY, ...(state.relay ?? {}) },
          visible: syncOpen && !state.firstRun,
        }}
        actions={actions}
      />

      <CommandSurface
        state={state}
        open={commandOpen && !state.firstRun}
        actions={actions}
        onClose={() => setCommandOpen(false)}
      />

      <SettingsSurface
        view={{
          state,
          open: settingsOpen && !state.firstRun,
          section: settingsSection,
          query,
        }}
        actions={actions}
        onSection={setSettingsSection}
        onClose={() => setSettingsOpen(false)}
        onQuery={setQuery}
      />

      <main className="content" hidden={state.firstRun}>
        <ScreenSurface
          view={{ state: noticeState, query, searchFocus, compose }}
          actions={actions}
          onQuery={setQuery}
        />
        <LauncherEmpty
          visible={state.surface === "launcher" && !state.firstRun}
          onHome={openHomeTab}
        />
      </main>
    </>
  );
}
