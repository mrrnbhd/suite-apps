import type { MiniappInstallProgress } from "@suite/miniapp/contracts";
import {
  AppShelf,
  type AppShelfProps,
  type BackupSummaryView,
  CommandSurface,
  type CommandSurfaceSource,
  FirstRun,
  type FirstRunCatalogueState,
  type FirstRunMiniapp,
  type FirstRunTheme,
  type MiniappInstallNotice,
  type MiniappLibraryProps,
  MiniappSettings,
  type MiniappSettingsDataProps,
  type MiniappSettingsSection,
  MiniappToast,
  miniappMenuZones,
  miniappSettingsSections,
  type ScreensActions,
  ScreensSurface,
  type ScreenWidget,
  SuperappMenuBar,
  type SuperappMenuBarActions,
  type SuperappMenuBarOverlayRequest,
} from "@suite/ui/chrome";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type CatalogueRefreshView,
  commandClearsQuery,
  commandInvocationArgs,
  type OverlayDescriptor,
  type ScreenActionResult,
  type ShellState,
} from "../../../shared.js";
import { compareVersions } from "../../catalogueReducer.js";
import { syncPresentation, toSuperappMiniapp, toSuperappTabs } from "../state.js";
import type { ChromeActions, ChromeApi } from "./bridge.js";
import { LauncherEmpty } from "./LauncherEmpty.js";
import { chromeOverlayOpen, overlayReporter } from "./overlay.js";
import { commandDescriptor, settingsDescriptor, syncDescriptor } from "./overlayDescriptors.js";
import {
  type OverlayActionTargets,
  resolveOverlayTrigger,
  routeOverlayAction,
  routeOverlayClose,
} from "./overlayDispatch.js";
import { EMPTY_RELAY, SyncPanel } from "./SyncPanel.js";
import { refusalActionLabel, toCatalogueRows, toMiniappRows } from "./superappProps.js";

/**
 * The chrome page as one React tree.
 *
 * It is a read-only view of the state the main process pushes: it never reads a file,
 * keeps no document state, and every action answers with the new state. The superapp owns
 * the tabs, the Screens, the catalogue, the theme and the notice. The surfaces themselves
 * live in `@suite/ui/chrome`; this page maps the superapp's snapshot into their props.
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
  miniapps: [],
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
  overlayAvailable: false,
  miniappMenu: null,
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
export function firstRunMiniapps(state: ShellState): readonly FirstRunMiniapp[] {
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
        : { publisher: entry.publisher.id, publisherFingerprint: entry.publisher.fingerprint }),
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

/** The exact first-run row the review drew for an id; the install names its version. */
export function reviewedFirstRunMiniapp(
  miniapps: readonly FirstRunMiniapp[],
  id: string,
): FirstRunMiniapp | undefined {
  return miniapps.find((miniapp) => miniapp.id === id);
}

/** The wizard's view of the catalogue fetch, before and after a Retry. */
export type DeskCatalogueState = "unknown" | "loading" | "ready" | "failed";

export interface DeskCatalogueView {
  /** The superapp's sentence naming the source it used. */
  readonly source: string;
  /** A full state has arrived from the superapp at least once. */
  readonly received: boolean;
  /** A Retry is in flight. */
  readonly retrying: boolean;
  /** The retry's own refusal, when the request itself failed. */
  readonly failure: string | null;
}

/**
 * Whether a catalogue sentence reports a failed index read.
 *
 * `refreshCatalogue` never throws on a bad index: it falls back to the local
 * directory and names that source in `catalogueSource`. The healthy sentences name
 * the published index or the deliberate no-index local source. The other two read
 * `"…the published index was refused. …"` and `"The local catalogue directory is
 * in use. <message>"`, and the module's opening default is the second, which is also
 * the honest answer before a scan finishes.
 */
export function catalogueFetchFailed(source: string): boolean {
  if (source.length === 0) return false;
  if (source.startsWith("The published catalogue index is in use")) return false;
  if (source.includes("no catalogue index is configured")) return false;
  return (
    source.includes("the published index was refused") ||
    source.startsWith("The local catalogue directory is in use.")
  );
}

/**
 * The wizard's state: unknown before the first push, loading while a retry runs,
 * failed only when the superapp says the index could not be read, and ready otherwise.
 * An unknown or failed catalogue is never an empty catalogue.
 */
export function deskCatalogueState(view: DeskCatalogueView): DeskCatalogueState {
  if (view.failure !== null) return "failed";
  if (!view.received) return "unknown";
  if (view.retrying) return "loading";
  return catalogueFetchFailed(view.source) ? "failed" : "ready";
}

/** Replace the two fields a catalogue retry answers, leaving the rest of the state intact. */
export function applyCatalogueRefresh<T extends Pick<ShellState, "catalogue" | "catalogueSource">>(
  current: T,
  next: Pick<ShellState, "catalogue" | "catalogueSource">,
): T {
  return { ...current, catalogue: next.catalogue, catalogueSource: next.catalogueSource };
}

/** One catalogue retry request, passing the superapp's answer to the caller that draws it. */
export async function requestCatalogueRefresh(
  api: Pick<ChromeApi, "refreshCatalogue">,
  apply: (next: CatalogueRefreshView) => void,
): Promise<void> {
  const next = await api.refreshCatalogue();
  if (next !== undefined) apply(next);
}

export interface ChromeAppProps {
  readonly api: ChromeApi;
}

/**
 * Whether the superapp-corner toast is drawn.
 *
 * The overlay Settings surface owns the toast while it is up; the inline dialog owns
 * it when the overlay is unavailable. The superapp corner only draws when neither Settings
 * route is on screen, so one install never announces twice.
 */
export function superappToastVisible(input: {
  readonly settingsOpen: boolean;
  readonly overlaySurface: "settings" | "sync" | null;
  readonly firstRun: boolean;
}): boolean {
  return !input.firstRun && !input.settingsOpen && input.overlaySurface !== "settings";
}

export function ChromeApp({ api }: ChromeAppProps) {
  const [state, setState] = useState<ShellState>(DEFAULT_STATE);
  const [syncOpen, setSyncOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<MiniappSettingsSection>("appearance");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [backupSelection, setBackupSelection] = useState<{
    readonly token: string;
    readonly name: string;
    readonly summary: BackupSummaryView | null;
  } | null>(null);
  const [query, setQuery] = useState("");
  /** The stage each catalogue install the superapp is running has reached, by miniapp id. */
  const [installProgress, setInstallProgress] = useState<
    ReadonlyMap<string, MiniappInstallProgress>
  >(() => new Map());
  const [compose, setCompose] = useState(0);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [installNotices, setInstallNotices] = useState<readonly MiniappInstallNotice[]>([]);
  const [focusMiniappId, setFocusMiniappId] = useState<string | null>(null);
  const seenInstall = useRef<number | null>(null);
  const lastInstallAt = useRef(0);
  const [superappBar, setSuperappBar] = useState<HTMLDivElement | null>(null);
  const [openPicker, setOpenPicker] = useState(0);
  /** The bar's menus and picker, reported by `SuperappMenuBar`. */
  const [barPopover, setBarPopover] = useState(false);
  /** Which bar surface or full surface the superapp's overlay is drawing, or null. */
  const [overlayKind, setOverlayKind] = useState<
    "tab-switch" | "miniapp-fold" | "new-tab" | "command" | null
  >(null);
  /** Which full surface the overlay is drawing. It is not a bar menu, so it is separate. */
  const [overlaySurface, setOverlaySurface] = useState<"settings" | "sync" | null>(null);

  const received = useRef(false);
  /** Before the first full push the catalogue is unknown, not an empty success. */
  const [stateReceived, setStateReceived] = useState(false);
  const [catalogueRetrying, setCatalogueRetrying] = useState(false);
  const [catalogueFailure, setCatalogueFailure] = useState<string | null>(null);
  const reportedHeight = useRef(0);
  /** The bar's Settings control, so closing Settings can focus it again. */
  const settingsTrigger = useRef<HTMLElement | null>(null);
  /** The bar's sync pill, so closing the sync panel can focus it again. */
  const syncTrigger = useRef<HTMLElement | null>(null);

  /** Show the page's own notice; the next superapp push replaces it. */
  const notify = useCallback((text: string) => {
    setLocalNotice(text);
  }, []);

  const run = useCallback(
    (action: Promise<unknown> | unknown) => {
      Promise.resolve(action).catch((error: unknown) => {
        notify(message(error, "The superapp refused that action."));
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
          // A new state is the superapp's own notice; the page's refusal is spent.
          setLocalNotice(null);
        })
        .catch((error: unknown) => {
          notify(message(error, "The superapp refused that action."));
        });
    },
    [notify],
  );

  /** A placement action answers with the state and whether it changed; refusal is false. */
  const runScreenAction = useCallback(
    async (action: Promise<ScreenActionResult | undefined>): Promise<boolean> => {
      try {
        const result = await action;
        if (result?.state !== undefined) {
          setState(result.state);
          setLocalNotice(null);
        }
        return result?.changed === true;
      } catch (error: unknown) {
        notify(message(error, "The superapp refused that action."));
        return false;
      }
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
          notify(message(error, "The superapp refused that action."));
        });
    },
    [notify],
  );

  const actions = useMemo<ChromeActions>(
    () => ({ api, run, runAction, runRelay, notify }),
    [api, run, runAction, runRelay, notify],
  );

  /**
   * Re-read the catalogue from the wizard's error state.
   *
   * The index fetch lives in the main process, so the chrome asks for one request
   * and draws the answer. While it runs the wizard says it is reading, never that
   * the catalogue is empty.
   */
  const retryCatalogue = useCallback(() => {
    setCatalogueRetrying(true);
    setCatalogueFailure(null);
    void requestCatalogueRefresh(api, (next) =>
      setState((current) => applyCatalogueRefresh(current, next)),
    )
      .catch((error: unknown) => {
        const sentence = message(error, "The catalogue could not be read.");
        setCatalogueFailure(sentence);
        notify(sentence);
      })
      .finally(() => setCatalogueRetrying(false));
  }, [api, notify]);

  const backupData = useMemo<MiniappSettingsDataProps>(
    () => ({
      busy: backupBusy,
      notice: backupNotice,
      selected:
        backupSelection === null
          ? null
          : { name: backupSelection.name, summary: backupSelection.summary },
      onExport: (passphrase) => {
        setBackupBusy(true);
        setBackupNotice(null);
        void api
          .backupExport(passphrase)
          .then((result) => {
            setBackupBusy(false);
            if (result.message !== null) {
              setBackupNotice(result.message);
              notify(result.message);
            }
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            const sentence = message(error, "The backup could not be written.");
            setBackupNotice(sentence);
            notify(sentence);
          });
      },
      onChooseRestore: () => {
        setBackupNotice(null);
        setBackupBusy(true);
        void api
          .backupChoose()
          .then((selection) => {
            setBackupBusy(false);
            if (selection === null) return;
            setBackupSelection({ token: selection.token, name: selection.name, summary: null });
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            setBackupNotice(message(error, "The backup file could not be chosen."));
          });
      },
      onInspect: (passphrase) => {
        const selection = backupSelection;
        if (selection === null) return;
        setBackupBusy(true);
        setBackupNotice(null);
        void api
          .backupInspect(selection.token, passphrase)
          .then((result) => {
            setBackupBusy(false);
            if (!result.ok) {
              setBackupNotice(result.message);
              return;
            }
            setBackupSelection((current) =>
              current === null ? null : { ...current, summary: result.summary },
            );
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            setBackupNotice(message(error, "The backup could not be opened."));
          });
      },
      onRestore: ({ passphrase, includeIdentity, confirmReplace }) => {
        const selection = backupSelection;
        if (selection === null) return;
        setBackupBusy(true);
        setBackupNotice(null);
        void api
          .backupRestore({
            token: selection.token,
            passphrase,
            includeIdentity,
            confirmReplace,
          })
          .then((result) => {
            setBackupBusy(false);
            setBackupNotice(result.message);
            notify(result.message);
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            const sentence = message(error, "The backup could not be restored.");
            setBackupNotice(sentence);
            notify(sentence);
          });
      },
      onCancelRestore: () => {
        setBackupSelection(null);
        setBackupNotice(null);
      },
      resetBusy,
      resetNotice,
      onReset: () => {
        setResetBusy(true);
        setResetNotice(null);
        void api
          .reset()
          .then((result) => {
            if (result.ok) return;
            setResetBusy(false);
            setResetNotice(result.message);
            notify(result.message);
          })
          .catch((error: unknown) => {
            setResetBusy(false);
            const sentence = message(error, "The Suite data could not be cleared.");
            setResetNotice(sentence);
            notify(sentence);
          });
      },
    }),
    [api, backupBusy, backupNotice, backupSelection, notify, resetBusy, resetNotice],
  );

  const openHomeTab = useCallback(() => {
    run(api.home());
  }, [api, run]);

  const composeScreen = useCallback(() => {
    setCompose((count) => count + 1);
  }, []);

  /**
   * Every chrome surface that can cover the miniapp area, as one boolean.
   *
   * The bar's menus, the picker and the Command Surface draw inside this page; a miniapp view
   * is a native layer above it. The superapp hides the active view while one is up and restores
   * it only when the last one closes. Settings and the sync panel are drawn by the overlay
   * view above every miniapp, so they are not in this answer.
   */
  const overlayOpen = chromeOverlayOpen({
    bar: barPopover,
    command: commandOpen && !state.firstRun,
  });

  const reportOverlay = useMemo(
    () =>
      overlayReporter((open: boolean) => {
        void api.popover(open);
      }),
    [api],
  );

  useEffect(() => {
    reportOverlay(overlayOpen);
  }, [overlayOpen, reportOverlay]);

  // The inline surfaces are the failed-overlay fallback. Once the overlay page reports
  // ready, close the fallback Command Surface so it cannot keep the miniapp hidden.
  useEffect(() => {
    if (state.overlayAvailable) setCommandOpen(false);
  }, [state.overlayAvailable]);

  /**
   * Losing the window closes the surfaces the bar does not own.
   *
   * The bar menus and the picker close themselves; Settings, the Command Surface and the
   * sync panel are this page's own state, and the superapp restores the miniapp on a lost window.
   * Closing them keeps the two sides agreeing about what is on screen.
   */
  useEffect(() => {
    if (!overlayOpen) return;
    const onBlur = (): void => {
      setSettingsOpen(false);
      setCommandOpen(false);
      setSyncOpen(false);
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [overlayOpen]);

  /**
   * The sync panel is the one surface with no backdrop: a press anywhere but the panel or
   * its pill closes it, so a click-away reaches the same close the other overlays get.
   */
  useEffect(() => {
    if (!syncOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (document.getElementById("sync-panel")?.contains(target) === true) return;
      if (
        target instanceof Element &&
        target.closest('[data-handbook-region="sync-status"]') !== null
      ) {
        return;
      }
      setSyncOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [syncOpen]);

  const nextSection = useCallback(
    (section?: string): MiniappSettingsSection => {
      return typeof section === "string" &&
        miniappSettingsSections.includes(section as MiniappSettingsSection)
        ? (section as MiniappSettingsSection)
        : settingsSection;
    },
    [settingsSection],
  );

  /**
   * Open Settings above the miniapps.
   *
   * The overlay is a layer above every miniapp, so the active view is never hidden for it.
   * The inline surface is the fallback only when the overlay page failed to load and there
   * is no miniapp to cover (a Screen tab or Home); with a miniapp up, the superapp says why instead
   * of drawing a panel behind it.
   */
  const openSettings = useCallback(
    (section?: string, trigger?: HTMLElement) => {
      // Only the bar's own control hands over an element; every other route leaves the
      // surface without a focus target rather than guessing at one.
      settingsTrigger.current = trigger ?? null;
      const target = nextSection(section);
      setSettingsSection(target);
      if (state.overlayAvailable) {
        setOverlayKind(null);
        setOverlaySurface("settings");
        run(api.overlayOpen(settingsDescriptor(state, target)));
        return;
      }
      if (state.surface === "miniapp") {
        notify("Settings could not open: the overlay page is unavailable.");
        return;
      }
      setSettingsOpen(true);
    },
    [api, nextSection, notify, run, state],
  );

  /** Open the relay panel above the miniapps, or say why it cannot be drawn. */
  const openSync = useCallback(
    (trigger?: HTMLElement) => {
      syncTrigger.current = trigger ?? null;
      if (state.overlayAvailable) {
        setOverlayKind(null);
        setOverlaySurface("sync");
        run(api.overlayOpen(syncDescriptor(state.relay)));
        return;
      }
      if (state.surface === "miniapp") {
        notify("Sync could not open: the overlay page is unavailable.");
        return;
      }
      setSyncOpen(true);
    },
    [api, notify, run, state],
  );

  /**
   * Open the Command Surface above the miniapps, or close it on the same route again.
   *
   * With the overlay page up, the surface is live in the overlay: the descriptor names
   * the active miniapp and the surface asks main for everything else. The inline surface is
   * only the failed-overlay fallback, so `commandOpen` stays false here and the chrome
   * never hides the miniapp for the live surface. The same route toggles it closed.
   */
  const openCommands = useCallback(() => {
    if (state.firstRun) return;
    if (!state.overlayAvailable) {
      setCommandOpen((open) => !open);
      return;
    }
    if (overlayKind === "command") {
      run(api.overlayClose());
      return;
    }
    const active = state.tabs.find((tab) => tab.id === state.activeTabId);
    const activeMiniappId =
      active !== undefined && active.kind === "miniapp" ? active.miniappId : null;
    setOverlaySurface(null);
    setOverlayKind("command");
    run(api.overlayOpen(commandDescriptor(activeMiniappId)));
  }, [
    api,
    overlayKind,
    run,
    state.activeTabId,
    state.firstRun,
    state.overlayAvailable,
    state.tabs,
  ]);

  /**
   * Hand one bar surface to the superapp's transparent overlay.
   *
   * The bar stays presentational: it describes the rows it would have drawn, and this
   * page turns that into the superapp's descriptor. The miniapp is never hidden for it; the
   * overlay is a layer above every miniapp.
   */
  const requestOverlay = useCallback(
    (request: SuperappMenuBarOverlayRequest) => {
      const base = { trigger: request.trigger, anchor: request.anchor };
      let descriptor: OverlayDescriptor;
      if (request.kind === "tab-switch") {
        descriptor = { ...base, kind: "tab-switch", payload: { rows: request.rows } };
      } else if (request.kind === "miniapp-fold") {
        descriptor = { ...base, kind: "miniapp-fold", payload: { groups: request.groups } };
      } else {
        descriptor = { ...base, kind: "new-tab", payload: request.data };
      }
      setOverlaySurface(null);
      setOverlayKind(request.kind);
      run(api.overlayOpen(descriptor));
    },
    [api, run],
  );

  /** Every overlay action the chrome owns, in one set of handlers. */
  const overlayTargets = useMemo<OverlayActionTargets>(
    () => ({
      activateTab: (tabId) => run(api.activateTab(tabId)),
      miniappMenu: (action) => {
        void api.miniappMenuAction(action);
      },
      openMiniapp: (miniappId) => run(api.openMiniapp(miniappId)),
      openDocument: (miniappId, documentId) => run(api.openDocument(miniappId, documentId)),
      newDocument: (miniappId) => run(api.newDocument(miniappId)),
      openScreen: (screenId) => run(api.openScreen(screenId)),
      newScreen: composeScreen,
      openSettings: (section) => openSettings(section),
      settingsSection: setSettingsSection,
      settingsTheme: (choice) => run(api.setTheme(choice)),
      settingsSetHome: (screenId) => run(api.setHomeScreen(screenId)),
      installMiniapp: (miniappId, version) => run(api.installCatalogueMiniapp(miniappId, version)),
      reaskConsent: (miniappId, capability) => run(api.reaskConsent(miniappId, capability)),
      uninstallMiniapp: (miniappId, version) => run(api.uninstallMiniapp(miniappId, version)),
      addMiniapp: () => run(api.installMiniapp()),
      rotatePublisher: () => run(api.rotatePublisher()),
      importRevocation: () => run(api.importRevocation()),
      syncStart: () => runRelay(api.relayStart()),
      syncStop: () => runRelay(api.relayStop()),
    }),
    [api, composeScreen, openSettings, run, runRelay],
  );

  /** Put the keyboard back on the control that opened the surface. */
  const focusTrigger = useCallback((triggerName: string) => {
    const trigger = resolveOverlayTrigger(triggerName, {
      settings: settingsTrigger.current,
      sync: syncTrigger.current,
    });
    if (trigger !== null) trigger.focus();
    else document.getElementById("superapp-bar")?.querySelector<HTMLElement>("button")?.focus();
  }, []);

  /**
   * Every overlay close comes back here.
   *
   * Focus goes to the trigger the descriptor named first, then a chosen row runs its
   * action. An in-place change (a Settings section, a theme, a relay control) arrives on
   * the overlay-action channel instead and leaves the surface open. Both use the same
   * handlers the inline surfaces call, so the page keeps one policy.
   */
  const overlayTargetsRef = useRef(overlayTargets);
  overlayTargetsRef.current = overlayTargets;
  useEffect(() => {
    api.onOverlayClosed((message) => {
      setOverlayKind(null);
      setOverlaySurface(null);
      routeOverlayClose(message, focusTrigger, (action) =>
        routeOverlayAction(action, overlayTargetsRef.current),
      );
    });
    api.onOverlayAction((action) => routeOverlayAction(action, overlayTargetsRef.current));
  }, [api, focusTrigger]);

  // A batch is one toast. Two installs within 1.5 seconds share a live region; a later
  // install replaces it rather than stacking a second one.
  useEffect(() => {
    const notice = state.installNotice ?? null;
    if (notice === null || notice.at === seenInstall.current) return;
    seenInstall.current = notice.at;
    const now = Date.now();
    setInstallNotices((current) =>
      current.length > 0 && now - lastInstallAt.current < 1_500 ? [...current, notice] : [notice],
    );
    lastInstallAt.current = now;
  }, [state.installNotice]);

  const installProgressFor = useCallback(
    (miniappId: string) => installProgress.get(miniappId) ?? null,
    [installProgress],
  );

  const library = useMemo<MiniappLibraryProps>(
    () => ({
      miniapps: toMiniappRows(state),
      catalogue: toCatalogueRows(state),
      cataloguePresent: state.catalogue.length > 0,
      catalogueSource: state.catalogueSource,
      refusalLabel: refusalActionLabel,
      query,
      onQuery: setQuery,
      openMiniappIds: state.tabs
        .filter((tab) => tab.kind === "miniapp")
        .map((tab) => tab.miniappId),
      onOpenMiniapp: (id) => run(api.openMiniapp(id)),
      onInstallMiniapp: (id, version) => api.installCatalogueMiniapp(id, version),
      onReaskConsent: (miniappId, capability) => run(api.reaskConsent(miniappId, capability)),
      onUninstallMiniapp: (id, version) => run(api.uninstallMiniapp(id, version)),
      onAddMiniapp: () => api.installMiniapp(),
      onRotateKey: () => api.rotatePublisher(),
      onAddRevocation: () => api.importRevocation(),
      onError: (error) => notify(message(error, "The superapp refused that action.")),
      installProgress: installProgressFor,
    }),
    [api, installProgressFor, notify, query, run, state],
  );

  /**
   * Home's launcher body: installed apps as marks, plus the catalogue path.
   *
   * The catalogue and preview stay in Settings; Home is a shelf, not a second
   * library. Every action is the superapp's existing one.
   */
  const homeGrid = useMemo<AppShelfProps>(
    () => ({
      miniapps: library.miniapps,
      onOpen: library.onOpenMiniapp,
      onAddApps: () => openSettings("miniapps"),
      ...(library.onAddMiniapp === undefined ? {} : { onAddMiniapp: library.onAddMiniapp }),
      ...(library.onError === undefined ? {} : { onError: library.onError }),
    }),
    [library, openSettings],
  );

  const superappBarActions = useMemo<SuperappMenuBarActions>(
    () => ({
      activate: (id) => run(api.activateTab(id)),
      close: (id) => run(api.closeTab(id)),
      tabMenu: (id) => {
        void api.tabMenu(id);
      },
      newTab: () => run(api.newTab()),
      home: openHomeTab,
      settings: openSettings,
      openCommands,
      toggleSync: (trigger) => openSync(trigger),
      // The bar's own control keeps the section the person last opened; Appearance is the
      // initial one, so a first press lands there. The element comes back on close.
      openSettings: (trigger) => openSettings(undefined, trigger),
      // The miniapp's own control was used. The id is the miniapp's word for it, so the superapp
      // forwards it unchanged and never decides what it means.
      miniappMenuAction: (action) => {
        void api.miniappMenuAction(action);
      },
      picker: {
        load: () => api.picker(),
        openMiniapp: (id) => run(api.openMiniapp(id)),
        openDocument: (miniappId, documentId) => run(api.openDocument(miniappId, documentId)),
        newDocument: (miniappId) => run(api.newDocument(miniappId)),
        openScreen: (id) => run(api.openScreen(id)),
        newScreen: composeScreen,
      },
    }),
    [api, run, openHomeTab, composeScreen, openCommands, openSettings, openSync],
  );

  const screenActions = useMemo<ScreensActions>(
    () => ({
      openScreen: (id) => run(api.openScreen(id)),
      setHomeScreen: (id) => runAction(api.setHomeScreen(id)),
      duplicateScreen: (id) => runAction(api.duplicateScreen(id)),
      deleteScreen: (id, replacementId) => runAction(api.deleteScreen(id, replacementId)),
      exportScreen: (id) => runAction(api.exportScreen(id)),
      importScreen: () => runAction(api.importScreen()),
      renameScreen: (id, name) => runAction(api.renameScreen(id, name)),
      createScreen: (name) => runAction(api.createScreen(name)),
      addWidget: (registryId) => runScreenAction(api.addWidget(registryId)),
      removeWidget: (registryId) => runScreenAction(api.removeWidget(registryId)),
      moveWidget: (registryId, direction) => runScreenAction(api.moveWidget(registryId, direction)),
      resizeWidget: (registryId, size) => runScreenAction(api.resizeWidget(registryId, size)),
      placeWidget: (registryId, x, y) => runScreenAction(api.placeWidget(registryId, x, y)),
      reorderWidget: (registryId, beforeRegistryId) =>
        runScreenAction(api.reorderWidget(registryId, beforeRegistryId)),
      undoScreen: () => runScreenAction(api.undoScreenWidget()),
      openCatalogue: () => openSettings("miniapps"),
      newTab: () => run(api.newTab()),
      installMiniapp: () => run(api.installMiniapp()),
      openMiniapp: (id) => run(api.openMiniapp(id)),
      newDocument: (miniappId) => run(api.newDocument(miniappId)),
    }),
    [api, openSettings, run, runAction, runScreenAction],
  );

  const commandSource = useMemo<CommandSurfaceSource>(
    () => ({
      list: (commandQuery, mode, miniappId, scope) =>
        api.commandList(commandQuery, mode, miniappId, scope),
      search: (commandQuery, scope) => api.commandSearch(commandQuery, scope),
      items: (miniappId, scopeId, limit) => api.commandItems(miniappId, scopeId, limit),
      invoke: async (command, text) => {
        const outcome = await api.commandInvoke(
          command.id,
          command.scope || "global",
          commandInvocationArgs(command.id, text),
        );
        return { outcome, clearQuery: commandClearsQuery(command.id, outcome) };
      },
      capture: (miniappId, scopeId, text) =>
        api.commandCapture(miniappId, scopeId, { title: text }),
      openItem: (miniappId, scopeId, itemId) => api.commandOpen(miniappId, scopeId, itemId),
      openHit: (hit) => api.commandOpenLink(hit.open),
      clearRecents: () => api.commandClearRecents(),
    }),
    [api],
  );

  const renderSuperappWidget = useCallback(
    (widget: ScreenWidget) =>
      widget.source === "superapp" && widget.registryId === "desk.apps" ? (
        <AppShelf {...homeGrid} />
      ) : null,
    [homeGrid],
  );

  // The superapp's pushes, the picker request and the View menu's Settings item.
  useEffect(() => {
    api.onPick(() => setOpenPicker((count) => count + 1));
    api.onOpenSettings((section) => openSettings(section));
    api.onState((next) => {
      if (!next) return;
      received.current = true;
      setStateReceived(true);
      setState(next);
      setLocalNotice(null);
    });
    api
      .state()
      .then((initial) => {
        if (!received.current && initial) {
          setState(initial);
          setStateReceived(true);
        }
      })
      .catch((error: unknown) => {
        notify(message(error, "The superapp did not answer."));
      });
  }, [api, openSettings, notify]);

  // A stage the main process reports for this page's own install. A finished or
  // cancelled row is removed; a failed one stays until the next install replaces it.
  useEffect(() => {
    return api.onInstallProgress((update) => {
      setInstallProgress((current) => {
        if (update.progress === null || update.progress.stage === "done") {
          if (!current.has(update.miniappId)) return current;
          const next = new Map(current);
          next.delete(update.miniappId);
          return next;
        }
        const next = new Map(current);
        next.set(update.miniappId, update.progress);
        return next;
      });
    });
  }, [api]);

  // The page's own keyboard, unchanged: Escape closes a surface, Mod+T/W/K are the superapp's.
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
      if (event.key === "Escape" && syncOpen) {
        event.preventDefault();
        setSyncOpen(false);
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
        openCommands();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [api, commandOpen, openCommands, openHomeTab, run, settingsOpen, state.activeTabId, syncOpen]);

  // The superapp applies one theme to every open app and every miniapp opened later.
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

  /*
   * Keep the full surfaces in step with the state they draw.
   *
   * The overlay holds the descriptor it was given; when the relay, the miniapp rows or the
   * Screen list changes, the chrome sends the same surface a fresh descriptor. The key
   * makes a no-op broadcast a no-op redraw, so typing in the library's search keeps its
   * focus. The section is part of the key because the chrome owns it once chosen.
   */
  const relay = state.relay;
  useEffect(() => {
    if (overlaySurface !== "sync") return;
    run(api.overlayOpen(syncDescriptor(relay)));
  }, [api, overlaySurface, relay, run]);

  const libraryKey = useMemo(
    () =>
      JSON.stringify({
        miniapps: state.miniapps,
        catalogue: state.catalogue,
        catalogueSource: state.catalogueSource,
        screens: state.screenList,
      }),
    [state.miniapps, state.catalogue, state.catalogueSource, state.screenList],
  );
  const latestState = useRef(state);
  latestState.current = state;
  const lastSettingsPush = useRef<string | null>(null);
  const settingsPushKey = `${settingsSection}:${focusMiniappId ?? ""}:${libraryKey}`;
  useEffect(() => {
    if (overlaySurface !== "settings") return;
    if (lastSettingsPush.current === settingsPushKey) return;
    lastSettingsPush.current = settingsPushKey;
    run(api.overlayOpen(settingsDescriptor(latestState.current, settingsSection, focusMiniappId)));
  }, [api, focusMiniappId, overlaySurface, run, settingsPushKey, settingsSection]);

  const active = state.tabs.find((tab) => tab.id === state.activeTabId);
  useEffect(() => {
    document.body.dataset.surface = state.surface;
    document.title = active ? `${active.title} — Suite Desk` : "Suite Desk";
  }, [active, state.surface]);

  // The bar is one row on a Screen and two when a miniapp published material, and both rows
  // follow density, so the main process is told what the bar really is.
  useEffect(() => {
    if (superappBar === null) return;
    const report = (): void => {
      const height = Math.ceil(superappBar.getBoundingClientRect().height);
      if (!Number.isFinite(height) || height <= 0 || height === reportedHeight.current) return;
      reportedHeight.current = height;
      void api.chromeHeight(height);
    };
    report();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(report);
    observer.observe(superappBar);
    return () => observer.disconnect();
  }, [api, superappBar]);

  const activeMiniappId =
    active !== undefined && active.kind === "miniapp" ? active.miniappId : null;
  const sync = syncPresentation(state.relay);
  const miniapp = toSuperappMiniapp(
    miniappMenuZones(state.miniappMenu, superappBarActions.miniappMenuAction),
  );
  const noticeState: ShellState = localNotice === null ? state : { ...state, notice: localNotice };

  const toast = (placement: "superapp" | "dialog"): ReactNode => (
    <MiniappToast
      notices={installNotices}
      placement={placement}
      onDetails={(notice) => {
        openSettings("miniapps");
        setFocusMiniappId(notice.id);
        setInstallNotices([]);
      }}
      onDismiss={() => setInstallNotices([])}
    />
  );

  const closeSettings = (): void => {
    setSettingsOpen(false);
    setFocusMiniappId(null);
  };

  const wizardMiniapps = firstRunMiniapps(state);

  const catalogueState = deskCatalogueState({
    source: state.catalogueSource,
    received: stateReceived,
    retrying: catalogueRetrying,
    failure: catalogueFailure,
  });
  const wizardCatalogueState: FirstRunCatalogueState =
    catalogueState === "failed" ? "error" : catalogueState === "ready" ? "ready" : "loading";
  const wizardCatalogueError =
    catalogueFailure ?? (catalogueState === "failed" ? state.catalogueSource : null);

  return (
    <>
      <div id="superapp-bar" hidden={state.firstRun} ref={setSuperappBar}>
        <SuperappMenuBar
          tabs={toSuperappTabs(state.tabs)}
          activeTabId={state.activeTabId}
          sync={{ ...sync, open: syncOpen }}
          commandOpen={commandOpen}
          {...(miniapp === undefined ? {} : { miniapp })}
          miniappKey={state.activeTabId ?? "none"}
          openPicker={openPicker}
          syncPanelId="sync-panel"
          onPopoverChange={setBarPopover}
          {...(state.overlayAvailable ? { onOverlay: requestOverlay } : {})}
          overlayOpen={overlayKind}
          actions={superappBarActions}
        />
      </div>

      <div id="first-run" hidden={state.firstRun !== true}>
        {state.firstRun ? (
          <FirstRun
            miniapps={wizardMiniapps}
            theme={firstRunTheme(state)}
            onThemeChange={(theme) => run(api.setTheme(theme))}
            installProgress={installProgressFor}
            onInstall={async (id) => {
              const reviewed = reviewedFirstRunMiniapp(wizardMiniapps, id);
              if (reviewed?.version === undefined) {
                return {
                  id,
                  ok: false,
                  detail: "This app is not in the catalogue this device verified.",
                };
              }
              // The install names the exact version the review drew, so a second
              // catalogue row for the same id cannot install a different archive.
              const result = await api.installFirstRunMiniapp(id, reviewed.version);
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
            catalogueState={wizardCatalogueState}
            catalogueError={wizardCatalogueError}
            onRefreshCatalogue={retryCatalogue}
          />
        ) : null}
      </div>

      <SyncPanel
        view={{
          relay: { ...EMPTY_RELAY, ...(state.relay ?? {}) },
          visible: syncOpen && !state.firstRun,
        }}
        onStart={() => actions.runRelay(api.relayStart())}
        onStop={() => actions.runRelay(api.relayStop())}
      />

      <CommandSurface
        open={commandOpen && !state.firstRun}
        activeMiniappId={activeMiniappId}
        source={commandSource}
        onClose={() => setCommandOpen(false)}
      />

      <MiniappSettings
        open={settingsOpen && !state.firstRun}
        section={settingsSection}
        theme={state.theme}
        themeChoices={state.themeChoices}
        screens={state.screenList}
        library={library}
        focusMiniappId={focusMiniappId}
        toast={settingsOpen && !state.overlayAvailable ? toast("dialog") : undefined}
        data={backupData}
        onSection={setSettingsSection}
        onClose={closeSettings}
        returnFocusTo={settingsTrigger.current}
        onSetTheme={(choice) => run(api.setTheme(choice))}
        onOpenScreen={(id) => run(api.openScreen(id))}
        onSetHomeScreen={(id) => run(api.setHomeScreen(id))}
      />

      {superappToastVisible({
        settingsOpen,
        overlaySurface,
        firstRun: state.firstRun,
      })
        ? toast("superapp")
        : null}

      <main className="content" hidden={state.firstRun}>
        <ScreensSurface
          superappLabel="Suite Desk"
          view={{
            tabs: state.tabs,
            activeTabId: state.activeTabId,
            surface: state.surface,
            firstRun: state.firstRun,
            screens: state.screens,
            screenList: state.screenList,
            homeScreenId: state.homeScreenId,
            screenManagerNote: state.screenManagerNote,
            notice: noticeState.notice,
            reminderStatus: noticeState.reminderStatus,
            miniapps: state.miniapps.map((miniappView) => ({
              id: miniappView.id,
              name: miniappView.name,
            })),
            compose,
          }}
          actions={screenActions}
          renderSuperappWidget={renderSuperappWidget}
        />
        <LauncherEmpty
          visible={state.surface === "launcher" && !state.firstRun}
          onHome={openHomeTab}
        />
      </main>
    </>
  );
}
