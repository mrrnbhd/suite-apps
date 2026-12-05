import { App as NativeApp } from "@capacitor/app";
import { publisherKeyFingerprint } from "@suite/miniapp";
import type { MiniappInstallProgress } from "@suite/miniapp/contracts";
import {
  MAX_SCREEN_PLACEMENTS,
  SCREEN_FILE_MEDIA_TYPE,
  screenPlacementCount,
} from "@suite/miniapp/screens";
import {
  AppShelf,
  type AppShelfProps,
  type BackupSummaryView,
  type CommandRow,
  CommandSurface,
  type CommandSurfaceSource,
  FirstRun,
  type FirstRunCatalogueState,
  type FirstRunInstall,
  type FirstRunTheme,
  type MiniappInstallNotice,
  type MiniappLibraryProps,
  MiniappSettings,
  type MiniappSettingsDataProps,
  type MiniappSettingsSection,
  MiniappToast,
  miniappSettingsSections,
  NoticeBar,
  type ScreenSummary,
  type ScreensActions,
  ScreensSurface,
  type ScreenWidget,
  SuperappMenuBar,
  type SuperappMenuBarActions,
  type SuperappMenuBarPickerData,
  type ThemeChoice,
} from "@suite/ui/chrome";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CaptureIntent,
  DeviceKey,
  MiniappCapability,
  ModuleSuperapp,
  ModuleViewProps,
  SuiteGoModule,
  ThemeDensity,
} from "../contract/index.js";
import { FIRST_PARTY_PUBLISHER_ID, isMiniappCapability } from "../contract/index.js";
import { scratchModule } from "../modules/scratch/index.js";
import {
  backupFileName,
  exportGoBackup,
  GO_BACKUP_LIMITS,
  inspectGoBackup,
  restoreGoBackup,
} from "../superapp/backup.js";
import { createGoBackupStore } from "../superapp/backupStore.js";
import { type CatalogueEntry, createCatalogue } from "../superapp/catalogue.js";
import { CAPABILITY_REASONS, type ConsentRecord, openConsentRecord } from "../superapp/consent.js";
import { createDocumentStore, documentsPresent } from "../superapp/documents.js";
import { createFileService, mimeFor } from "../superapp/files.js";
import { createMiniappFiles, miniappFilesScopeOf } from "../superapp/miniappFiles.js";
import {
  createFilesystemIdentityStorage,
  createMiniappIdentity,
  openDeviceKey,
  refusedMiniappIdentity,
} from "../superapp/miniappIdentity.js";
import {
  createMiniappStore,
  type InstalledMiniapp,
  MINIAPP_PUBLIC_KEY,
} from "../superapp/miniapps.js";
import { createNotifications } from "../superapp/notifications.js";
import {
  completeFirstRun,
  firstRunDecision,
  firstRunRecord,
  markFirstRunStarted,
  probeFailureDecision,
} from "../superapp/onboarding.js";
import { createRecents, type RecentEntry } from "../superapp/recents.js";
import { createGoResetSuite } from "../superapp/reset.js";
import {
  GO_APPS_WIDGET,
  GO_SUPERAPP_APP_NAME,
  type GoScreenSummary,
  openScreenSet,
  type ScreenSet,
} from "../superapp/screens.js";
import { createKeyValueStore } from "../superapp/storage.js";
import {
  closeTab,
  createTabStore,
  EMPTY_TABS,
  ensureScreenTab,
  focusTab,
  miniappTabId,
  openMiniappTab,
  openScreenTab,
  removeMiniappTabs,
  removeScreenTabs,
  renameTab,
  retainTabs,
  screenTabId,
  showHome,
  surfaceOf,
  type TabState,
} from "../superapp/tabs.js";
import {
  applyDensity,
  setThemeChoice as applyThemeChoice,
  currentLegibility,
  DENSITIES,
  type GoThemeChoice,
  hasStoredThemeChoice,
  paintTheme,
  readDensity,
  readThemeChoice,
  resolveTheme,
  themeOptions,
  watchColorScheme,
  watchLegibility,
} from "../superapp/theme.js";
import { ConsentSheet } from "./ConsentSheet.js";
import { IsolatedModule } from "./IsolatedModule.js";
import { MountedModule } from "./MountedModule.js";
import { handleSettingsEscape } from "./settingsEscape.js";
import {
  consentLabel,
  installedPublisherFingerprints,
  type PublisherViews,
  preferredWidgetSize,
  refusalActionLabel,
  screenDetail,
  shellWidgetRegistry,
  toCatalogueRows,
  toFirstRunMiniapps,
  toMiniappRows,
  toScreenMiniapps,
  toSuperappTabs,
} from "./superappProps.js";

/**
 * The container.
 *
 * It holds a registry of declarations, one document store, the superapp's own Screen set
 * and a tab strip in the shared chrome's shape. It imports one reference module
 * (Scratch, development only); every other app arrives as an installed miniapp.
 *
 * There is no branch on a domain id anywhere in this file. If one appears, the
 * container has started learning a domain.
 */

const documents = createDocumentStore();
const shellStorage = createKeyValueStore("shell");
const recents = createRecents(shellStorage);
const files = createFileService();
const miniapps = createMiniappStore();
const catalogue = createCatalogue({ miniapps, store: createKeyValueStore("catalogue") });
const notifications = createNotifications();
const tabStore = createTabStore(shellStorage);
const screenStorage = createKeyValueStore("screens");
const identityStorage = createFilesystemIdentityStorage();
const backupStore = createGoBackupStore({ identity: identityStorage });
const resetAdapter = createGoResetSuite({
  cancelReminders: () => notifications.cancelAll(),
});

/**
 * Dev handles, for `pnpm android:eval`.
 *
 * These remain for device checks that call a store directly — a signed file, a list, a
 * removal — without walking the UI.
 */
let reloadMiniappsFromDev: () => void = () => undefined;

Object.assign(globalThis, {
  __suiteGoDev: {
    reload: () => reloadMiniappsFromDev(),
    install: (base64: string) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1)
        bytes[index] = binary.charCodeAt(index);
      return miniapps.install(bytes);
    },
    list: () => miniapps.list(),
    setIdleRelease: (ms: number) => {
      IDLE_RELEASE_MS = ms;
    },
    uninstall: (id: string) => miniapps.uninstall(id),
  },
});
paintTheme();

/**
 * How long an inactive miniapp stays mounted before it is released and its edit
 * flushed. A `let` so `__suiteGoDev.setIdleRelease` can shorten it for a test.
 */
let IDLE_RELEASE_MS = 5 * 60_000;

function miniappAsModule(
  miniapp: InstalledMiniapp,
  onTitleChange: (title: string) => void,
  onConsent?: (capability: MiniappCapability) => Promise<boolean>,
): SuiteGoModule {
  const { id, name } = miniapp.manifest;
  let flushFrame: () => Promise<void> = async () => undefined;
  const acceptFlush = (flush: () => Promise<void>) => {
    flushFrame = flush;
  };
  const flush = async () => {
    try {
      await flushFrame();
    } catch (error) {
      console.error(`Suite Go: ${name} did not flush its document`, error);
    }
  };

  return {
    id,
    name,
    icon: "box",
    capabilities: ["documents"],
    accepts: [],
    register: () => ({
      view: ({ superapp }: ModuleViewProps) => (
        <IsolatedModule
          superapp={superapp}
          prepareEntry={(bootstrapUrl, context) =>
            miniapps.prepareEntry(miniapp, bootstrapUrl, context)
          }
          title={name}
          manifest={miniapp.manifest}
          onFrameReady={acceptFlush}
          onTitleChange={onTitleChange}
          onListRecents={async () =>
            (await recents.list())
              .filter((entry) => entry.moduleId === id)
              .map((entry) => ({
                miniappId: id,
                documentId: entry.documentId,
                name: entry.title,
                openedAt: entry.openedAt,
              }))
          }
          {...(onConsent ? { consent: onConsent } : {})}
        />
      ),
      flush,
      dispose: flush,
    }),
  };
}

interface PendingConsent {
  readonly miniappName: string;
  readonly capability: MiniappCapability;
  readonly reason: string;
  readonly resolve: (granted: boolean) => void;
}

interface MiniappConsentIdentity {
  readonly publisherId: string;
  readonly miniappId: string;
  readonly version: string;
  readonly name: string;
}

export function App() {
  const [tabs, setTabs] = useState<TabState>(EMPTY_TABS);
  /**
   * The wizard covers the chrome until the profile records its one completion.
   *
   * `null` is the one moment the superapp does not know: a keyless profile may be a
   * fresh install, or an upgrade from before the wizard. It inspects documents,
   * theme and installed apps before showing either surface.
   */
  const [firstRun, setFirstRun] = useState<boolean | null>(() => {
    const decision = firstRunDecision(firstRunRecord(), null);
    if (decision === "chrome") return false;
    if (decision === "wizard") return true;
    return null;
  });
  /** The bounded upgrade probe could not read the document store. */
  const [probeFailed, setProbeFailed] = useState(false);
  /** Bumped by the probe screen's Retry, so the effect runs again. */
  const [probeAttempt, setProbeAttempt] = useState(0);
  const [mounted, setMounted] = useState<readonly string[]>([]);
  const [restored, setRestored] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [installed, setInstalled] = useState<readonly InstalledMiniapp[]>([]);
  const [catalogueEntries, setCatalogueEntries] = useState<readonly CatalogueEntry[]>([]);
  const [catalogueNotice, setCatalogueNotice] = useState<string | null>(null);
  /** The stage each catalogue install is at, by miniapp id. */
  const [installProgress, setInstallProgress] = useState<
    ReadonlyMap<string, MiniappInstallProgress>
  >(() => new Map());
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueLoaded, setCatalogueLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [installNotices, setInstallNotices] = useState<readonly MiniappInstallNotice[]>([]);
  const [focusMiniappId, setFocusMiniappId] = useState<string | null>(null);
  const lastInstallAt = useRef(0);
  const [recent, setRecent] = useState<readonly RecentEntry[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<MiniappSettingsSection>("appearance");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [backupSelection, setBackupSelection] = useState<{
    readonly name: string;
    readonly summary: BackupSummaryView | null;
  } | null>(null);
  const backupBytes = useRef<Uint8Array | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);
  const [openPicker, setOpenPicker] = useState(0);
  const [compose, setCompose] = useState(0);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [themeChoice, setThemeChoiceState] = useState<GoThemeChoice>(() => readThemeChoice());
  const [density, setDensityState] = useState<ThemeDensity>(() => readDensity());
  const [theme, setThemeTokens] = useState(() => resolveTheme());
  const [legibility, setLegibilityState] = useState(() => currentLegibility());
  const [deviceKey, setDeviceKey] = useState<DeviceKey | null>(null);
  const [consent, setConsent] = useState<ConsentRecord | null>(null);
  const [consentVersion, setConsentVersion] = useState(0);
  const [pendingConsent, setPendingConsent] = useState<PendingConsent | null>(null);
  const [publisherFingerprints, setPublisherFingerprints] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  /** The fingerprint of the key this build pins; every catalogue install is checked against it. */
  const [pinnedPublisherFingerprint, setPinnedPublisherFingerprint] = useState<string | null>(null);
  const [screensVersion, setScreensVersion] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === "undefined" ? 1024 : window.innerWidth,
  );

  const screensRef = useRef<ScreenSet | null>(null);
  const cleanups = useRef(new Map<string, () => Promise<void>>());
  const flushes = useRef(new Map<string, () => Promise<void>>());
  const idleTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  /** The bar's Settings control, so closing Settings can focus it again. */
  const settingsTrigger = useRef<HTMLElement | null>(null);
  // The frame bridge is built once per miniapp, while consent state changes. The
  // ref keeps the latest gate without rebuilding an installed miniapp's bridge.
  const askConsentRef = useRef<
    (moduleId: string, capability: MiniappCapability) => Promise<boolean>
  >(async () => false);

  useEffect(() => watchColorScheme(setThemeTokens), []);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The legibility axis follows the window, not a setting: a tablet gets the tablet
  // layer and a phone or desktop keeps the values that shipped.
  useEffect(
    () =>
      watchLegibility((next) => {
        setLegibilityState(next);
        applyDensity(density, next);
        setThemeTokens(resolveTheme(density));
      }),
    [density],
  );

  const changeTheme = useCallback((choice: GoThemeChoice) => {
    setThemeChoiceState(choice);
    setThemeTokens(applyThemeChoice(choice));
  }, []);

  const changeDensity = useCallback(
    (next: ThemeDensity) => {
      setDensityState(next);
      applyDensity(next, legibility);
      setThemeTokens(resolveTheme(next));
    },
    [legibility],
  );

  const refreshRecents = useCallback(async () => {
    setRecent(await recents.list());
  }, []);

  const refresh = useCallback(async () => {
    try {
      await refreshRecents();
      setInstalled(await miniapps.discover());
    } catch (error) {
      console.error("Suite Go: the installed apps could not be read", error);
      setNotice("The installed apps could not be read. Their files were left alone.");
    } finally {
      // The onboarding decision and the tab restore both wait for this; a failed
      // discovery must not leave the shell on its opening state forever.
      setLoaded(true);
    }
  }, [refreshRecents]);

  const reloadMiniapps = useCallback(async () => {
    setInstalled(await miniapps.discover());
  }, []);

  useEffect(() => {
    reloadMiniappsFromDev = () => void reloadMiniapps();
  }, [reloadMiniapps]);

  // The Screen set and the device key are both async. The strip is restored only
  // once both the installed miniapps and the Screens are known, so a saved tab is not
  // dropped merely because a surface had not been discovered yet.
  useEffect(() => {
    let cancelled = false;
    void openScreenSet(screenStorage)
      .then((set) => {
        if (cancelled) return;
        screensRef.current = set;
        setScreensVersion((value) => value + 1);
      })
      .catch((error: unknown) => {
        console.error("Suite Go: the Screen set could not be opened", error);
        setNotice("The Home Screen could not be opened. Its file was left alone.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void openDeviceKey(identityStorage)
      .then(setDeviceKey)
      .catch((error: unknown) => {
        console.error("Suite Go: the device key could not be read", error);
      });
    void openConsentRecord(shellStorage).then(setConsent);
  }, []);

  const refreshCatalogue = useCallback(async () => {
    setCatalogueLoading(true);
    try {
      const result = await catalogue.load();
      if (!result.ok) {
        setCatalogueNotice(result.message);
        return;
      }
      setCatalogueEntries(result.entries);
      setCatalogueNotice(null);
      setCatalogueLoaded(true);
    } catch (error) {
      setCatalogueNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setCatalogueLoading(false);
    }
  }, []);

  /**
   * Install one verified catalogue row and record its install-tier consent.
   *
   * The catalogue row is the review: the person has seen the publisher, version and
   * capabilities before choosing it, so this is the same verified installer the
   * library calls and no second per-app dialog. The library shows the sentence as a
   * notice; the first-run wizard carries it as the row's detail.
   */
  const pushInstallNotice = useCallback((notice: MiniappInstallNotice): void => {
    const now = Date.now();
    setInstallNotices((current) =>
      current.length > 0 && now - lastInstallAt.current < 1_500 ? [...current, notice] : [notice],
    );
    lastInstallAt.current = now;
  }, []);

  const installCatalogueMiniapp = useCallback(
    async (id: string, version: string): Promise<{ ok: boolean; message: string }> => {
      setCatalogueNotice(null);
      const report = (progress: MiniappInstallProgress): void => {
        setInstallProgress((current) => {
          if (progress.stage === "done") {
            if (!current.has(id)) return current;
            const next = new Map(current);
            next.delete(id);
            return next;
          }
          const next = new Map(current);
          next.set(id, progress);
          return next;
        });
      };
      const result = await catalogue.install(id, version, report);
      if (!result.ok) {
        setCatalogueNotice(result.message);
        return { ok: false, message: result.message };
      }
      await reloadMiniapps();
      await refreshCatalogue();
      const manifest = result.outcome.miniapp.manifest;
      const publisherId = manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID;
      await consent?.recordInstall({
        miniapp: { publisherId, miniappId: manifest.id, version: manifest.version },
        capabilities: manifest.capabilities,
      });
      setConsentVersion((value) => value + 1);
      const verb =
        result.action === "install"
          ? "installed"
          : result.action === "update"
            ? "updated"
            : "reinstalled";
      const message = `${manifest.name} ${manifest.version} ${verb}.`;
      setCatalogueNotice(null);
      pushInstallNotice({
        kind: result.action,
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        opened: false,
        kept: result.action === "reinstall",
        at: Date.now(),
      });
      return { ok: true, message };
    },
    [consent, pushInstallNotice, refreshCatalogue, reloadMiniapps],
  );

  const installFromCatalogue = useCallback(
    async (id: string, version: string) => {
      await installCatalogueMiniapp(id, version);
    },
    [installCatalogueMiniapp],
  );

  const installFromFile = useCallback(async () => {
    setNotice(null);
    try {
      const picked = await files.pickOpen([
        { name: "Suite miniapp", extensions: ["suiteminiapp", "miniapp"] },
      ]);
      if (!picked) return;
      const outcome = await miniapps.install(picked.bytes);
      if (!outcome.ok) {
        setNotice(outcome.message);
        return;
      }
      await reloadMiniapps();
      const manifest = outcome.miniapp.manifest;
      await consent?.recordInstall({
        miniapp: {
          publisherId: manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID,
          miniappId: manifest.id,
          version: manifest.version,
        },
        capabilities: manifest.capabilities,
      });
      setConsentVersion((value) => value + 1);
      const prior = installed.find((miniapp) => miniapp.manifest.id === manifest.id);
      const kind =
        prior === undefined
          ? "install"
          : prior.manifest.version === manifest.version
            ? "reinstall"
            : "update";
      pushInstallNotice({
        kind,
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        opened: false,
        kept: kind === "reinstall",
        at: Date.now(),
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }, [consent, installed, pushInstallNotice, reloadMiniapps]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // A keyless profile is either a fresh install or a phone set up before the wizard
  // existed. Documents, a chosen theme or installed apps prove the latter; the density
  // key does not, because the shell paints it on every launch. The document check is a
  // bounded row count: a store that never answers becomes a Retry, not a splash.
  useEffect(() => {
    if (firstRun !== null || !loaded) return;
    // The retry counter is the signal; the probe reads nothing from it.
    void probeAttempt;
    let cancelled = false;
    setProbeFailed(false);
    void (async () => {
      let hasDocuments = false;
      try {
        hasDocuments = await documentsPresent();
      } catch (error) {
        console.warn("Suite Go: the document store did not answer the upgrade check", error);
        if (cancelled) return;
        // The store is only one of the three upgrade signals. A chosen theme or an
        // installed miniapp still proves the profile was set up, so a blocked store
        // must not push an existing profile into setup.
        const failure = probeFailureDecision({
          hasTheme: hasStoredThemeChoice(),
          hasMiniapps: installed.length > 0,
        });
        if (failure === "chrome") {
          completeFirstRun();
          setFirstRun(false);
        } else {
          setProbeFailed(true);
        }
        return;
      }
      if (cancelled) return;
      const decision = firstRunDecision("new", {
        hasDocuments,
        hasTheme: hasStoredThemeChoice(),
        hasMiniapps: installed.length > 0,
      });
      if (decision === "chrome") {
        completeFirstRun();
        setFirstRun(false);
      } else {
        markFirstRunStarted();
        setFirstRun(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firstRun, installed, loaded, probeAttempt]);

  // The library and Settings read the verified index, so it is fetched at launch.
  useEffect(() => {
    void refreshCatalogue();
  }, [refreshCatalogue]);

  // Installed miniapps from before the consent record existed get their install-tier
  // rows written once.
  useEffect(() => {
    if (consent === null || !loaded) return;
    let changed = false;
    void (async () => {
      for (const miniapp of installed) {
        const publisherId = miniapp.manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID;
        const answers = consent.answersFor({ publisherId, miniappId: miniapp.manifest.id });
        if (answers.length > 0) continue;
        await consent.recordInstall({
          miniapp: {
            publisherId,
            miniappId: miniapp.manifest.id,
            version: miniapp.manifest.version,
          },
          capabilities: miniapp.manifest.capabilities,
          at: miniapp.installedAt > 0 ? miniapp.installedAt : Date.now(),
        });
        changed = true;
      }
      if (changed) setConsentVersion((value) => value + 1);
    })();
  }, [consent, installed, loaded]);

  // The pinned fingerprint is computed once and reused for every installed row.
  // Go verifies archives against this key, not the manifest's declared publisher
  // key, so the row must name the key that actually signed the miniapp.
  useEffect(() => {
    let cancelled = false;
    void publisherKeyFingerprint(MINIAPP_PUBLIC_KEY)
      .then((fingerprint) => {
        if (cancelled) return;
        setPinnedPublisherFingerprint(fingerprint);
        setPublisherFingerprints(installedPublisherFingerprints(installed, fingerprint));
      })
      .catch((error: unknown) => {
        console.warn("Suite Go: the pinned publisher fingerprint could not be computed", error);
      });
    return () => {
      cancelled = true;
    };
  }, [installed]);

  const modules = useMemo(() => {
    // Scratch is the reference module, not a shipping app. A release build has no
    // built-in domain; an installed miniapp is the only way in.
    const builtIn = import.meta.env.DEV ? [scratchModule] : [];
    const installedIds = new Set(installed.map((miniapp) => miniapp.manifest.id));
    return [
      ...builtIn.filter((module) => !installedIds.has(module.id)),
      ...installed.map((miniapp) =>
        miniappAsModule(
          miniapp,
          (title) => setTabs((state) => renameTab(state, miniappTabId(miniapp.manifest.id), title)),
          (capability) => askConsentRef.current(miniapp.manifest.id, capability),
        ),
      ),
    ];
  }, [installed]);

  const ordered = modules;
  const captureTargets = ordered.filter((module) => module.capabilities.includes("capture"));
  const captureTarget = captureTargets[0];
  const screens = screensRef.current;
  const home = screens === null ? null : screens.screen(screens.homeId());
  const homeId = screens?.homeId() ?? "";
  const homeName = home?.name ?? "Home";

  // Restore the strip once both the installed miniapps and the Screen set are known.
  useEffect(() => {
    if (!loaded || restored || screens === null || homeId.length === 0) return;
    let cancelled = false;
    void tabStore.read().then((saved) => {
      if (cancelled) return;
      let next = retainTabs(saved, ordered, screens.summaries());
      next = ensureScreenTab(next, { id: homeId, name: homeName }, true);
      if (next.active === null) next = { ...next, active: screenTabId(homeId) };
      setTabs(next);
      if (next.active !== null) {
        const active = next.tabs.find((tab) => tab.id === next.active);
        if (active?.kind === "miniapp") setMounted([active.miniappId]);
      }
      setRestored(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, restored, screens, homeId, homeName, ordered]);

  useEffect(() => {
    if (!restored) return;
    void tabStore.write(tabs);
  }, [tabs, restored]);

  const activateMiniapp = useCallback(
    (moduleId: string) => {
      const module = ordered.find((candidate) => candidate.id === moduleId);
      if (module === undefined) return;
      setTabs((state) => openMiniappTab(state, moduleId, module.name));
      setMounted((ids) => (ids.includes(moduleId) ? ids : [...ids, moduleId]));
      setCommandOpen(false);
    },
    [ordered],
  );

  const activateScreen = useCallback((screenId: string) => {
    const set = screensRef.current;
    const screen = set?.screen(screenId) ?? null;
    if (set === null || screen === null) {
      setNotice("That Screen is not available in this build.");
      return;
    }
    setTabs((state) => openScreenTab(state, screen.id, screen.name));
    setCommandOpen(false);
  }, []);

  const showHomeTab = useCallback(() => {
    const set = screensRef.current;
    const screen = set?.screen(set.homeId()) ?? null;
    if (set === null || screen === null) return;
    setTabs((state) => showHome(state, { id: screen.id, name: screen.name }));
    setCommandOpen(false);
    setSettingsOpen(false);
  }, []);

  /**
   * The first-run wizard's inputs, all from the superapp's own stores.
   *
   * The catalogue is the verified index, the theme is the superapp profile's choice and
   * density, and an install is the same verified catalogue path the library uses.
   * Nothing here reads a document or introduces a second installer. The review's
   * fingerprint is the key this build pins, which is what the installer checks; an
   * installed row keeps the fingerprint already computed for it.
   */
  const firstRunMiniapps = useMemo(
    () =>
      toFirstRunMiniapps(catalogueEntries).map((miniapp) => {
        const fingerprint = publisherFingerprints.get(miniapp.id) ?? pinnedPublisherFingerprint;
        return fingerprint === null ? miniapp : { ...miniapp, publisherFingerprint: fingerprint };
      }),
    [catalogueEntries, pinnedPublisherFingerprint, publisherFingerprints],
  );

  /**
   * The catalogue is only ready after a successful verified read. A failure or a read
   * still in flight keeps the wizard open: completion records a setup nobody reviewed.
   */
  const firstRunCatalogueState: FirstRunCatalogueState = catalogueLoaded
    ? "ready"
    : catalogueLoading
      ? "loading"
      : "error";

  const firstRunTheme = useMemo<FirstRunTheme>(
    () => ({ preset: themeChoice.preset, mode: themeChoice.mode, density }),
    [themeChoice, density],
  );

  const changeFirstRunTheme = useCallback(
    (next: FirstRunTheme) => {
      if (next.preset !== themeChoice.preset || next.mode !== themeChoice.mode) {
        changeTheme({ preset: next.preset, mode: next.mode });
      }
      if (next.density !== density && DENSITIES.includes(next.density as ThemeDensity)) {
        changeDensity(next.density as ThemeDensity);
      }
    },
    [changeTheme, changeDensity, density, themeChoice],
  );

  const installFromFirstRun = useCallback(
    async (id: string): Promise<FirstRunInstall> => {
      const entry = catalogueEntries.find((candidate) => candidate.id === id);
      if (entry === undefined) {
        return { id, ok: false, detail: "This app is not in the catalogue this phone verified." };
      }
      const result = await installCatalogueMiniapp(entry.id, entry.version);
      return { id, ok: result.ok, detail: result.message };
    },
    [catalogueEntries, installCatalogueMiniapp],
  );

  const finishFirstRun = useCallback(() => {
    if (!catalogueLoaded) {
      throw new Error(
        catalogueNotice ?? "The app catalogue has not loaded yet. Refresh and try again.",
      );
    }
    completeFirstRun();
    setFirstRun(false);
    // The completion paint reveals Home, not the launcher that was never shown.
    showHomeTab();
  }, [catalogueLoaded, catalogueNotice, showHomeTab]);

  const flushModule = useCallback(async (moduleId: string) => {
    try {
      await flushes.current.get(moduleId)?.();
    } catch (error) {
      console.error(`Suite Go: ${moduleId} did not flush its document`, error);
    }
  }, []);

  const releaseModule = useCallback(
    async (moduleId: string) => {
      const timer = idleTimers.current.get(moduleId);
      if (timer !== undefined) {
        clearTimeout(timer);
        idleTimers.current.delete(moduleId);
      }
      await flushModule(moduleId);
      const cleanup = cleanups.current.get(moduleId);
      cleanups.current.delete(moduleId);
      flushes.current.delete(moduleId);
      await cleanup?.();
      setMounted((ids) => ids.filter((id) => id !== moduleId));
    },
    [flushModule],
  );

  const closeTabAction = useCallback(
    async (tabId: string) => {
      const tab = tabs.tabs.find((candidate) => candidate.id === tabId);
      if (tab === undefined) return;
      const next = closeTab(tabs, tabId);
      if (tab.kind === "miniapp") await releaseModule(tab.miniappId);
      setTabs(next);
      if (next.active !== null) {
        const active = next.tabs.find((candidate) => candidate.id === next.active);
        if (active?.kind === "miniapp") {
          setMounted((ids) => (ids.includes(active.miniappId) ? ids : [...ids, active.miniappId]));
        }
      }
    },
    [tabs, releaseModule],
  );

  const removeMiniapp = useCallback(
    async (moduleId: string) => {
      await releaseModule(moduleId);
      const next = removeMiniappTabs(tabs, moduleId);
      setTabs(next);
      await miniapps.uninstall(moduleId);
      await consent?.clearForMiniapp(moduleId);
      setConsentVersion((value) => value + 1);
      await reloadMiniapps();
      if (next.active !== null) {
        const active = next.tabs.find((candidate) => candidate.id === next.active);
        if (active?.kind === "miniapp") {
          setMounted((ids) => (ids.includes(active.miniappId) ? ids : [...ids, active.miniappId]));
        }
      }
      setNotice("Removed. Its documents stay on this device.");
    },
    [consent, reloadMiniapps, releaseModule, tabs],
  );

  // Inactive miniapps flush and unmount after a grace period; the tab remains and
  // remounts on switch. Returning before the timer clears it.
  useEffect(() => {
    for (const id of mounted) {
      if (id === tabs.active) {
        const timer = idleTimers.current.get(id);
        if (timer !== undefined) {
          clearTimeout(timer);
          idleTimers.current.delete(id);
        }
        continue;
      }
      if (idleTimers.current.has(id)) continue;
      idleTimers.current.set(
        id,
        setTimeout(() => {
          idleTimers.current.delete(id);
          void releaseModule(id);
        }, IDLE_RELEASE_MS),
      );
    }
  }, [mounted, tabs.active, releaseModule]);

  useEffect(() => {
    const subscription = NativeApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) return;
      for (const id of mounted) void flushModule(id);
    });
    return () => {
      void subscription.then((handle) => handle.remove());
    };
  }, [mounted, flushModule]);

  // Escape closes Settings on a keyboard superapp; the Android back button does the same.
  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      handleSettingsEscape(event, () => setSettingsOpen(false));
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen]);

  // Android's back button belongs to the container: settings, then the command
  // surface, then from a tab to Home, then out of the app.
  useEffect(() => {
    const subscription = NativeApp.addListener("backButton", () => {
      if (settingsOpen) setSettingsOpen(false);
      else if (commandOpen) setCommandOpen(false);
      else if (tabs.active !== null && tabs.active !== screenTabId(homeId)) showHomeTab();
      else void NativeApp.exitApp();
    });
    return () => {
      void subscription.then((handle) => handle.remove());
    };
  }, [settingsOpen, commandOpen, tabs.active, homeId, showHomeTab]);

  const consentIdentity = useCallback(
    (moduleId: string): MiniappConsentIdentity => {
      const miniapp = installed.find((candidate) => candidate.manifest.id === moduleId);
      const module = ordered.find((candidate) => candidate.id === moduleId);
      return {
        publisherId: miniapp?.manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID,
        miniappId: moduleId,
        version: miniapp?.manifest.version ?? "0.0.0",
        name: miniapp?.manifest.name ?? module?.name ?? moduleId,
      };
    },
    [installed, ordered],
  );

  const askConsent = useCallback(
    async (moduleId: string, capability: MiniappCapability): Promise<boolean> => {
      if (consent === null) return false;
      const identity = consentIdentity(moduleId);
      const reason = CAPABILITY_REASONS[capability] ?? capability;
      return consent.ensure(
        {
          publisherId: identity.publisherId,
          miniappId: identity.miniappId,
          version: identity.version,
          capability,
          reason,
        },
        () =>
          new Promise<boolean>((resolve) => {
            setPendingConsent({
              miniappName: identity.name,
              capability,
              reason,
              resolve,
            });
          }),
      );
    },
    [consent, consentIdentity],
  );

  useEffect(() => {
    askConsentRef.current = askConsent;
  }, [askConsent]);

  const reaskConsent = useCallback(
    async (miniappId: string, capability: string) => {
      if (consent === null || !isMiniappCapability(capability)) return;
      const identity = consentIdentity(miniappId);
      const reason = CAPABILITY_REASONS[capability] ?? capability;
      await consent.forget({
        publisherId: identity.publisherId,
        miniappId: identity.miniappId,
        version: identity.version,
        capability,
        reason,
      });
      setConsentVersion((value) => value + 1);
      const granted = await consent.ensure(
        {
          publisherId: identity.publisherId,
          miniappId: identity.miniappId,
          version: identity.version,
          capability,
          reason,
        },
        () =>
          new Promise<boolean>((resolve) => {
            setPendingConsent({ miniappName: identity.name, capability, reason, resolve });
          }),
      );
      setConsentVersion((value) => value + 1);
      if (!granted) setNotice(`${capability} stays off for ${identity.name}.`);
    },
    [consent, consentIdentity],
  );

  const superapps = useMemo(() => {
    const map = new Map<string, ModuleSuperapp>();
    const superapp = (moduleId: string): ModuleSuperapp => {
      const existing = map.get(moduleId);
      if (existing !== undefined) return existing;
      const miniapp = installed.find((candidate) => candidate.manifest.id === moduleId);
      const manifest = miniapp?.manifest;
      const identityInfo = {
        publisherId: manifest?.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID,
        miniappId: moduleId,
      };
      const declaredIdentity = manifest?.capabilities.includes("identity.miniapp") === true;
      const identity =
        declaredIdentity && deviceKey !== null
          ? createMiniappIdentity(deviceKey, identityInfo.publisherId, identityInfo.miniappId)
          : refusedMiniappIdentity(
              declaredIdentity
                ? `${manifest?.name ?? moduleId} declared "identity.miniapp", but this superapp has no usable device key.`
                : `${manifest?.name ?? moduleId} did not declare "identity.miniapp"; this superapp has no key for it.`,
            );
      const moduleFiles = createMiniappFiles(
        manifest === undefined ? { miniappId: moduleId } : miniappFilesScopeOf(manifest),
      );
      const next: ModuleSuperapp = {
        moduleId,
        documents,
        storage: createKeyValueStore(moduleId),
        navigation: {
          setTitle: () => {
            // The tab carries the declared name; a miniapp's own title is drawn in its frame.
          },
          close: showHomeTab,
        },
        files: moduleFiles,
        notifications,
        identity,
        recents: {
          remember: (documentId, title) => {
            void recents.remember({ documentId, moduleId, title }).then(refreshRecents);
          },
          forget: (documentId) => {
            void recents.forget(documentId);
          },
        },
        theme,
      };
      map.set(moduleId, next);
      return next;
    };
    for (const module of ordered) superapp(module.id);
    return map;
  }, [ordered, installed, theme, deviceKey, refreshRecents, showHomeTab]);

  const exportActiveDocument = useCallback(async (moduleId: string) => {
    try {
      const docs = await documents.list(moduleId);
      const firstDoc = docs[0];
      if (!firstDoc) {
        setNotice("No saved document found to export.");
        return;
      }
      const record = await documents.open(firstDoc.id);
      if (!record) {
        setNotice("Document could not be opened.");
        return;
      }
      const fileName = record.name.includes(".") ? record.name : `${record.name}.json`;
      const outcome = await files.share({
        name: fileName,
        mimeType: mimeFor(fileName),
        bytes: record.bytes,
      });
      if (!outcome.ok && outcome.reason !== "cancelled") {
        setNotice(`Export failed: ${outcome.message ?? "unknown error"}`);
      }
    } catch (error) {
      setNotice(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, []);

  // The intent is handed to the mounted module once. A tab already open keeps
  // its instance, so the intent is stored beside the tab rather than remounting.
  const [captureDelivery, setCaptureDelivery] = useState<{
    readonly moduleId: string;
    readonly intent: CaptureIntent;
    readonly nonce: number;
  } | null>(null);
  const captureNonce = useRef(0);
  const setCaptureIntent = useCallback((intent: CaptureIntent, moduleId: string) => {
    captureNonce.current += 1;
    setCaptureDelivery({ moduleId, intent, nonce: captureNonce.current });
  }, []);

  useEffect(() => {
    if (captureDelivery === null) return;
    const timer = setTimeout(() => setCaptureDelivery(null), 0);
    return () => clearTimeout(timer);
  }, [captureDelivery]);

  const handleCapture = useCallback(
    (body: string, targetModuleId?: string) => {
      const targetId = targetModuleId || captureTarget?.id;
      if (!targetId) return;
      const intent: CaptureIntent = { kind: "text", body, source: "shell.capture" };
      activateMiniapp(targetId);
      setCaptureIntent(intent, targetId);
    },
    [activateMiniapp, captureTarget, setCaptureIntent],
  );

  const publisherViews = useMemo<PublisherViews>(
    () => ({
      of: (id: string) => {
        const fingerprint = publisherFingerprints.get(id);
        const miniapp = installed.find((candidate) => candidate.manifest.id === id);
        if (fingerprint === undefined || miniapp === undefined) return null;
        return {
          id: miniapp.manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID,
          fingerprint,
        };
      },
    }),
    [installed, publisherFingerprints],
  );

  const denialsFor = useCallback(
    (publisherId: string, miniappId: string, version: string) => {
      // The record mutates in place after an answer; the counter is the re-render signal.
      void consentVersion;
      if (consent === null) return [];
      return consent
        .answersFor({ publisherId, miniappId })
        .filter((entry) => entry.version === version && entry.answer === "denied")
        .map((entry) => ({ capability: entry.capability, label: consentLabel(entry.capability) }));
    },
    [consent, consentVersion],
  );

  const installProgressFor = useCallback(
    (miniappId: string): MiniappInstallProgress | null => installProgress.get(miniappId) ?? null,
    [installProgress],
  );

  const library = useMemo<MiniappLibraryProps>(
    () => ({
      miniapps: toMiniappRows(installed, catalogueEntries, publisherViews, denialsFor),
      catalogue: toCatalogueRows(catalogueEntries, installed),
      cataloguePresent: catalogueEntries.length > 0,
      catalogueSource: "The signed catalogue at flatpak.suite.run.",
      refusalLabel: refusalActionLabel,
      query: libraryQuery,
      onQuery: setLibraryQuery,
      openMiniappIds: tabs.tabs.filter((tab) => tab.kind === "miniapp").map((tab) => tab.miniappId),
      onOpenMiniapp: (id) => activateMiniapp(id),
      onInstallMiniapp: (id, version) => installFromCatalogue(id, version),
      onReaskConsent: (miniappId, capability) => void reaskConsent(miniappId, capability),
      onUninstallMiniapp: (id) => void removeMiniapp(id),
      onAddMiniapp: () => installFromFile(),
      onRotateKey: async () => {
        throw new Error(
          "Suite Go trusts the build's pinned miniapp key; rotating a publisher key is a desk action.",
        );
      },
      onAddRevocation: async () => {
        throw new Error("Suite Go has no revocation list; a refused miniapp is removed from here.");
      },
      onError: (error) => setNotice(error instanceof Error ? error.message : String(error)),
      installProgress: installProgressFor,
    }),
    [
      activateMiniapp,
      tabs.tabs,
      catalogueEntries,
      denialsFor,
      installFromCatalogue,
      installFromFile,
      installProgressFor,
      installed,
      libraryQuery,
      publisherViews,
      reaskConsent,
      removeMiniapp,
    ],
  );

  /**
   * Home's launcher body: installed apps as marks, plus the catalogue path.
   *
   * Settings keeps the library; Home is a shelf, not a second library. The superapp
   * still owns every launch and the catalogue hand-off.
   */
  const homeGrid = useMemo<AppShelfProps>(
    () => ({
      miniapps: library.miniapps,
      onOpen: library.onOpenMiniapp,
      onAddApps: () => {
        setSettingsSection("miniapps");
        setSettingsOpen(true);
      },
      ...(library.onAddMiniapp === undefined ? {} : { onAddMiniapp: library.onAddMiniapp }),
      ...(library.onError === undefined ? {} : { onError: library.onError }),
    }),
    [library],
  );

  const screenActions = useMemo<ScreensActions>(() => {
    const run = (action: () => Promise<unknown>, failure?: string) => {
      void action()
        .then(() => setScreensVersion((value) => value + 1))
        .catch((error: unknown) => {
          setNotice(error instanceof Error ? error.message : (failure ?? "That action failed."));
        });
    };
    const runScreen = async (action: () => Promise<boolean>, failure: string): Promise<boolean> => {
      try {
        const changed = await action();
        if (changed) setScreensVersion((value) => value + 1);
        else setNotice(failure);
        return changed;
      } catch (error: unknown) {
        setNotice(error instanceof Error ? error.message : failure);
        return false;
      }
    };
    const set = () => screensRef.current;

    return {
      openScreen: (id) => activateScreen(id),
      setHomeScreen: (id) => run(async () => set()?.setHome(id) ?? false),
      duplicateScreen: (id) =>
        run(async () => {
          const copy = await set()?.duplicate(id);
          if (copy) activateScreen(copy);
        }),
      deleteScreen: (id, replacementId) =>
        run(async () => {
          const result = await set()?.remove(id, replacementId);
          if (result !== undefined && !result.ok) {
            setNotice(result.message);
            return;
          }
          const wasActive = tabs.active === screenTabId(id);
          setTabs((state) => removeScreenTabs(state, id));
          if (wasActive) {
            const nextHome = set()?.homeId() ?? "";
            if (nextHome.length > 0) activateScreen(nextHome);
          }
        }),
      exportScreen: (id) => {
        void (async () => {
          const current = set();
          const bytes = current?.exportScreen(id) ?? null;
          if (bytes === null) {
            setNotice("That Screen cannot be exported right now.");
            return;
          }
          const outcome = await files.share({
            name: `${id}.screen`,
            mimeType: SCREEN_FILE_MEDIA_TYPE,
            bytes,
          });
          if (!outcome.ok && outcome.reason !== "cancelled") {
            setNotice(`Export failed: ${outcome.message ?? "unknown error"}`);
          }
        })();
      },
      importScreen: () => {
        void (async () => {
          try {
            const picked = await files.pickOpen([{ name: "Suite Screen", extensions: ["screen"] }]);
            if (!picked) return;
            const result = await set()?.importScreen(picked.bytes);
            if (result === undefined) return;
            if (!result.ok) {
              setNotice(result.message);
              return;
            }
            activateScreen(result.id);
            setScreensVersion((value) => value + 1);
            setNotice(`${result.name} imported.`);
          } catch (error) {
            setNotice(error instanceof Error ? error.message : String(error));
          }
        })();
      },
      renameScreen: (id, name) => {
        void (async () => {
          const renamed = (await set()?.rename(id, name)) ?? false;
          if (!renamed) return;
          setTabs((state) => renameTab(state, screenTabId(id), name));
          setScreensVersion((value) => value + 1);
        })();
      },
      createScreen: (name) => {
        void (async () => {
          const id = await set()?.create(name);
          if (id === undefined) return;
          setScreensVersion((value) => value + 1);
          activateScreen(id);
        })();
      },
      addWidget: (registryId) => {
        const id = set()?.homeId() ?? homeId;
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : id;
        const current = set()?.screen(target);
        if (current !== null && current !== undefined) {
          if (screenPlacementCount(current.widgets) >= MAX_SCREEN_PLACEMENTS) {
            setNotice(
              `Home has ${MAX_SCREEN_PLACEMENTS} widgets, the most a Screen holds. Remove one to add another.`,
            );
            return Promise.resolve(false);
          }
        }
        const size = preferredWidgetSize(registryId, shellWidgetRegistry(installed));
        return runScreen(
          async () => set()?.add(target, registryId, size) ?? false,
          "That widget could not be added.",
        );
      },
      removeWidget: (registryId) => {
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : homeId;
        return runScreen(
          async () => set()?.removeWidget(target, registryId) ?? false,
          "That tile could not be removed.",
        );
      },
      moveWidget: (registryId, direction) => {
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : homeId;
        return runScreen(
          async () => set()?.moveWidget(target, registryId, direction) ?? false,
          "That tile cannot move there.",
        );
      },
      resizeWidget: (registryId, size) => {
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : homeId;
        return runScreen(
          async () => set()?.resizeWidget(target, registryId, size) ?? false,
          "That tile cannot be resized there.",
        );
      },
      placeWidget: (registryId, x, y) => {
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : homeId;
        return runScreen(
          async () => set()?.placeWidget(target, registryId, x, y) ?? false,
          "That tile cannot move there.",
        );
      },
      reorderWidget: (registryId, beforeRegistryId) => {
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : homeId;
        return runScreen(
          async () => set()?.reorder(target, registryId, beforeRegistryId) ?? false,
          "That tile cannot move there.",
        );
      },
      undoScreen: () => {
        const active = tabs.tabs.find((tab) => tab.id === tabs.active);
        const target = active?.kind === "screen" ? active.screenId : homeId;
        return runScreen(async () => set()?.undo(target) ?? false, "There is nothing to undo.");
      },
      openCatalogue: () => {
        setSettingsSection("miniapps");
        setSettingsOpen(true);
      },
      newTab: () => setOpenPicker((value) => value + 1),
      installMiniapp: () => void installFromFile(),
      openMiniapp: (id) => activateMiniapp(id),
      newDocument: (id) => activateMiniapp(id),
    };
  }, [activateMiniapp, activateScreen, homeId, installed, installFromFile, tabs]);

  const activeTab = tabs.tabs.find((tab) => tab.id === tabs.active) ?? null;
  const activeMiniappId = activeTab?.kind === "miniapp" ? activeTab.miniappId : null;

  const commandSource = useMemo<CommandSurfaceSource>(
    () => ({
      async list(query, mode) {
        const commands: CommandRow[] = [];
        if (mode === "command") {
          commands.push({
            id: "go.home",
            title: "Open Home",
            subtitle: "The Home Screen",
            scope: "global",
            source: "superapp",
            miniappId: null,
            miniappName: "Suite Go",
          });
          commands.push({
            id: "go.settings",
            title: "Open Settings",
            subtitle: "Appearance, Home and apps",
            scope: "global",
            source: "superapp",
            miniappId: null,
            miniappName: "Suite Go",
          });
          commands.push({
            id: "go.install",
            title: "Install an app from a file",
            subtitle: null,
            scope: "global",
            source: "superapp",
            miniappId: null,
            miniappName: "Suite Go",
          });
          for (const module of ordered) {
            commands.push({
              id: `go.open.${module.id}`,
              title: `Open ${module.name}`,
              subtitle: null,
              scope: "global",
              source: "superapp",
              miniappId: null,
              miniappName: "Suite Go",
            });
          }
          if (activeMiniappId !== null) {
            commands.push({
              id: "go.export",
              title: "Share the open document",
              subtitle: null,
              scope: "global",
              source: "superapp",
              miniappId: null,
              miniappName: "Suite Go",
            });
          }
        }
        const needle = query.trim().toLowerCase();
        const visible =
          needle.length === 0
            ? commands
            : commands.filter((command) =>
                `${command.title} ${command.subtitle ?? ""}`.toLowerCase().includes(needle),
              );
        return {
          commands: visible,
          apps: captureTargets.map((module) => ({
            id: module.id,
            name: module.name,
            scopes: ["global"],
          })),
          recent: recent.map((entry) => entry.documentId),
          notice: null,
        };
      },

      async search() {
        return {
          ok: true,
          hits: [],
          message: "Suite Go has no search provider; open an app to search it there.",
        };
      },

      async items(miniappId) {
        const rows = recent
          .filter((entry) => entry.moduleId === miniappId)
          .map((entry) => ({ id: entry.documentId, title: entry.title }));
        return {
          ok: true,
          items: rows,
          ageMs: null,
          stale: false,
          placeholder: false,
          message:
            rows.length === 0
              ? "Capture here sends the text to the app; use the app to open its documents."
              : null,
        };
      },

      async invoke(command) {
        const moduleId = command.id.startsWith("go.open.")
          ? command.id.slice("go.open.".length)
          : null;
        if (moduleId !== null) {
          activateMiniapp(moduleId);
          return { outcome: { ok: true, message: "Opened." }, clearQuery: true };
        }
        if (command.id === "go.home") {
          showHomeTab();
          return { outcome: { ok: true, message: "Opened Home." }, clearQuery: true };
        }
        if (command.id === "go.settings") {
          settingsTrigger.current = null;
          setSettingsOpen(true);
          return { outcome: { ok: true, message: "Opened Settings." }, clearQuery: true };
        }
        if (command.id === "go.install") {
          void installFromFile();
          return {
            outcome: { ok: true, message: "Choose a signed miniapp file." },
            clearQuery: true,
          };
        }
        if (command.id === "go.export" && activeMiniappId !== null) {
          await exportActiveDocument(activeMiniappId);
          return { outcome: { ok: true, message: "Shared." }, clearQuery: true };
        }
        return {
          outcome: { ok: false, message: "That command is not available here." },
          clearQuery: false,
        };
      },

      async capture(miniappId, _scopeId, text) {
        const target = ordered.find((module) => module.id === miniappId);
        if (target === undefined) {
          return { ok: false, message: "That app is not installed on this phone." };
        }
        handleCapture(text, miniappId);
        return { ok: true, message: `Captured to ${target.name}.` };
      },

      async openItem() {
        return {
          ok: false,
          message: "Opening a row inside an app is not available on this phone.",
        };
      },

      async openHit() {
        return { ok: false, message: "Suite Go has no search provider." };
      },

      async clearRecents() {
        for (const entry of recent) await recents.forget(entry.documentId);
        await refreshRecents();
        return { commands: [], apps: [], recent: [], notice: "Recents cleared." };
      },
    }),
    [
      activeMiniappId,
      activateMiniapp,
      captureTargets,
      exportActiveDocument,
      handleCapture,
      installFromFile,
      ordered,
      recent,
      refreshRecents,
      showHomeTab,
    ],
  );

  const superappBarActions = useMemo<SuperappMenuBarActions>(
    () => ({
      activate: (id) => {
        const tab = tabs.tabs.find((candidate) => candidate.id === id);
        if (tab === undefined) return;
        setTabs(focusTab(tabs, id));
        if (tab.kind === "miniapp") {
          setMounted((ids) => (ids.includes(tab.miniappId) ? ids : [...ids, tab.miniappId]));
        }
      },
      close: (id) => void closeTabAction(id),
      tabMenu: () => setNotice("A tab menu is not available on this phone."),
      newTab: () => setOpenPicker((value) => value + 1),
      home: showHomeTab,
      settings: (section) => {
        // The picker and menus own their own focus return; only the bar's gear is a target.
        settingsTrigger.current = null;
        setSettingsOpen(true);
        if (
          section !== undefined &&
          miniappSettingsSections.includes(section as MiniappSettingsSection)
        ) {
          setSettingsSection(section as MiniappSettingsSection);
        }
      },
      openCommands: () => setCommandOpen((open) => !open),
      toggleSync: () =>
        setNotice("Sync is not available on this phone. Everything stays on this device."),
      // The bar's own control keeps the section the person last opened; Appearance is the
      // initial one, so a first press lands there. The element comes back on close.
      openSettings: (trigger) => {
        settingsTrigger.current = trigger;
        setSettingsOpen(true);
      },
      miniappMenuAction: () => undefined,
      picker: {
        load: async (): Promise<SuperappMenuBarPickerData> => ({
          miniapps: ordered.map((module) => {
            const miniapp = installed.find((candidate) => candidate.manifest.id === module.id);
            const entry = catalogueEntries.find((candidate) => candidate.id === module.id);
            return {
              id: module.id,
              name: module.name,
              description: entry?.description ?? null,
              noun: null,
              documents: null,
              unavailable: miniapp === undefined && module.id !== scratchModule.id,
            };
          }),
          screens: (screens?.summaries() ?? []).map((summary) => ({
            id: summary.id,
            name: summary.name,
          })),
          openDocuments: [],
        }),
        openMiniapp: (id) => activateMiniapp(id),
        openDocument: (miniappId) => activateMiniapp(miniappId),
        newDocument: (miniappId) => activateMiniapp(miniappId),
        openScreen: (id) => activateScreen(id),
        newScreen: () => {
          showHomeTab();
          setCompose((value) => value + 1);
        },
      },
    }),
    [
      activateMiniapp,
      activateScreen,
      catalogueEntries,
      closeTabAction,
      installed,
      ordered,
      screens,
      showHomeTab,
      tabs,
    ],
  );

  const details = useMemo(() => {
    // The Screen set mutates in place; this counter is what asks for a fresh read.
    void screensVersion;
    if (screens === null) return [];
    const registry = shellWidgetRegistry(installed);
    return screens.summaries().flatMap((summary) => {
      const screen = screens.screen(summary.id);
      return screen === null
        ? []
        : [screenDetail(screen, installed, registry, viewportWidth, screens.keys(summary.id))];
    });
  }, [screens, screensVersion, installed, viewportWidth]);

  const screenList: readonly ScreenSummary[] = useMemo(() => {
    void screensVersion;
    if (screens === null) return [];
    return screens.summaries().map((summary: GoScreenSummary) => ({
      id: summary.id,
      name: summary.name,
      home: summary.id === homeId,
      open: tabs.tabs.some((tab) => tab.kind === "screen" && tab.screenId === summary.id),
      readable: summary.readable,
    }));
  }, [screens, screensVersion, homeId, tabs]);

  const chromeTheme = useMemo(
    () => ({
      preset: themeChoice.preset,
      mode: theme.scheme === "dark" ? ("dark" as const) : ("light" as const),
      source: themeChoice.mode,
      density,
    }),
    [themeChoice, theme, density],
  );

  const themeChoices = useMemo(
    () => themeOptions().map((preset) => ({ id: preset.id, name: preset.name })),
    [],
  );

  const backupData = useMemo<MiniappSettingsDataProps>(() => {
    const failure = (error: unknown, fallback: string): string =>
      error instanceof Error ? error.message : fallback;
    const installedMiniapps = installed.map((miniapp) => ({
      id: miniapp.manifest.id,
      publisher: miniapp.manifest.publisher?.id ?? FIRST_PARTY_PUBLISHER_ID,
      version: miniapp.manifest.version,
      capabilities: miniapp.manifest.capabilities,
    }));
    return {
      busy: backupBusy,
      notice: backupNotice,
      selected: backupSelection,
      onExport: (passphrase) => {
        setBackupBusy(true);
        setBackupNotice(null);
        void exportGoBackup({ store: backupStore, passphrase, installedMiniapps })
          .then(async (bytes) => {
            const outcome = await files.share({
              name: backupFileName(),
              mimeType: "application/octet-stream",
              bytes,
            });
            setBackupBusy(false);
            if (outcome.ok) {
              setBackupNotice("Backup ready to save from the share sheet.");
              setNotice("Backup ready to save from the share sheet.");
            } else if (outcome.reason === "cancelled") setBackupNotice(null);
            else {
              const sentence = outcome.message ?? "The backup could not be shared.";
              setBackupNotice(sentence);
              setNotice(sentence);
            }
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            const sentence = failure(error, "The backup could not be written.");
            setBackupNotice(sentence);
            setNotice(sentence);
          });
      },
      onChooseRestore: () => {
        setBackupNotice(null);
        setBackupBusy(true);
        void files
          .pickOpen(
            [{ name: "Suite backup", extensions: ["suitebackup"] }],
            GO_BACKUP_LIMITS.maxContainerBytes,
          )
          .then((picked) => {
            setBackupBusy(false);
            if (picked === null) return;
            backupBytes.current = picked.bytes;
            setBackupSelection({ name: picked.name, summary: null });
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            setBackupNotice(failure(error, "The backup file could not be opened."));
          });
      },
      onInspect: (passphrase) => {
        const bytes = backupBytes.current;
        if (bytes === null) return;
        setBackupBusy(true);
        setBackupNotice(null);
        void inspectGoBackup(bytes, passphrase)
          .then((summary) => {
            setBackupBusy(false);
            setBackupSelection((current) => (current === null ? null : { ...current, summary }));
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            setBackupNotice(failure(error, "The backup could not be opened."));
          });
      },
      onRestore: ({ passphrase, includeIdentity, confirmReplace }) => {
        const bytes = backupBytes.current;
        if (bytes === null) return;
        setBackupBusy(true);
        setBackupNotice(null);
        void restoreGoBackup({
          store: backupStore,
          bytes,
          passphrase,
          includeIdentity,
          confirmReplace,
        })
          .then((result) => {
            setBackupBusy(false);
            const sentence =
              result.preRestoreBackup === null
                ? "Backup restored. Suite Go will reload."
                : `Backup restored. The previous data was saved as ${result.preRestoreBackup} with its key beside it as ${result.preRestoreKey ?? `${result.preRestoreBackup}.key`}. Suite Go will reload.`;
            setBackupNotice(sentence);
            setNotice(sentence);
            setTimeout(() => window.location.reload(), 1200);
          })
          .catch((error: unknown) => {
            setBackupBusy(false);
            const sentence = failure(error, "The backup could not be restored.");
            setBackupNotice(sentence);
            setNotice(sentence);
          });
      },
      onCancelRestore: () => {
        backupBytes.current = null;
        setBackupSelection(null);
        setBackupNotice(null);
      },
      resetBusy,
      resetNotice,
      onReset: () => {
        setResetBusy(true);
        setResetNotice(null);
        void (async () => {
          // Release every mounted miniapp first: its cleanup flushes the document and
          // removes the frame, so no live writer recreates what the wipe clears.
          for (const moduleId of [...cleanups.current.keys()]) {
            await releaseModule(moduleId);
          }
          await resetAdapter.run();
          // Stay busy until the reload: a theme or tab write in this window would
          // put state back into the stores the reset just cleared.
          window.setTimeout(() => window.location.reload(), 900);
        })().catch((error: unknown) => {
          setResetBusy(false);
          const sentence = failure(error, "The Suite data could not be cleared.");
          setResetNotice(sentence);
          setNotice(sentence);
        });
      },
    };
  }, [backupBusy, backupNotice, backupSelection, installed, releaseModule, resetBusy, resetNotice]);

  const onSetTheme = useCallback(
    (choice: ThemeChoice) => {
      changeTheme({ preset: choice.preset, mode: choice.mode });
      if (choice.density !== density && DENSITIES.includes(choice.density as ThemeDensity)) {
        changeDensity(choice.density as ThemeDensity);
      }
    },
    [changeTheme, changeDensity, density],
  );

  const renderSuperappWidget = useCallback(
    (widget: ScreenWidget) =>
      widget.source === "superapp" && widget.registryId === GO_APPS_WIDGET ? (
        <AppShelf {...homeGrid} />
      ) : null,
    [homeGrid],
  );

  const surface = surfaceOf(tabs);
  const shownNotices: string | null = notice ?? catalogueNotice;

  // The wizard covers the whole shell, the way Desk hides its chrome for it. The
  // miniapps are already discovered behind it, so Home is ready when `onComplete` runs.
  if (firstRun === null) {
    if (probeFailed) {
      return (
        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="text-[length:var(--text-title,15px)] font-semibold text-[var(--ink)]">
            Suite couldn’t check its files.
          </h1>
          <p className="max-w-[46ch] text-[length:var(--text-body,13px)] leading-relaxed text-[var(--ink-muted)]">
            The document store didn’t answer. Your documents and apps are untouched. Retry, or open
            Suite anyway and add apps from Home.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className="min-h-[var(--control-height)] rounded-md bg-[var(--accent)] px-[var(--control-padding-x)] text-[length:var(--text-label,12px)] text-[var(--on-accent)]"
              onClick={() => setProbeAttempt((value) => value + 1)}
            >
              Retry
            </button>
            <button
              type="button"
              className="min-h-[var(--control-height)] rounded-md border border-[var(--hairline)] bg-[var(--surface)] px-[var(--control-padding-x)] text-[length:var(--text-label,12px)] text-[var(--ink)]"
              onClick={() => {
                // Opening the chrome does not record completion or start setup: the
                // keyless profile is probed again on the next launch.
                setNotice(
                  "Suite couldn’t check for existing documents. Your apps and files are still on this device.",
                );
                setFirstRun(false);
              }}
            >
              Open Suite anyway
            </button>
          </div>
        </main>
      );
    }
    return (
      <div
        role="status"
        className="flex flex-1 items-center justify-center p-8 text-[length:var(--text-body,13px)] text-[var(--ink-muted)]"
      >
        Opening Suite…
      </div>
    );
  }

  if (firstRun) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3 sm:p-4">
        <FirstRun
          miniapps={firstRunMiniapps}
          theme={firstRunTheme}
          onThemeChange={changeFirstRunTheme}
          onInstall={installFromFirstRun}
          installProgress={installProgressFor}
          onComplete={finishFirstRun}
          catalogueState={firstRunCatalogueState}
          catalogueError={catalogueNotice}
          onRefreshCatalogue={() => void refreshCatalogue()}
        />
      </div>
    );
  }

  return (
    <>
      <div className="superapp-bar">
        <SuperappMenuBar
          tabs={toSuperappTabs(tabs.tabs)}
          activeTabId={tabs.active}
          sync={{
            situation: "local",
            label: "Local only",
            tooltip: "This phone keeps everything on this device.",
            open: false,
          }}
          commandOpen={commandOpen}
          miniappKey={tabs.active ?? "none"}
          openPicker={openPicker}
          homeLabel="Suite Home"
          actions={superappBarActions}
        />
      </div>

      <NoticeBar id="superapp-notice" message={shownNotices} />

      <main className="content">
        <ScreensSurface
          superappLabel={GO_SUPERAPP_APP_NAME}
          view={{
            tabs: tabs.tabs,
            activeTabId: tabs.active,
            surface,
            firstRun: false,
            screens: details,
            screenList,
            homeScreenId: homeId,
            screenManagerNote: null,
            // The shell draws the one notice above every surface, so the Screen
            // does not add a second live region with the same sentence.
            notice: null,
            reminderStatus: null,
            miniapps: toScreenMiniapps(installed),
            compose,
          }}
          actions={screenActions}
          renderSuperappWidget={renderSuperappWidget}
        />

        {mounted.map((moduleId) => {
          const module = ordered.find((candidate) => candidate.id === moduleId);
          const superapp = superapps.get(moduleId);
          if (module === undefined || superapp === undefined) return null;
          const delivery =
            captureDelivery?.moduleId === moduleId ? captureDelivery.intent : undefined;
          const hidden = tabs.active !== miniappTabId(moduleId);
          return (
            <div key={moduleId} className="module-superapp" hidden={hidden}>
              <MountedModule
                module={module}
                superapp={superapp}
                {...(delivery ? { intent: delivery } : {})}
                onCleanupReady={(cleanup) => {
                  cleanups.current.set(moduleId, cleanup);
                }}
                onFlushReady={(flush) => {
                  flushes.current.set(moduleId, flush);
                }}
              />
            </div>
          );
        })}
      </main>

      <CommandSurface
        open={commandOpen}
        activeMiniappId={null}
        source={commandSource}
        onClose={() => setCommandOpen(false)}
      />

      <MiniappSettings
        open={settingsOpen}
        section={settingsSection}
        theme={chromeTheme}
        themeChoices={themeChoices}
        screens={screenList}
        library={library}
        focusMiniappId={focusMiniappId}
        toast={
          settingsOpen ? (
            <MiniappToast
              notices={installNotices}
              placement="dialog"
              onDetails={(notice) => {
                setSettingsSection("miniapps");
                setFocusMiniappId(notice.id);
                setInstallNotices([]);
              }}
              onDismiss={() => setInstallNotices([])}
            />
          ) : undefined
        }
        data={backupData}
        onSection={setSettingsSection}
        onClose={() => {
          setSettingsOpen(false);
          setFocusMiniappId(null);
        }}
        returnFocusTo={settingsTrigger.current}
        onSetTheme={onSetTheme}
        onOpenScreen={(id) => {
          activateScreen(id);
          setSettingsOpen(false);
        }}
        onSetHomeScreen={(id) => {
          void screens?.setHome(id).then((changed) => {
            if (changed) setScreensVersion((value) => value + 1);
          });
        }}
      />

      {settingsOpen ? null : (
        <MiniappToast
          notices={installNotices}
          placement="superapp"
          onDetails={(notice) => {
            setSettingsOpen(true);
            setSettingsSection("miniapps");
            setFocusMiniappId(notice.id);
            setInstallNotices([]);
          }}
          onDismiss={() => setInstallNotices([])}
        />
      )}

      <ConsentSheet
        open={pendingConsent !== null}
        miniappName={pendingConsent?.miniappName ?? ""}
        capability={pendingConsent?.capability ?? null}
        reason={pendingConsent?.reason ?? ""}
        onAnswer={(granted) => {
          const pending = pendingConsent;
          setPendingConsent(null);
          pending?.resolve(granted);
          setConsentVersion((value) => value + 1);
        }}
      />
    </>
  );
}
