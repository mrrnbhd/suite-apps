import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isPublisherKeyTrusted, type MiniappDocument, SUITE_PUBLISHER_ID } from "@suite/miniapp";
import { isMiniappCapability, type MiniappCapability } from "@suite/miniapp/capabilities";
import {
  type CommandOutcome,
  isMenuSlotAction,
  type MiniappInstallProgress,
  type MiniappInstallProgressUpdate,
  parseMenuSlots,
} from "@suite/miniapp/contracts";
import {
  SCREEN_FILE_EXTENSION,
  SCREEN_FILE_MAX_BYTES,
  SUITE_SCREEN_VERSION,
} from "@suite/miniapp/screens";
import {
  desktopCsp,
  isTrustedSender,
  resolveProtocolAsset,
} from "@suite/superapp-runtime/electron";
import { DEFAULT_BACKUP_LIMITS } from "@suite/superapp-runtime/policy/backup";
import { DENSITIES, DENSITY_LABELS } from "@suite/theme";
import type { MiniappInstallNotice } from "@suite/ui/chrome";
import {
  app,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  Notification,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  Tray,
  type WebContents,
  webContents,
} from "electron";
import {
  checkForSlopUpdate,
  loadUpdatePreferences,
  prepareSlopUpdate,
  saveUpdatePreferences,
  silentInstallerArgs,
  type UpdatePreferences,
  updateFeedUrlFor,
  updateMessage,
  updatesEligible,
} from "./appUpdater.js";
import {
  BackupError,
  BackupRestoreError,
  defaultBackupName,
  exportBackup,
  type InstalledMiniappMetadata,
  inspectBackup,
  recoverInterruptedRestore,
  restoreBackup,
  writeBackupFile,
} from "./backup.js";
import {
  type CatalogueMiniapp,
  catalogueEntry,
  catalogueRootFor,
  installCatalogueMiniapp,
  loadCatalogue,
} from "./catalogue.js";
import {
  appIdForChannel,
  runtimeProductName,
  suiteChannelFromMetadata,
} from "./channelIdentity.js";
import {
  CommandBroker,
  type CommandListing,
  type ScopeView,
  type SearchView,
  type SuperappCommand,
} from "./commandBroker.js";
import { invokeProvider, registerCommandChannels } from "./commandInvocation.js";
import { type CommandProxyOperations, routeOverlayCommand } from "./commandProxy.js";
import { CommandRecency, ScopeRowsCache } from "./commandSurface.js";
import {
  CAPABILITY_DENIALS,
  CAPABILITY_REASONS,
  CAPABILITY_TITLES,
  CONSENT_FILE,
  ConsentDeniedError,
  type ConsentMiniappVersion,
  type ConsentRecord,
  type ConsentRequest,
  consentTierFor,
  openConsentRecord,
} from "./consent.js";
import { DEFAULT_CONTAINER_ID } from "./container.js";
import { LAUNCHER_CONTEXT, suiteLinkFromArgv } from "./deepLink.js";
import { DocumentMigrations, findDocument } from "./documentMigrations.js";
import { DocumentStore, declaredDocumentSchemaVersion } from "./documents.js";
import { type ExternalDialog, ExternalFilesService } from "./external.js";
import { type AssociatedFile, associatedFileFromArgv } from "./fileOpen.js";
import { type FilesScope, filesScope, MiniappFilesService } from "./files.js";
import {
  installConsentInput,
  reviewedArchiveChange,
  reviewedCatalogueRow,
} from "./firstRunInstall.js";
import { migrateHome } from "./home.js";
import { catalogueIndexUrlFor, loadCatalogueIndex } from "./indexTrust.js";
import {
  checkMiniappArchive,
  compareMiniappVersions,
  describeMiniappInstall,
  InstalledMiniappError,
  type InstalledMiniappInfo,
  type InstalledVersion,
  installMiniappArchive,
  loadInstalledMiniapps,
  MAX_ARCHIVE_BYTES,
  type MiniappInstallSummary,
  type MiniappTrustOptions,
  miniappInstallSummary,
  uninstallMiniappVersion,
} from "./installedMiniapps.js";
import { type LibraryScope, LibraryWatch, revealDocument } from "./library.js";
import { planUninstall } from "./lifecycle.js";
import { documentScopeLabel, documentsRootFor } from "./miniappIdentity.js";
import {
  type DeviceKey,
  deriveMiniappKey,
  miniappIdentityView,
  openDeviceKey,
  signMiniappRecord,
} from "./miniappIdentityKey.js";
import {
  devMiniappsEnabled,
  mergeMiniappSources,
  shouldOpenAfterInstall,
} from "./miniappRegistry.js";
import {
  importRevocationAdvisory,
  openRevocations,
  type RevocationAdvisory,
} from "./miniappRevocation.js";
import {
  discoverMiniapps,
  externalLinkFor,
  type MiniappInfo,
  miniappAllows,
  miniappOrigin,
  miniappsRootFor,
  SUPERAPP_CAPABILITIES,
  SUPERAPP_CONTRACT_VERSION,
  SUPERAPP_VERSION,
  superappRingsFor,
} from "./miniapps.js";
import {
  completeOnboarding,
  isFirstRun,
  needsHomeLauncherMigration,
  recordHomeLauncherMigration,
} from "./onboarding.js";
import { checkPublisherRotation, parseRotationStatement } from "./publisherRotation.js";
import {
  addTrustedPublisher,
  applyPublisherRotation,
  openPublisherTrust,
  type PublisherTrustStore,
  preinstalledTrustStore,
  trustRootFor,
} from "./publisherTrust.js";
import { type RecentsScope, RecentsStore } from "./recents.js";
import { RelayBroker, type RelayScope as RelayBrokerScope } from "./relayAdapter.js";
import { requireRelayConsent } from "./relayConsent.js";
import { openPinnedRelaySocket } from "./relaySocket.js";
import { RelaySupervisor, type RelaySupervisorStatus } from "./relaySupervisor.js";
import { createReminderDelivery, type ReminderPlatform } from "./reminderDelivery.js";
import { RendererProjectionRunner, registerProjectionChannels } from "./reminderProjections.js";
import {
  type ProjectedReminder,
  parseProjectedReminders,
  type ReminderClock,
  type ReminderPermission,
  ReminderQueue,
  ReminderScheduler,
} from "./reminders.js";
import { ResetSuiteError, recoverInterruptedReset, resetSuite } from "./reset.js";
import { SCREENS_INDEX_FILENAME, ScreenSet, writeScreenFile } from "./screens.js";
import { type MiniappSender, miniappSender, miniappSenderForMiniapp } from "./senders.js";
import {
  type BackupActionResult,
  type BackupInspectResult,
  type BackupRestoreRequest,
  type BackupRestoreResult,
  type BackupSelectionView,
  type CatalogueEntry,
  CHROME_HOST,
  CHROME_INSTALL_PROGRESS,
  CHROME_IPC,
  CHROME_ORIGIN,
  CHROME_SCHEME,
  type DocumentSummary,
  type FileReadOptions,
  type FileRemoveOptions,
  type FileWriteOptions,
  type FirstRunInstallResult,
  type InstalledVersionView,
  isOverlayAction,
  isOverlayCloseReason,
  isOverlayDescriptor,
  MINIAPP_EVENT,
  MINIAPP_IPC,
  MINIAPP_SCHEME,
  type MiniappConsentView,
  type MiniappInfoView,
  type MiniappLaunchContext,
  OVERLAY_IPC,
  type RelayLifecycle,
  type RelayView,
  type ResetSuiteResult,
  type ThemeView,
} from "./shared.js";
import { SpaceStore } from "./spaces.js";
import {
  DEFAULT_THEME_CHOICE,
  isSuperappThemeChoice,
  loadThemeChoice,
  presetFor,
  resolveThemeView,
  type SuperappThemeChoice,
  saveThemeChoice,
  themeOptions,
} from "./theme.js";
import { type TrayItemId, trayMenuTemplate, trayTooltip } from "./tray.js";
import type { InstalledBuild, SlopUpdateCandidate } from "./updateFeed.js";
import { ShellWindow } from "./window.js";

/**
 * The build metadata written into the packaged app's own package.json.
 *
 * `scripts/package-windows.mjs` writes `suiteChannel` at build time and, on the
 * slop channel, the short `suiteRevision` and `suiteBuiltAt`. A checkout, and
 * every non-Windows build, has no marker and reads as stable with no revision.
 * The marker is not a trust boundary: it selects the local profile and tells the
 * updater what it is replacing.
 */
interface PackagedMetadata {
  readonly channel: string | undefined;
  readonly revision: string | undefined;
  readonly builtAt: string | undefined;
}

function packagedMetadata(): PackagedMetadata {
  if (process.platform !== "win32") {
    return { channel: undefined, revision: undefined, builtAt: undefined };
  }
  try {
    const metadata: unknown = JSON.parse(
      readFileSync(join(app.getAppPath(), "package.json"), "utf8"),
    );
    const record =
      typeof metadata === "object" && metadata !== null
        ? (metadata as Record<string, unknown>)
        : {};
    return {
      channel: suiteChannelFromMetadata(metadata),
      revision:
        typeof record.suiteRevision === "string" && record.suiteRevision.length > 0
          ? record.suiteRevision
          : undefined,
      builtAt:
        typeof record.suiteBuiltAt === "string" && Number.isFinite(Date.parse(record.suiteBuiltAt))
          ? record.suiteBuiltAt
          : undefined,
    };
  } catch {
    return { channel: undefined, revision: undefined, builtAt: undefined };
  }
}

/**
 * Suite.
 *
 * The superapp is deliberately small: it owns windows, tabs, the space document,
 * miniapp installation and the capability broker. It never imports a miniapp, parses an
 * app document or reads a sync key. Everything a miniapp may do crosses one of the
 * handlers below, and every handler scopes the request to the sender.
 *
 * The product name is also the Electron data directory on Windows: a
 * pre-release names itself for its channel, so its `userData` root is
 * `%APPDATA%\\<product name>` and two channels do not share a profile. Stable
 * keeps its shipped name and root. The marker is not a security boundary; it
 * only selects the local profile. On Linux the Flatpak sandbox is the boundary
 * and the name stays "Suite Desk". The About panel uses the same name. The Desk
 * rename is a fresh start: the old `Suite`/`shell` root is not read or migrated.
 */
const suiteMetadata = packagedMetadata();
const suiteChannel = suiteMetadata.channel;
const productName = runtimeProductName(process.platform, suiteChannel);
app.setName(productName);
app.setAboutPanelOptions({ applicationName: productName });

const userDataOverride = process.env.SUITE_DESK_USER_DATA?.trim();
if (userDataOverride !== undefined && userDataOverride.length > 0) {
  app.setPath("userData", userDataOverride);
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: CHROME_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
  {
    scheme: MINIAPP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

let window: ShellWindow | null = null;
let spaceStore: SpaceStore | null = null;
let screenStore: ScreenSet | null = null;
/** The Windows tray, created once the superapp can answer; null on every other platform. */
let tray: Tray | null = null;
/** The slop update preference. Loaded before the first check, written by the menu. */
let updatePreferences: UpdatePreferences = { version: 1, autoUpdate: true };
/** A check already running, so the menu and the launch timer cannot overlap. */
let updateCheckRunning = false;
/** The launch timer and the six-hour timer, cleared on quit. */
const updateTimers = new Set<NodeJS.Timeout>();
/** A file association that arrived before the window existed. */
let pendingFile: AssociatedFile | null = null;
/**
 * The Command Surface (#225). Discovery reads the loaded miniapps; the broker owns
 * consent and the scoped channel. Recency and display-row cache are in-memory
 * superapp session state, never telemetry and never written to a profile.
 */
let commandBroker: CommandBroker | null = null;
let commandRecency: CommandRecency | null = null;
/**
 * The superapp's theme choice. Loaded from the profile before the first window and written back
 * whenever the View menu changes it, so every miniapp opened later starts in the same theme.
 */
let themeChoice: SuperappThemeChoice = DEFAULT_THEME_CHOICE;
/** The first-run wizard replaces the chrome until this data root records completion. */
let firstRun = true;
/**
 * One document store per publisher. The first-party publisher keeps the
 * `documents/<container>/<miniapp>` layout; any other publisher has its own root,
 * so the same miniapp id cannot read the previous owner's documents (S2.2).
 */
const documentStores = new Map<string, DocumentStore>();
let files: MiniappFilesService | null = null;
let externalFiles: ExternalFilesService | null = null;
/**
 * The superapp's device key (S2.6). It is the derivation root for `identity.miniapp`
 * and never crosses the bridge. A malformed file leaves it null and identity
 * calls refuse; the superapp does not mint a new key over one it could not read.
 */
let deviceKey: DeviceKey | null = null;
let trustStore: PublisherTrustStore | null = null;
/** The one consent record (S4.2, S4.3), beside the publisher trust store. */
let consentRecord: ConsentRecord | null = null;
/** Advisories that refuse a new install. They never disable an installed miniapp. */
let revocations: readonly RevocationAdvisory[] = [];
let miniapps: readonly MiniappInfo[] = [];
let catalogue: readonly CatalogueMiniapp[] = [];
/** The sentence the catalogue shows about where its entries came from. */
let catalogueSource = "The local catalogue directory is in use.";
let installedVersions: readonly InstalledVersion[] = [];
let pendingDeepLink: string | null = null;
/** The superapp-owned reminder queue. A miniapp's rows outlive the miniapp being closed. */
let reminderQueue: ReminderQueue | null = null;
let reminderScheduler: ReminderScheduler | null = null;
/** The superapp's recent list and the seen fingerprints its document watch compares. */
let recentsStore: RecentsStore | null = null;
let libraryWatch: LibraryWatch | null = null;
/** The supervised relay worker and the miniapp-facing broker over its socket. */
let relaySupervisor: RelaySupervisor | null = null;
let relayBroker: RelayBroker | null = null;
/** The one backup file chosen in the restore dialog, held behind an opaque token. */
let selectedBackup: { token: string; path: string; name: string } | null = null;
/** The largest file this superapp will read as a backup. */
const MAX_BACKUP_BYTES = DEFAULT_BACKUP_LIMITS.maxContainerBytes;
/** The quit hook prevents the first `before-quit`, stops the relay, then quits again. */
let shuttingDown = false;

/** The compressed archive cap this superapp opens from the picker. The reader enforces its own entry limits too. */
const MAX_INSTALL_BYTES = MAX_ARCHIVE_BYTES;
/** A rotation statement or a revocation advisory is a small JSON file. */
const MAX_ADVISORY_BYTES = 64 * 1024;
/** One superapp-mediated miniapp signature. Keep in sync with the preload's guard. */
const MAX_IDENTITY_BYTES = 16 * 1024 * 1024;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  registerSuiteProtocol();

  // A second launch is how Linux and Windows deliver a `suite://` link or an
  // associated `.suiteminiapp`/`.screen`. The lock keeps one superapp; this event
  // focuses it and routes the argument it arrived with. A file association is a
  // way to choose a file, not to skip the verification and confirmation path.
  app.on("second-instance", (_event, argv) => {
    window?.focus();
    const file = associatedFileFromArgv(argv);
    if (file !== null) {
      void handleAssociatedFile(file);
      return;
    }
    const link = suiteLinkFromArgv(argv);
    if (link !== null) handleDeepLink(link);
  });

  // macOS delivers a link as an event rather than an argument. It can arrive
  // before the window exists, so the handler stores it and bootstrap drains it.
  app.on("open-url", (event, url) => {
    event.preventDefault();
    handleDeepLink(url);
  });

  // macOS delivers an associated file as an event too. The same argument rule
  // recognizes the extension, so both paths share one validator.
  app.on("open-file", (event, path) => {
    event.preventDefault();
    const file = associatedFileFromArgv([path]);
    if (file !== null) void handleAssociatedFile(file);
  });

  app
    .whenReady()
    .then(bootstrap)
    .catch((error: unknown) => {
      console.error("Suite failed to start", error);
      dialog.showErrorBox(
        "Suite could not start",
        error instanceof Error ? error.message : String(error),
      );
      app.exit(1);
    });

  // Windows keeps the tray as the way back when the last window closes. Every
  // other platform has no tray, so closing the window is still quitting.
  app.on("window-all-closed", () => {
    if (process.platform === "win32" && tray !== null) {
      refreshTrayMenu();
      return;
    }
    app.quit();
  });
  app.on("activate", () => {
    if (window === null) {
      openWindow();
      const link = pendingDeepLink;
      pendingDeepLink = null;
      if (link !== null) handleDeepLink(link);
      const file = pendingFile;
      pendingFile = null;
      if (file !== null) void handleAssociatedFile(file);
    } else {
      window.focus();
    }
  });
  app.on("before-quit", (event) => {
    // The relay runs in this process as a worker thread, so stop accepting sync
    // work and let it close its store before this process exits. The first quit
    // is held, the second one (after the await below) is the real one.
    if (shuttingDown) return;
    shuttingDown = true;
    event.preventDefault();
    for (const timer of updateTimers) clearInterval(timer);
    updateTimers.clear();
    reminderScheduler?.stop();
    relayBroker?.closeAll();
    tray?.destroy();
    tray = null;
    void (async () => {
      await relaySupervisor?.stop().catch((error: unknown) => {
        console.warn("[desk] the relay worker could not be stopped", error);
      });
      await spaceStore?.flush().catch((error: unknown) => {
        console.warn("[desk] space document flush failed", error);
      });
      await screenStore?.flush().catch((error: unknown) => {
        console.warn("[desk] screen document flush failed", error);
      });
      app.quit();
    })();
  });
}

async function bootstrap(): Promise<void> {
  // The taskbar and notifications group by the application id. It must match
  // the channel-scoped appId the installer registered, or a pre-release's
  // windows would group under stable's taskbar item.
  app.setAppUserModelId(appIdForChannel(suiteChannel));

  const dataRoot = dataRootFor();
  // A crash between a reset's two steps leaves the previous tree beside the
  // root. Put it back, or finish the reset, before `mkdir` opens an empty root.
  try {
    await recoverInterruptedReset(dataRoot);
  } catch (error) {
    console.error("[desk] an interrupted reset could not be recovered", error);
    throw error;
  }
  // A crash between the two restore renames leaves a marker and the replaced
  // tree beside the root. Put the old tree back before `mkdir` hides the state;
  // a recovery that cannot finish stops the launch rather than opening empty.
  try {
    await recoverInterruptedRestore(dataRoot);
  } catch (error) {
    console.error("[desk] an interrupted restore could not be recovered", error);
    throw error;
  }
  await mkdir(dataRoot, { recursive: true });
  // The slop update preference is read before the menu is built, so the
  // checkbox starts on the answer the file holds. A malformed file keeps the
  // default but logs why; the menu then shows the answer in use.
  const loadedUpdates = await loadUpdatePreferences(dataRoot);
  updatePreferences = loadedUpdates.preferences;
  if (loadedUpdates.problem !== null) console.warn(`[desk] ${loadedUpdates.problem}`);
  // The theme is profile state, like the device key: one answer for every miniapp this superapp
  // opens, including a miniapp installed after the choice was made.
  themeChoice = await loadThemeChoice(dataRoot);
  firstRun = await isFirstRun(dataRoot);
  nativeTheme.themeSource = themeChoice.mode;
  installApplicationMenu();
  // The device key is superapp data, not miniapp data. A missing file is a first run
  // and gets a fresh key; a malformed one is reported and leaves identity
  // calls refused rather than silently changing every miniapp's identity.
  deviceKey = await openDeviceKey(join(dataRoot, "identity")).catch((error: unknown) => {
    console.warn("[desk] the device key could not be opened", error);
    return null;
  });
  // The trust store is read before any miniapp: a miniapp is verified against it, so a
  // failure here must fall back to the preinstalled key, never to "trust all".
  trustStore = await openPublisherTrust(trustRootFor(dataRoot, process.env)).catch(
    (error: unknown) => {
      console.warn("[desk] the publisher trust store could not be opened", error);
      return preinstalledTrustStore();
    },
  );
  // One consent record for every capability, beside the publisher trust store
  // (S4.3). A malformed file starts empty, so each capability is asked again.
  consentRecord = await openConsentRecord(join(trustRootFor(dataRoot, process.env), CONSENT_FILE));
  // A malformed advisory file is reported and treated as empty; it is superapp
  // state, not a trust root, so it does not fail the launch.
  revocations = await openRevocations(trustRootFor(dataRoot, process.env))
    .then((store) => store.revocations)
    .catch((error: unknown) => {
      console.warn("[desk] the revocation advisories could not be opened", error);
      return [];
    });
  // The reminder queue is superapp state under the profile, not miniapp data. Opening it
  // before the miniapp scan lets a removed miniapp's rows be pruned in the same pass.
  reminderQueue = await ReminderQueue.open(join(dataRoot, "reminders.json"));
  // The recent list and the seen fingerprints are superapp state too. Both are
  // opened before the miniapp scan so a miniapp that is gone leaves no live watch.
  recentsStore = await RecentsStore.open(join(dataRoot, "recents.json"));
  libraryWatch = await LibraryWatch.open(join(dataRoot, "library.json"));
  // The catalogue is a drop directory. Creating it is a convenience; an absent
  // or overridden path still scans as an empty catalogue.
  await mkdir(catalogueRootFor(dataRoot, process.env), { recursive: true }).catch(
    (error: unknown) => {
      console.warn("[desk] could not create the catalogue directory", error);
    },
  );

  await refreshCatalogue();
  await refreshMiniapps();
  await migrateLegacyConsentRecords();
  spaceStore = await SpaceStore.open(join(dataRoot, "spaces.loro"));
  // The superapp's own Screens. Home is a role, so launch does not force a Home tab: a restored
  // session keeps the tabs it saved, and a fresh data root shows the first-run wizard instead.
  // Opening Home is the Suite mark, the picker, or the wizard's last step.
  screenStore = await ScreenSet.open({
    directory: join(dataRoot, "screens"),
    indexFile: join(dataRoot, SCREENS_INDEX_FILENAME),
  });
  if (await needsHomeLauncherMigration(dataRoot)) {
    await migrateHome(screenStore);
    await recordHomeLauncherMigration(dataRoot);
  }
  // One store per (container, miniapp) under the publisher's root. This is superapp
  // data, deliberately separate from the miniapp's code root.
  const fileService = new MiniappFilesService(join(dataRoot, "files"));
  files = fileService;
  // The dialogs are superapp chrome; the absolute path a person picks stays here.
  // `external.ts` turns it into an opaque, tab-scoped token for the miniapp.
  externalFiles = new ExternalFilesService(externalDialog(), fileService);

  // The relay is a supervised worker, not a module in this process and not a
  // second copy of the Electron binary. It gets its own store and nothing else:
  // no document root, no miniapp root, no device key.
  relaySupervisor = new RelaySupervisor({
    worker: relayWorkerUrl(),
    store: join(dataRoot, "relay"),
    baseEnv: process.env,
    logger: (line) => console.info(`[desk] ${line}`),
    onStatus: (status) => window?.setRelayStatus(relayView(status)),
  });
  // The miniapp-facing side opens the socket and forwards bytes. It refuses any
  // address or pin other than the relay this superapp supervises.
  relayBroker = new RelayBroker({
    runtime: () => ({
      ready: relaySupervisor?.ready ?? false,
      address: relaySupervisor?.status.address ?? null,
      fingerprint: relaySupervisor?.status.fingerprint ?? null,
    }),
    openSocket: openPinnedRelaySocket,
    sink: {
      frame: (webContentsId, token, frame) => {
        const contents = webContents.fromId(webContentsId);
        if (contents !== undefined && !contents.isDestroyed()) {
          contents.send(MINIAPP_EVENT.relayFrame, token, frame);
        }
      },
      close: (webContentsId, token, reason) => {
        const contents = webContents.fromId(webContentsId);
        if (contents !== undefined && !contents.isDestroyed()) {
          contents.send(MINIAPP_EVENT.relayClosed, token, reason);
        }
      },
    },
  });

  serveProtocols();
  registerIpc();
  nativeTheme.on("updated", () => {
    // Only "follow the system" changes without a menu click. An explicit choice paints the
    // same answer no matter what the desktop does.
    if (themeChoice.mode !== "system") return;
    window?.setTheme(themeView());
  });
  openWindow();
  installTray();
  startReminderScheduler();
  startUpdateWatch();

  const startupLink = pendingDeepLink ?? suiteLinkFromArgv(process.argv);
  pendingDeepLink = null;
  if (startupLink !== null) handleDeepLink(startupLink);
  const startupFile = pendingFile ?? associatedFileFromArgv(process.argv);
  pendingFile = null;
  if (startupFile !== null) void handleAssociatedFile(startupFile);
}

function dataRootFor(): string {
  const override = process.env.SUITE_DESK_DATA?.trim();
  if (override !== undefined && override.length > 0) return override;
  return join(app.getPath("userData"), "desk");
}

/**
 * The relay's worker entry, compiled beside this module.
 *
 * A checkout and a packaged build resolve the same file: `tsc` writes
 * `dist/relayWorker.js`, electron-builder puts `dist/` in the asar, and the
 * thread's imports of `@suite/sync-server` come from the app's own
 * `node_modules`. `SUITE_DESK_RELAY_WORKER` names a different file for a test.
 *
 * It must not be the superapp's executable. Under Flatpak that binary is
 * zypak-wrapped, and a child started with `ELECTRON_RUN_AS_NODE=1` aborts in
 * zypak when the whitelisted environment has no session bus; the packaged superapp
 * also fuses `runAsNode` off. A worker thread is Node code in this process.
 */
function relayWorkerUrl(): URL {
  const override = process.env.SUITE_DESK_RELAY_WORKER?.trim();
  if (override !== undefined && override.length > 0) return pathToFileURL(override);
  return new URL("./relayWorker.js", import.meta.url);
}

function relayLifecycle(state: RelaySupervisorStatus["state"]): RelayLifecycle {
  if (state === "stopped") return "off";
  if (state === "ready") return "on";
  return state;
}

/** The relay state the chrome draws. No frame, no document and no miniapp data. */
function relayView(status: RelaySupervisorStatus): RelayView {
  return {
    state: relayLifecycle(status.state),
    on: status.state === "ready",
    address: status.address,
    fingerprint: status.fingerprint,
    code: status.code,
    consoleUrl: status.consoleUrl,
    restartCount: status.restartCount,
    lastError: status.lastError,
  };
}

function currentRelayView(): RelayView {
  if (relaySupervisor !== null) return relayView(relaySupervisor.status);
  return {
    state: "off",
    on: false,
    address: null,
    fingerprint: null,
    code: null,
    consoleUrl: null,
    restartCount: 0,
    lastError: null,
  };
}

function relayScopeFor(sender: MiniappSender): RelayBrokerScope {
  return {
    webContentsId: sender.webContentsId,
    tabId: sender.tabId,
    miniappId: sender.miniappId,
    allowed: miniappAllows(sender.miniapp, "relay"),
  };
}

/**
 * Claim `suite://` for this superapp.
 *
 * A packaged app registers itself. A checkout runs through the Electron binary,
 * so the executable and the app path are passed explicitly; without them the
 * handler would start Electron with no app to run.
 */
function registerSuiteProtocol(): void {
  if (process.defaultApp) {
    const appPath = process.argv[1];
    if (appPath !== undefined) {
      app.setAsDefaultProtocolClient("suite", process.execPath, [appPath]);
    }
    return;
  }
  app.setAsDefaultProtocolClient("suite");
}

/** Route one link, or hold it until the window exists. */
function handleDeepLink(url: string): void {
  if (window === null) {
    pendingDeepLink = url;
    return;
  }
  void window.openDeepLink(url).catch((error: unknown) => {
    console.warn("[desk] could not open a Suite link", error);
    window?.setNotice("That Suite link could not be opened.");
  });
}

/**
 * Route one associated file through the same verified path as the picker.
 *
 * A miniapp is still read, signature-checked and confirmed before anything is
 * written; a Screen is validated before the store is touched. The OS chose the
 * file, not the miniapp, so this is a superapp action like **Add from a file…**.
 */
async function handleAssociatedFile(file: AssociatedFile): Promise<void> {
  const absolute = resolve(file.path);
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    info = await stat(absolute);
  } catch {
    window?.setNotice("That file could not be read.");
    return;
  }
  if (!info.isFile()) {
    window?.setNotice("That is not a file.");
    return;
  }
  if (window === null) {
    // Before bootstrap finishes there is no store to open a miniapp into; hold the
    // request and let the drain after `openWindow` route it.
    if (spaceStore === null || screenStore === null) {
      pendingFile = { kind: file.kind, path: absolute };
      return;
    }
    pendingFile = { kind: file.kind, path: absolute };
    openWindow();
    pendingFile = null;
  }
  if (file.kind === "miniapp") {
    await installMiniappFromPath(absolute);
    return;
  }
  await importScreenPath(absolute);
}

/** Whether this build is the one place an app update is offered. */
function updateEligible(): boolean {
  return updatesEligible({
    platform: process.platform,
    isPackaged: app.isPackaged,
    channel: suiteChannel,
  });
}

/** What the running build knows: the package version and the metadata packaging wrote. */
function installedBuild(): InstalledBuild {
  return {
    version: app.getVersion(),
    ...(suiteMetadata.revision === undefined ? {} : { revision: suiteMetadata.revision }),
    ...(suiteMetadata.builtAt === undefined ? {} : { builtAt: suiteMetadata.builtAt }),
  };
}

/**
 * Check the slop channel after launch and every six hours.
 *
 * A checkout and every other channel never start this timer. The preference is
 * the person's answer; turning it off cancels the next run, turning it on starts
 * a fresh one. Nothing is downloaded until a release is newer.
 */
function startUpdateWatch(): void {
  for (const timer of updateTimers) clearInterval(timer);
  updateTimers.clear();
  if (!updateEligible() || !updatePreferences.autoUpdate) return;
  const first = setTimeout(() => {
    updateTimers.delete(first);
    void checkForUpdatesNow(false);
  }, 45_000);
  updateTimers.add(first);
  const every = setInterval(() => void checkForUpdatesNow(false), 6 * 60 * 60 * 1000);
  updateTimers.add(every);
}

/**
 * One update check, shared by the launch timer, the menu and the tray.
 *
 * A person who asked sees every outcome; a background check logs a network
 * failure instead of interrupting the work. The installer is downloaded and
 * checksum-verified before the confirmation appears, so **Later** costs nothing
 * but keeps a verified file in `<dataRoot>/updates`.
 */
async function checkForUpdatesNow(manual: boolean): Promise<void> {
  if (!updateEligible()) {
    if (manual) {
      window?.setNotice("App updates are only available in the installed Windows Slop build.");
    }
    return;
  }
  const feedUrl = updateFeedUrlFor();
  if (feedUrl === null) {
    if (manual) window?.setNotice("The app update check is switched off.");
    return;
  }
  if (updateCheckRunning) return;
  updateCheckRunning = true;
  try {
    const check = await checkForSlopUpdate({ current: installedBuild(), feedUrl });
    if (!check.ok) {
      console.warn(`[desk] the update check failed: ${check.message}`);
      if (manual) window?.setNotice(check.message);
      return;
    }
    if (!check.decision.available) {
      if (manual) window?.setNotice("Suite Desk Slop is up to date.");
      return;
    }
    const prepared = await prepareSlopUpdate({
      candidate: check.decision.candidate,
      dataRoot: dataRootFor(),
    });
    if (!prepared.ok) {
      console.warn(`[desk] the update could not be prepared: ${prepared.message}`);
      if (manual) window?.setNotice(prepared.message);
      return;
    }
    await confirmAndInstallUpdate(prepared.candidate, prepared.path);
  } finally {
    updateCheckRunning = false;
  }
}

/**
 * Ask before replacing the running app.
 *
 * The download is already verified; this is the restart decision, not a second
 * trust decision. The installer runs silently and asks electron-builder's NSIS
 * to relaunch the app (`--force-run`, `--updated`).
 */
async function confirmAndInstallUpdate(
  candidate: SlopUpdateCandidate,
  installerPath: string,
): Promise<void> {
  const options = {
    type: "info" as const,
    title: "Update Suite Desk Slop?",
    message: updateMessage(candidate),
    detail:
      "The installer was downloaded from the slop release and its SHA-256 matched the published checksum. Suite Desk will close, install the update and reopen.",
    buttons: ["Later", "Update and restart"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  const answer =
    window === null
      ? await dialog.showMessageBox(options)
      : await dialog.showMessageBox(window.window, options);
  if (answer.response !== 1) {
    window?.setNotice("The update was downloaded; it will be offered again next check.");
    return;
  }

  // Let the app close its stores and exit before the installer starts, so the
  // unsigned NSIS run never races a live `suite.exe` for the install directory.
  // `will-quit` is the last point at which a detached child can be started.
  app.once("will-quit", () => launchSilentInstaller(installerPath));
  app.quit();
}

/** Start the verified installer detached; the parent is already on its way out. */
function launchSilentInstaller(installerPath: string): void {
  const child = spawn(installerPath, [...silentInstallerArgs()], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.once("error", (error: unknown) => {
    console.warn("[desk] the slop installer could not be started", error);
  });
  child.unref();
}

/** Turn the automatic check on or off and persist the answer. */
async function toggleAutoUpdate(): Promise<void> {
  const next: UpdatePreferences = {
    version: updatePreferences.version,
    autoUpdate: !updatePreferences.autoUpdate,
  };
  updatePreferences = next;
  installApplicationMenu();
  refreshTrayMenu();
  startUpdateWatch();
  try {
    await saveUpdatePreferences(dataRootFor(), next);
  } catch (error) {
    console.warn("[desk] the update preference could not be saved", error);
    window?.setNotice("The update preference could not be saved.");
    return;
  }
  window?.setNotice(
    next.autoUpdate ? "Suite Desk Slop will update automatically." : "Automatic updates are off.",
  );
  if (next.autoUpdate) void checkForUpdatesNow(false);
}

/** The icon a packaged build ships beside the asar; a checkout reads build/icon.png. */
function packagedIconPath(): string | null {
  const path = app.isPackaged
    ? join(process.resourcesPath, "icon.png")
    : join(app.getAppPath(), "build", "icon.png");
  return existsSync(path) ? path : null;
}

/**
 * Create the Windows tray once.
 *
 * The tray is a way back to the one superapp window, not a second chrome: no miniapp
 * or document is named in it. Every other platform keeps the window as the only
 * surface, matching the Linux Flatpak.
 */
function installTray(): void {
  if (process.platform !== "win32" || tray !== null) return;
  const path = packagedIconPath();
  const image = path === null ? null : nativeImage.createFromPath(path);
  if (image === null || image.isEmpty()) {
    console.warn("[desk] the tray icon is missing; the window stays the only surface");
    return;
  }
  tray = new Tray(image);
  tray.setToolTip(trayTooltip(productName));
  tray.on("double-click", () => showWindowFromTray());
  refreshTrayMenu();
}

function showWindowFromTray(): void {
  if (window === null) {
    try {
      openWindow();
    } catch (error) {
      console.warn("[desk] the window could not be reopened", error);
    }
  }
  window?.focus();
  refreshTrayMenu();
}

function refreshTrayMenu(): void {
  if (tray === null) return;
  const model = trayMenuTemplate({
    updateEligible: updateEligible(),
    autoUpdate: updatePreferences.autoUpdate,
    hasWindow: window !== null,
  });
  const template: MenuItemConstructorOptions[] = model.map((item) => {
    if (item.id === null || item.type === "separator") return { type: "separator" };
    return {
      ...(item.label === undefined ? {} : { label: item.label }),
      type: item.type ?? "normal",
      ...(item.type === "checkbox" ? { checked: item.checked === true } : {}),
      click: () => trayAction(item.id as TrayItemId),
    };
  });
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function trayAction(id: TrayItemId): void {
  switch (id) {
    case "tray.show":
      showWindowFromTray();
      return;
    case "tray.new-tab":
      showWindowFromTray();
      void window?.newTab();
      return;
    case "tray.settings":
      showWindowFromTray();
      window?.openSettings("appearance");
      return;
    case "tray.check-updates":
      void checkForUpdatesNow(true);
      return;
    case "tray.auto-update":
      void toggleAutoUpdate();
      return;
    case "tray.quit":
      app.quit();
      return;
  }
}

function miniappTrustOptions(): MiniappTrustOptions {
  return {
    publishers: trustStore?.publishers ?? [],
    superappContractVersion: SUPERAPP_CONTRACT_VERSION,
    superappVersion: SUPERAPP_VERSION,
    superappCapabilities: SUPERAPP_CAPABILITIES,
    rings: superappRingsFor(process.env.SUITE_DESK_RINGS),
    revocations,
  };
}

/** Re-read the advisories after one is imported, without trusting a bad file. */
async function reloadRevocations(): Promise<void> {
  try {
    revocations = (await openRevocations(trustRootFor(dataRootFor()))).revocations;
  } catch (error) {
    console.warn("[desk] the revocation advisories could not be read", error);
  }
}

/**
 * A sender's derived miniapp key, or a rejection.
 *
 * The capability is checked at the call, the same way `filesFor` answers: a miniapp
 * that did not declare `identity.miniapp` gets a refused call, not an empty key.
 * The tuple is `(publisher id, miniapp id)`; both come from the superapp's mapping, so
 * a renderer cannot name either.
 */
function identityFor(sender: MiniappSender) {
  if (!miniappAllows(sender.miniapp, "identity.miniapp")) {
    throw new Error("the identity.miniapp capability is not enabled for this miniapp");
  }
  if (deviceKey === null) throw new Error("the superapp device key is not ready");
  const publisherId = sender.miniapp.publisher?.id ?? SUITE_PUBLISHER_ID;
  return deriveMiniappKey(deviceKey, publisherId, sender.miniappId);
}

/** The document store for a sender's publisher, created on first use. */
function documentsForPublisher(publisherId: string): DocumentStore {
  let store = documentStores.get(publisherId);
  if (store === undefined) {
    const root = documentsRootFor(dataRootFor(), publisherId);
    store = new DocumentStore(root, publisherId, documentScopeLabel(publisherId));
    documentStores.set(publisherId, store);
  }
  return store;
}

function documentsFor(sender: MiniappSender): DocumentStore {
  return documentsForPublisher(sender.miniapp.publisher?.id ?? SUITE_PUBLISHER_ID);
}

function recentsService(): RecentsStore {
  if (recentsStore === null) throw new Error("the recent list is not ready");
  return recentsStore;
}

function consentService(): ConsentRecord {
  if (consentRecord === null) throw new Error("the consent record is not ready");
  return consentRecord;
}

/**
 * Move the two hand-rolled answers into the one record, once.
 *
 * The old recents answer carries a publisher and miniapp; it is attached to the
 * version installed today and marked `recents-v1`. The old notification answer
 * was superapp-wide and names no miniapp, so it is not copied: notifications are asked
 * per miniapp at the token tier, and this log says why a person sees that question
 * again. Both legacy files are rewritten only after the record has been written.
 */
async function migrateLegacyConsentRecords(): Promise<void> {
  const record = consentRecord;
  const recents = recentsStore;
  const reminders = reminderQueue;
  if (record === null || recents === null || reminders === null) return;

  const installed: ConsentMiniappVersion[] = miniapps.map((miniapp) => ({
    publisherId: miniapp.publisher?.id ?? SUITE_PUBLISHER_ID,
    miniappId: miniapp.id,
    version: miniapp.version,
  }));

  try {
    const result = await record.migrateLegacy({
      recents: recents.legacyPermissions(),
      notifications: reminders.legacyPermission(),
      installed,
    });
    await recents.discardLegacyPermissions();
    await reminders.discardLegacyPermission();
    if (result.notifications === "reasked") {
      console.info(
        "[desk] the old notification permission named no miniapp; each miniapp is asked at its next reminder",
      );
    }
  } catch (error) {
    console.warn("[desk] the legacy consent answers could not be migrated", error);
  }
}

function consentRequestFor(miniapp: MiniappInfo, capability: MiniappCapability): ConsentRequest {
  return {
    publisherId: miniapp.publisher?.id ?? SUITE_PUBLISHER_ID,
    miniappId: miniapp.id,
    version: miniapp.version,
    capability,
    reason: CAPABILITY_REASONS[capability] ?? capability,
  };
}

/** Only this miniapp's answers, for its card. No other miniapp's entry is read here. */
function consentViewsFor(miniapp: MiniappInfo): readonly MiniappConsentView[] {
  if (consentRecord === null) return [];
  return consentRecord.viewsFor({
    publisherId: miniapp.publisher?.id ?? SUITE_PUBLISHER_ID,
    miniappId: miniapp.id,
    version: miniapp.version,
  });
}

/** The miniapp list the chrome paints, with each miniapp's own answers attached. */
function miniappViews(): readonly MiniappInfo[] {
  return miniapps.map((miniapp) => ({ ...miniapp, consent: consentViewsFor(miniapp) }));
}

/**
 * The one consent surface (S4.2).
 *
 * Every capability asks here, in the moment, at the tier the spec names for it.
 * The dialog names the miniapp, the capability, the tier and the miniapp's stated
 * reason; `ConsentRecord` remembers the answer and stops a remembered denial
 * from opening this dialog again.
 */
async function askConsent(miniapp: MiniappInfo, capability: MiniappCapability): Promise<boolean> {
  if (window === null) return false;
  const tier = consentTierFor(capability);
  const reason = CAPABILITY_REASONS[capability] ?? capability;
  const answer = await dialog.showMessageBox(window.window, {
    type: "question",
    title: CAPABILITY_TITLES[capability] ?? `Allow ${capability}?`,
    message: `${miniapp.name} wants to ${reason}.`,
    detail: consentDetail(tier),
    buttons: ["Don't allow", "Allow"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return answer.response === 1;
}

function consentDetail(tier: ReturnType<typeof consentTierFor>): string {
  if (tier === "install") {
    return "This app is using this capability for the first time. Suite Desk asks once and remembers your answer, including a refusal.";
  }
  if (tier === "every-use") return "Suite Desk asks every time this is used.";
  if (tier === "token") {
    return "Suite Desk asks once; this grant expires after thirty days and is asked again then.";
  }
  return "Suite Desk asks once for this version and remembers your answer, including a refusal.";
}

async function ensureMiniappConsent(
  miniapp: MiniappInfo,
  capability: MiniappCapability,
): Promise<boolean> {
  const request = consentRequestFor(miniapp, capability);
  return consentService().ensure(request, () => askConsent(miniapp, capability));
}

function libraryService(): LibraryWatch {
  if (libraryWatch === null) throw new Error("the document library is not ready");
  return libraryWatch;
}

function recentsScopeFor(sender: MiniappSender): RecentsScope {
  return {
    containerId: sender.containerId,
    publisherId: sender.miniapp.publisher?.id ?? SUITE_PUBLISHER_ID,
    miniappId: sender.miniappId,
  };
}

function libraryScopeFor(sender: MiniappSender): LibraryScope {
  return recentsScopeFor(sender);
}

/**
 * Record a document the miniapp opened.
 *
 * The recent row is superapp state and the seen fingerprint keeps the watch honest,
 * so neither is allowed to fail the open itself: a person losing a list is not a
 * reason to lose the document.
 */
async function rememberOpened(
  sender: MiniappSender,
  document: Pick<DocumentSummary, "id" | "size" | "updatedAt">,
): Promise<void> {
  try {
    await libraryService().markSeen(documentsFor(sender), libraryScopeFor(sender), [document]);
    await recentsService().record(recentsScopeFor(sender), document.id, Date.now());
  } catch (error) {
    console.warn("[desk] the recent list could not be updated", error);
  }
}

/** A save by the miniapp is not an external change, so it is marked seen. */
async function markSeen(
  sender: MiniappSender,
  document: Pick<DocumentSummary, "id" | "size" | "updatedAt">,
): Promise<void> {
  try {
    await libraryService().markSeen(documentsFor(sender), libraryScopeFor(sender), [document]);
  } catch (error) {
    console.warn("[desk] the document watch could not be updated", error);
  }
}

async function forgetDocument(sender: MiniappSender, id: string): Promise<void> {
  await Promise.all([
    libraryService()
      .forget(libraryScopeFor(sender), id)
      .catch((error: unknown) => {
        console.warn("[desk] the document watch could not forget a document", error);
      }),
    recentsService()
      .forget(recentsScopeFor(sender), id)
      .catch((error: unknown) => {
        console.warn("[desk] the recent list could not forget a document", error);
      }),
  ]);
}

/**
 * Rebuild the catalogue from the published index, or from the local directory
 * when the index is unavailable.
 *
 * The local directory is a first-class source (S12.1): a person may install a
 * file with no catalogue and no network. The chrome says which source is in use
 * instead of falling back silently, and a refused index still leaves the local
 * directory usable.
 */
async function refreshCatalogue(): Promise<void> {
  const root = catalogueRootFor(dataRootFor(), process.env);
  const url = catalogueIndexUrlFor(process.env);
  if (url === null) {
    catalogue = await loadCatalogue(root, miniappTrustOptions(), null);
    catalogueSource = "The local catalogue directory is in use; no catalogue index is configured.";
    return;
  }

  const loaded = await loadCatalogueIndex({
    url,
    headRoot: trustRootFor(dataRootFor(), process.env),
    fetch: (input, init) => net.fetch(input, init),
  });
  if (loaded.ok) {
    catalogue = await loadCatalogue(root, miniappTrustOptions(), loaded.index);
    catalogueSource = `The published catalogue index is in use (sequence ${loaded.sequence}).`;
    console.info(
      `[desk] catalogue index sequence ${loaded.sequence} verified; ${loaded.index.miniapps.length} entry(ies)`,
    );
    return;
  }

  catalogue = await loadCatalogue(root, miniappTrustOptions(), null);
  catalogueSource =
    loaded.reason === "refused"
      ? `The local catalogue directory is in use; the published index was refused. ${loaded.message}`
      : `The local catalogue directory is in use. ${loaded.message}`;
  console.warn(`[desk] ${loaded.message}`);
}

/**
 * Rebuild the superapp's miniapp list.
 *
 * Verified installs under the data root are the load path. An unsigned directory
 * beside the checkout is added only when the dev switch opened; its issues are
 * logged, not shown, because a development directory is not a user install.
 *
 * Concurrent first-run installs each ask for a refresh. They queue instead of scanning over
 * each other, so the last scan sees every install that finished before it.
 */
let miniappRefreshChain: Promise<void> = Promise.resolve();

function refreshMiniapps(): Promise<void> {
  const next = miniappRefreshChain.then(() => scanMiniapps());
  miniappRefreshChain = next.catch(() => undefined);
  return next;
}

async function scanMiniapps(): Promise<void> {
  const scan = await loadInstalledMiniapps(join(dataRootFor(), "miniapps"), miniappTrustOptions());
  for (const issue of scan.issues) {
    const label = [issue.id ?? "unknown", issue.version ?? ""].join(" ").trim();
    console.warn(`[desk] refused miniapp ${label}: ${issue.message}`);
  }

  const development = devMiniappsEnabled({ isPackaged: app.isPackaged, env: process.env })
    ? discoverMiniapps(miniappsRootFor(app.getAppPath()), {
        rings: superappRingsFor(process.env.SUITE_DESK_RINGS),
      })
    : [];

  miniapps = mergeMiniappSources({ installed: scan.miniapps, development });
  installedVersions = scan.versions;
  await pruneReminders();
  console.info(
    `[desk] ${miniapps.length} miniapp(s) available; ${catalogue.length} catalogue archive(s)`,
  );
}

/** What the chrome sees: no archive paths and no refusal codes. */
function catalogueView(): readonly CatalogueEntry[] {
  const active = new Map(miniapps.map((miniapp) => [miniapp.id, miniapp.version]));
  return catalogue.map((miniapp) => catalogueEntry(miniapp, active.get(miniapp.id) ?? null));
}

/** Every valid version with the loader's current choice marked. */
function installedVersionViews(): readonly InstalledVersionView[] {
  const current = new Map(miniapps.map((miniapp) => [miniapp.id, miniapp.version]));
  return installedVersions.map((entry) => ({
    id: entry.id,
    version: entry.version,
    current: current.get(entry.id) === entry.version,
  }));
}

/** Replace the window's miniapp data from the module's last scan. */
function publishMiniappData(): void {
  window?.setMiniappData(miniappViews(), catalogueView(), installedVersionViews(), catalogueSource);
}

function themeView(): ThemeView {
  return resolveThemeView(themeChoice, nativeTheme.shouldUseDarkColors);
}

/**
 * The View menu: the one place a person looks for how the superapp draws.
 *
 * Brightness is `nativeTheme.themeSource`, so choosing Light, Dark or Follow the system also
 * tells every renderer what `prefers-color-scheme` answers — the same signal a miniapp's own CSS
 * already understands. The theme list is the package's list, first entry first, so the menu
 * cannot drift from `PRESETS`.
 */
function installApplicationMenu(): void {
  const modeItem = (
    mode: SuperappThemeChoice["mode"],
    label: string,
  ): MenuItemConstructorOptions => ({
    label,
    type: "radio",
    checked: themeChoice.mode === mode,
    click: () => void chooseTheme({ mode }),
  });
  const presetItems: MenuItemConstructorOptions[] = themeOptions().map((theme) => ({
    label: theme.name,
    type: "radio",
    checked: themeChoice.preset === theme.id,
    click: () => void chooseTheme({ preset: theme.id }),
  }));
  const densityItems: MenuItemConstructorOptions[] = DENSITIES.map((density) => ({
    label: DENSITY_LABELS[density],
    type: "radio",
    checked: themeChoice.density === density,
    click: () => void chooseTheme({ density }),
  }));

  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" as const }] : []),
    { role: "fileMenu" },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        {
          label: "Settings…",
          accelerator: process.platform === "darwin" ? "Cmd+," : "Ctrl+,",
          click: () => window?.openSettings(),
        },
        { type: "separator" },
        modeItem("light", "Light"),
        modeItem("dark", "Dark"),
        modeItem("system", "Follow the system"),
        { type: "separator" },
        { label: "Theme", submenu: presetItems },
        { label: "Density", submenu: densityItems },
        { type: "separator" },
        { role: "reload" },
        { role: "toggleDevTools" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        ...(updateEligible()
          ? ([
              {
                label: "Check for Updates…",
                click: () => void checkForUpdatesNow(true),
              },
              {
                label: "Update Automatically",
                type: "checkbox",
                checked: updatePreferences.autoUpdate,
                click: () => void toggleAutoUpdate(),
              },
              { type: "separator" },
            ] as const)
          : []),
        { role: "about" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Apply one menu choice: repaint every open view now and remember it for the next launch. */
async function chooseTheme(next: Partial<SuperappThemeChoice>): Promise<void> {
  const choice: SuperappThemeChoice = {
    preset: presetFor(next.preset ?? themeChoice.preset),
    mode: next.mode ?? themeChoice.mode,
    density: next.density ?? themeChoice.density,
  };
  if (
    choice.preset === themeChoice.preset &&
    choice.mode === themeChoice.mode &&
    choice.density === themeChoice.density
  ) {
    return;
  }
  themeChoice = choice;
  nativeTheme.themeSource = choice.mode;
  installApplicationMenu();
  window?.setTheme(themeView());
  try {
    await saveThemeChoice(dataRootFor(), choice);
  } catch (error) {
    console.warn("[desk] the theme choice could not be saved", error);
  }
}

function openWindow(): void {
  if (spaceStore === null || screenStore === null) {
    throw new Error("the superapp is not ready");
  }
  let created: ShellWindow | null = null;
  created = new ShellWindow({
    miniapps: miniappViews(),
    catalogue: catalogueView(),
    catalogueSource,
    installedVersions: installedVersionViews(),
    spaces: spaceStore,
    screens: screenStore,
    theme: themeView(),
    firstRun,
    relay: currentRelayView(),
    listDocuments: async (miniappId) => {
      const miniapp = miniappViews().find((candidate) => candidate.id === miniappId);
      if (miniapp === undefined) return [];
      const store = documentsForPublisher(miniapp.publisher?.id ?? SUITE_PUBLISHER_ID);
      return (await store.list(DEFAULT_CONTAINER_ID, miniappId)).map((document) => ({
        id: document.id,
        name: document.name,
      }));
    },
    recentRows: () =>
      recentsService()
        .rows()
        .filter((row) => row.containerId === DEFAULT_CONTAINER_ID)
        .map((row) => ({
          miniappId: row.miniappId,
          documentId: row.documentId,
          openedAt: row.openedAt,
        })),
    onViewClosed: (tabId) => {
      files?.releaseOwner(tabId);
      externalFiles?.releaseOwner(tabId);
      libraryWatch?.unsubscribe(tabId);
      relayBroker?.releaseOwner(tabId);
    },
    onClosed: () => {
      if (window === created) window = null;
      refreshTrayMenu();
    },
  });
  window = created;
}

function serveProtocols(): void {
  protocol.handle(CHROME_SCHEME, async (request) => {
    const resolved = resolveProtocolAsset(request.url, join(app.getAppPath(), "dist", "renderer"), {
      scheme: CHROME_SCHEME,
      hosts: [CHROME_HOST],
    });
    if (!resolved.ok) return new Response("not found", { status: 404 });

    const response = await net.fetch(pathToFileURL(resolved.file).toString());
    const headers = new Headers(response.headers);
    headers.set("Content-Security-Policy", desktopCsp({ wasm: false }));
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(response.body, { status: response.status, headers });
  });
}

/**
 * The superapp's own commands. They are listed beside installed miniapps' commands and
 * run in the main process; no miniapp is called.
 */
function superappCommands(): readonly SuperappCommand[] {
  return [
    {
      id: "desk.open-home",
      title: "Open Home",
      subtitle: "Suite Desk",
      keywords: ["home", "launcher", "screens"],
      run: async () => {
        if (window === null) return { ok: false, message: "Suite Desk is not ready." };
        await window.openHome();
        return { ok: true, message: "Opened Home." };
      },
    },
    {
      id: "desk.new-tab",
      title: "New tab",
      subtitle: "Suite Desk",
      keywords: ["new", "tab", "document", "miniapp"],
      run: async () => {
        if (window === null) return { ok: false, message: "Suite Desk is not ready." };
        await window.newTab();
        return { ok: true, message: "Opened the new-tab picker." };
      },
    },
    {
      id: "desk.install-miniapp",
      title: "Install a miniapp",
      subtitle: "Suite Desk",
      keywords: ["install", "add", "miniapp", "suiteminiapp"],
      run: async () => {
        await installMiniappFromFile();
        return { ok: true, message: "The install dialog closed." };
      },
    },
    ...(updateEligible()
      ? [
          {
            id: "desk.check-updates",
            title: "Check for updates",
            subtitle: "Suite Desk Slop",
            keywords: ["update", "upgrade", "slop", "restart"],
            run: async () => {
              await checkForUpdatesNow(true);
              return { ok: true, message: "The update check finished." };
            },
          },
        ]
      : []),
  ];
}

/**
 * The Command Surface broker, created once the superapp can answer.
 *
 * Consent is the same `ensureMiniappConsent` every other capability uses, so a
 * denial is remembered on the miniapp card and the surface refuses with a sentence.
 * The channel is the separate command IPC, never the document or file bridge.
 */
function commandService(): CommandBroker {
  if (commandBroker === null) {
    commandRecency ??= new CommandRecency();
    const recency = commandRecency;
    commandBroker = new CommandBroker({
      miniapps: () => miniapps,
      superappCommands: superappCommands(),
      findSender: (miniappId) => miniappSenderForMiniapp(miniappId),
      ensureConsent: async (miniapp) => {
        if (!miniappAllows(miniapp, "commands")) return false;
        const allowed = await ensureMiniappConsent(miniapp, "commands");
        publishMiniappData();
        return allowed;
      },
      channel: {
        invoke: async (sender, entry, request) => {
          const live = miniappSenderForMiniapp(sender.miniappId);
          if (live === null || live.webContentsId !== sender.webContentsId) {
            throw new Error(`${sender.miniappId} closed before the command could run`);
          }
          return invokeProvider(live, entry, request);
        },
      },
      recency,
      cache: new ScopeRowsCache(),
    });
  }
  return commandBroker;
}

/** List commands. The chrome channel and the overlay proxy share this body. */
function commandListing(query: string): CommandListing {
  return commandService().listing(query);
}

/** Ask the open miniapps' search providers. The broker owns aggregation and ranking. */
function commandSearch(query: string, scope: string): Promise<SearchView> {
  return commandService().search(query, scope);
}

/** One scope's rows, clamped the same way the chrome channel clamps its limit. */
function commandItems(
  miniappId: string,
  scopeId: string,
  limit: number | undefined,
): Promise<ScopeView> {
  const bounded = limit === undefined ? 20 : Math.min(50, Math.max(1, limit));
  return commandService().items(miniappId, scopeId, bounded);
}

/** Run one command and route any `suite://` link its provider answered with. */
async function commandInvoke(
  commandId: string,
  scope: string,
  args: unknown,
): Promise<CommandOutcome> {
  const outcome = await commandService().invoke(commandId, scope, args);
  await commandOpenLink(outcome.open);
  return outcome;
}

/** Capture into one scope and route any `suite://` link its provider answered with. */
async function commandCapture(
  miniappId: string,
  scopeId: string,
  values: unknown,
): Promise<CommandOutcome> {
  const outcome = await commandService().capture(miniappId, scopeId, values);
  await commandOpenLink(outcome.open);
  return outcome;
}

/** Open one scope row, or the whole scope when no item is named. */
async function commandOpenItem(
  miniappId: string,
  scopeId: string,
  itemId: string | undefined,
): Promise<CommandOutcome> {
  const outcome = await commandService().open(miniappId, scopeId, itemId);
  await commandOpenLink(outcome.open);
  return outcome;
}

/** Route one `suite://` link. A provider outcome and the overlay's open-hit use this rule. */
async function commandOpenLink(link: string | undefined): Promise<void> {
  if (link === undefined || !link.startsWith("suite://") || window === null) return;
  await window.openDeepLink(link);
}

/** Clear the session's recent list and answer with the fresh listing. */
function commandClearRecents(): CommandListing {
  commandService().clearRecents();
  return commandService().listing("");
}

/** The operations the overlay proxy calls. They are the same helpers the chrome uses. */
const commandProxyOperations: CommandProxyOperations = {
  listing: commandListing,
  search: commandSearch,
  items: commandItems,
  invoke: commandInvoke,
  capture: commandCapture,
  openItem: commandOpenItem,
  openLink: commandOpenLink,
  clearRecents: commandClearRecents,
};

function registerIpc(): void {
  registerProjectionChannels();
  registerCommandChannels();
  onChrome(CHROME_IPC.state, () => window?.state());
  onChrome(CHROME_IPC.chromeHeight, (height) => {
    if (typeof height !== "number") return;
    window?.setChromeHeight(height);
  });
  /**
   * A chrome bar popover is up or closed.
   *
   * The bar's menus and the new-tab picker are HTML in the chrome page; the active miniapp is
   * a native view above it. The superapp hides that view while a popover is up and restores it
   * on the close, leaving the tab and its page untouched.
   */
  onChrome(CHROME_IPC.popover, (open) => {
    if (typeof open !== "boolean") return;
    window?.setPopoverOpen(open);
  });
  onChrome(CHROME_IPC.openMiniapp, async (miniappId) => {
    if (typeof miniappId !== "string") return;
    await window?.openMiniapp(miniappId);
  });
  onChrome(CHROME_IPC.activateTab, async (tabId) => {
    if (tabId !== null && typeof tabId !== "string") return;
    await window?.activateTab(tabId);
  });
  onChrome(CHROME_IPC.closeTab, async (tabId) => {
    if (typeof tabId !== "string") return;
    await window?.closeTab(tabId);
  });
  onChrome(CHROME_IPC.tabMenu, (tabId) => {
    if (typeof tabId !== "string") return;
    window?.showTabMenu(tabId);
  });
  onChrome(CHROME_IPC.newTab, async () => {
    await window?.newTab();
  });
  onChrome(CHROME_IPC.home, async () => {
    await window?.openHome();
  });
  onChrome(CHROME_IPC.picker, async () => window?.picker());
  /**
   * The bar asks for one surface over the miniapp, instead of hiding the miniapp for it.
   *
   * The descriptor is the chrome's own display rows: a switch list, a miniapp's folded
   * controls or the new-tab picker's data. It names no document, path or miniapp internals.
   */
  onChrome(OVERLAY_IPC.open, (descriptor) => {
    if (!isOverlayDescriptor(descriptor)) return;
    window?.openOverlay(descriptor);
  });
  onChrome(OVERLAY_IPC.close, () => {
    window?.closeOverlay("superapp");
  });
  onOverlay(OVERLAY_IPC.action, (action) => {
    if (!isOverlayAction(action)) return;
    window?.overlayChose(action);
  });
  onOverlay(OVERLAY_IPC.closed, (message) => {
    if (typeof message !== "object" || message === null) return;
    const reason = (message as { reason?: unknown }).reason;
    if (!isOverlayCloseReason(reason)) return;
    window?.closeOverlay(reason);
  });
  /**
   * The Command Surface's live source proxy.
   *
   * The overlay page draws the surface; it has no broker and no miniapp. One request names
   * the operation and the ids it was given in rows, and this channel validates the shape
   * before the same helpers the chrome's command channels call do any work.
   */
  onOverlay(OVERLAY_IPC.command, (request) => routeOverlayCommand(request, commandProxyOperations));
  onChrome(CHROME_IPC.openDocument, async (miniappId, documentId) => {
    if (typeof miniappId !== "string" || typeof documentId !== "string") return;
    await window?.openDocument(miniappId, documentId);
  });
  onChrome(CHROME_IPC.newDocument, async (miniappId) => {
    if (typeof miniappId !== "string") return;
    await window?.newDocument(miniappId);
  });
  onChrome(CHROME_IPC.reloadTab, (tabId) => {
    if (typeof tabId !== "string") return;
    window?.reloadTab(tabId);
  });
  /**
   * A press on the bar's miniapp zones, on its way back to the miniapp.
   *
   * The chrome names the active tab and the id the miniapp itself published; the superapp adds
   * nothing and interprets nothing. The tab is checked against the active one so a stale
   * click cannot drive a background miniapp.
   */
  onChrome(CHROME_IPC.miniappMenuAction, (action) => {
    if (!isMenuSlotAction(action)) return;
    const state = window?.state();
    if (state === undefined || state.activeTabId === null) return;
    window?.miniappMenuAction(state.activeTabId, action);
  });
  onChrome(CHROME_IPC.openExternal, (url) => {
    if (typeof url === "string") window?.openExternal(url);
  });
  onChrome(CHROME_IPC.installMiniapp, async () => {
    await installMiniappFromFile();
  });
  onChromeFrom(CHROME_IPC.installCatalogueMiniapp, async (sender, id, version) => {
    if (typeof id !== "string" || typeof version !== "string") return;
    await installMiniappFromCatalogue(id, version, installProgressFor(sender, id, version));
  });
  onChrome(CHROME_IPC.setTheme, async (choice) => {
    if (!isSuperappThemeChoice(choice)) return;
    await chooseTheme(choice);
  });
  onChromeFrom(CHROME_IPC.installFirstRunMiniapp, async (sender, id, version) => {
    if (typeof id !== "string" || typeof version !== "string") {
      return { ok: false, detail: "No app and version were named." };
    }
    if (!firstRun) return { ok: false, detail: "The first-run wizard is closed." };
    return installFirstRunMiniapp(id, version, installProgressFor(sender, id, version));
  });
  onChrome(CHROME_IPC.completeFirstRun, async () => {
    await completeFirstRun();
  });
  onChrome(CHROME_IPC.refreshCatalogue, async () => {
    // One request, one response: re-run the same read startup uses, then answer the
    // rows and sentence the chrome would have drawn. A failure falls back to the local
    // directory exactly as the launch path does, and its sentence says so.
    await refreshCatalogue();
    publishMiniappData();
    return { catalogue: catalogueView(), catalogueSource };
  });
  onChrome(CHROME_IPC.reaskConsent, async (id, capability) => {
    if (typeof id !== "string" || !isMiniappCapability(capability)) return;
    const miniapp = miniapps.find((candidate) => candidate.id === id);
    if (miniapp === undefined) return;
    // The person cleared the answer by choosing this on the card, so the next
    // `ensure` asks. A miniapp has no path to this call. The answer is not a gate
    // here; the card repaint shows it and the capability's next use decides.
    await consentService().forget(consentRequestFor(miniapp, capability));
    await ensureMiniappConsent(miniapp, capability);
    publishMiniappData();
    await reminderScheduler?.refresh();
    return window?.state();
  });
  onChrome(CHROME_IPC.importRevocation, async () => {
    await importRevocationFromFile();
  });
  onChrome(CHROME_IPC.rotatePublisher, async () => {
    await rotatePublisherFromFile();
  });
  onChrome(CHROME_IPC.uninstallMiniapp, async (id, version) => {
    if (typeof id !== "string" || typeof version !== "string") return;
    await uninstallMiniappVersionFrom(id, version);
  });
  onChrome(CHROME_IPC.addWidget, async (registryId) => {
    if (typeof registryId !== "string") return undefined;
    const changed = (await window?.addScreenWidget(registryId)) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.removeWidget, async (registryId) => {
    if (typeof registryId !== "string") return undefined;
    const changed = (await window?.removeScreenWidget(registryId)) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.moveWidget, async (registryId, direction) => {
    if (typeof registryId !== "string" || typeof direction !== "string") return undefined;
    const changed = (await window?.moveScreenWidget(registryId, direction)) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.resizeWidget, async (registryId, size) => {
    if (typeof registryId !== "string" || typeof size !== "string") return undefined;
    const changed = (await window?.resizeScreenWidget(registryId, size)) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.placeWidget, async (registryId, x, y) => {
    if (typeof registryId !== "string" || typeof x !== "number" || typeof y !== "number") {
      return undefined;
    }
    const changed = (await window?.placeScreenWidget(registryId, x, y)) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.undoScreenWidget, async () => {
    const changed = (await window?.undoScreenWidget()) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.reorderWidget, async (registryId, beforeRegistryId) => {
    if (typeof registryId !== "string") return undefined;
    if (beforeRegistryId !== null && typeof beforeRegistryId !== "string") return undefined;
    const changed = (await window?.reorderScreenWidget(registryId, beforeRegistryId)) ?? false;
    return { state: window?.state(), changed };
  });
  onChrome(CHROME_IPC.createScreen, async (name) => {
    if (typeof name !== "string") return undefined;
    await window?.createScreen(name);
    return window?.state();
  });
  onChrome(CHROME_IPC.renameScreen, async (screenId, name) => {
    if (typeof screenId !== "string" || typeof name !== "string") return undefined;
    await window?.renameScreen(screenId, name);
    return window?.state();
  });
  onChrome(CHROME_IPC.duplicateScreen, async (screenId) => {
    if (typeof screenId !== "string") return undefined;
    await window?.duplicateScreen(screenId);
    return window?.state();
  });
  onChrome(CHROME_IPC.deleteScreen, async (screenId, replacementId) => {
    if (typeof screenId !== "string") return undefined;
    if (replacementId !== null && typeof replacementId !== "string") return undefined;
    await window?.deleteScreen(screenId, replacementId);
    return window?.state();
  });
  onChrome(CHROME_IPC.setHomeScreen, async (screenId) => {
    if (typeof screenId !== "string") return undefined;
    await window?.setHomeScreen(screenId);
    return window?.state();
  });
  onChrome(CHROME_IPC.openScreen, async (screenId) => {
    if (typeof screenId !== "string") return;
    await window?.openScreen(screenId);
  });
  onChrome(CHROME_IPC.exportScreen, async (screenId) => {
    if (typeof screenId !== "string") return undefined;
    await exportScreenToFile(screenId);
    return window?.state();
  });
  onChrome(CHROME_IPC.importScreen, async () => {
    await importScreenFromFile();
    return window?.state();
  });
  onChrome(CHROME_IPC.relayStart, () => {
    if (relaySupervisor === null) return undefined;
    relaySupervisor.start();
    return relayView(relaySupervisor.status);
  });
  onChrome(CHROME_IPC.relayStop, async () => {
    if (relaySupervisor === null) return undefined;
    return relayView(await relaySupervisor.stop());
  });

  onChrome(CHROME_IPC.commandList, (query) => {
    if (typeof query !== "string") return undefined;
    return commandListing(query);
  });
  onChrome(CHROME_IPC.commandInvoke, async (commandId, scope, args) => {
    if (typeof commandId !== "string") return undefined;
    if (typeof scope !== "string") return undefined;
    return commandInvoke(commandId, scope, args);
  });
  onChrome(CHROME_IPC.commandScopes, (miniappId) => {
    if (typeof miniappId !== "string") return undefined;
    return commandService().scopes(miniappId);
  });
  onChrome(CHROME_IPC.commandItems, (miniappId, scopeId, limit) => {
    if (typeof miniappId !== "string" || typeof scopeId !== "string") return undefined;
    return commandItems(miniappId, scopeId, typeof limit === "number" ? limit : undefined);
  });
  onChrome(CHROME_IPC.commandCapture, async (miniappId, scopeId, values) => {
    if (typeof miniappId !== "string" || typeof scopeId !== "string") return undefined;
    return commandCapture(miniappId, scopeId, values);
  });
  onChrome(CHROME_IPC.commandOpen, async (miniappId, scopeId, itemId) => {
    if (typeof miniappId !== "string" || typeof scopeId !== "string") return undefined;
    if (itemId !== undefined && typeof itemId !== "string") return undefined;
    return commandOpenItem(miniappId, scopeId, itemId);
  });
  onChrome(CHROME_IPC.commandSearch, (query, scope) => {
    if (typeof query !== "string") return undefined;
    return commandSearch(query, typeof scope === "string" ? scope : "global");
  });
  onChrome(CHROME_IPC.commandOpenLink, (link) => {
    if (typeof link !== "string") return undefined;
    return commandOpenLink(link);
  });
  onChrome(CHROME_IPC.commandClearRecents, () => commandClearRecents());

  onChrome(CHROME_IPC.backupExport, (passphrase) => exportBackupFromDialog(passphrase));
  onChrome(CHROME_IPC.backupChoose, () => chooseBackupFile());
  onChrome(CHROME_IPC.backupInspect, (token, passphrase) =>
    inspectSelectedBackup(token, passphrase),
  );
  onChrome(CHROME_IPC.backupRestore, (request) => restoreSelectedBackup(request));
  onChrome(CHROME_IPC.reset, () => resetSuiteFromSettings());

  // The overlay is the Settings surface above a miniapp, so it needs the same
  // calls. Its channels stay separate so the chrome bridge cannot invoke
  // an overlay action and the overlay cannot pretend to be the chrome.
  onOverlay(OVERLAY_IPC.backupExport, (passphrase) => exportBackupFromDialog(passphrase));
  onOverlay(OVERLAY_IPC.backupChoose, () => chooseBackupFile());
  onOverlay(OVERLAY_IPC.backupInspect, (token, passphrase) =>
    inspectSelectedBackup(token, passphrase),
  );
  onOverlay(OVERLAY_IPC.backupRestore, (request) => restoreSelectedBackup(request));
  onOverlay(OVERLAY_IPC.reset, () => resetSuiteFromSettings());

  onMiniapp(MINIAPP_IPC.launch, (sender): MiniappLaunchContext => {
    return window?.launchFor(sender.tabId) ?? LAUNCHER_CONTEXT;
  });
  onMiniapp(MINIAPP_IPC.info, (sender): MiniappInfoView => {
    return {
      id: sender.miniapp.id,
      name: sender.miniapp.name,
      containerId: sender.containerId,
      capabilities: sender.miniapp.capabilities,
    };
  });
  onMiniapp(MINIAPP_IPC.identityMiniapp, async (sender) =>
    miniappIdentityView(identityFor(sender)),
  );
  onMiniapp(MINIAPP_IPC.signMiniappData, (sender, bytes) => {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_IDENTITY_BYTES) {
      throw new Error("invalid identity payload");
    }
    // Only the miniapp's own data reaches this call. A relay frame, a role record
    // or a membership change would be refused by `signMiniappRecord` itself.
    return signMiniappRecord("miniapp-data", bytes, identityFor(sender).secretKey);
  });

  // The narrow sync transport. The superapp opens the pinned socket to the relay it
  // supervises; the miniapp sends and receives opaque frames. No frame is parsed
  // here and no document id, handle or path is in the request.
  onMiniapp(MINIAPP_IPC.relayConnect, async (sender, options) => {
    if (!miniappAllows(sender.miniapp, "relay")) {
      throw new Error("the relay capability is not enabled for this miniapp");
    }
    if (relayBroker === null) throw new Error("the relay service is not ready");
    await requireRelayConsent(async () => {
      const allowed = await ensureMiniappConsent(sender.miniapp, "relay");
      publishMiniappData();
      return allowed;
    });
    return relayBroker.connect(relayScopeFor(sender), options);
  });
  onMiniapp(MINIAPP_IPC.relaySend, (sender, token, frame) => {
    if (!miniappAllows(sender.miniapp, "relay")) {
      throw new Error("the relay capability is not enabled for this miniapp");
    }
    if (relayBroker === null) throw new Error("the relay service is not ready");
    relayBroker.send(relayScopeFor(sender), token, frame);
  });
  onMiniapp(MINIAPP_IPC.relayClose, (sender, token) => {
    if (!miniappAllows(sender.miniapp, "relay")) return;
    relayBroker?.close(relayScopeFor(sender), token);
  });
  onMiniapp(MINIAPP_IPC.listDocuments, (sender) => {
    // An empty list is a kinder fail-closed answer than `undefined` for the one
    // method whose contract is a list.
    if (!miniappAllows(sender.miniapp, "documents")) return [];
    return documentsFor(sender).list(sender.containerId, sender.miniappId);
  });
  onMiniapp(MINIAPP_IPC.createDocument, async (sender, name) => {
    if (!miniappAllows(sender.miniapp, "documents") || typeof name !== "string") return undefined;
    const created = await documentsFor(sender).create(sender.containerId, sender.miniappId, name, {
      schemaVersion: declaredDocumentSchemaVersion(sender.miniapp.documents, name),
    });
    await rememberOpened(sender, created);
    return created;
  });
  onMiniapp(MINIAPP_IPC.openDocument, async (sender, id) => {
    if (!miniappAllows(sender.miniapp, "documents") || typeof id !== "string") return undefined;
    const opened = await documentsFor(sender).open(sender.containerId, sender.miniappId, id, {
      schemaVersion: declaredDocumentSchemaVersion(sender.miniapp.documents, id),
    });
    if (opened !== null) {
      await rememberOpened(sender, opened);
      await refreshMiniappReminders(sender, id);
    }
    return opened;
  });
  onMiniapp(MINIAPP_IPC.saveDocument, async (sender, id, bytes) => {
    if (!miniappAllows(sender.miniapp, "documents")) return undefined;
    if (typeof id !== "string" || !(bytes instanceof Uint8Array)) return undefined;
    const saved = await documentsFor(sender).save(sender.containerId, sender.miniappId, id, bytes, {
      schemaVersion: declaredDocumentSchemaVersion(sender.miniapp.documents, id),
    });
    await markSeen(sender, saved);
    await refreshMiniappReminders(sender, id);
    return saved;
  });
  onMiniapp(MINIAPP_IPC.removeDocument, async (sender, id) => {
    if (!miniappAllows(sender.miniapp, "documents") || typeof id !== "string") return undefined;
    await documentsFor(sender).remove(sender.containerId, sender.miniappId, id);
    await forgetDocument(sender, id);
  });

  // The four halves of the person's file and library surface. Each answers with
  // ids or relative paths; the absolute path of a document stays in this process.
  onMiniapp(MINIAPP_IPC.revealDocument, async (sender, id) => {
    if (!miniappAllows(sender.miniapp, "documents") || typeof id !== "string") return undefined;
    return revealDocument(
      documentsFor(sender),
      { containerId: sender.containerId, miniappId: sender.miniappId },
      id,
      (path) => window?.revealFile(path),
    );
  });
  onMiniapp(MINIAPP_IPC.pendingDocumentChanges, async (sender) => {
    if (!miniappAllows(sender.miniapp, "documents")) return [];
    return libraryService().pending(documentsFor(sender), libraryScopeFor(sender));
  });
  onMiniapp(MINIAPP_IPC.watchDocuments, async (sender, watching) => {
    if (!miniappAllows(sender.miniapp, "documents")) return;
    if (watching === true) {
      await libraryService().subscribe(
        documentsFor(sender),
        libraryScopeFor(sender),
        sender.tabId,
        (documentIds) => {
          if (!sender.webContents.isDestroyed()) {
            sender.webContents.send(MINIAPP_EVENT.documentsChanged, [...documentIds]);
          }
        },
      );
    } else {
      libraryService().unsubscribe(sender.tabId);
    }
  });
  onMiniapp(MINIAPP_IPC.listRecents, async (sender) => {
    if (!miniappAllows(sender.miniapp, "recents")) {
      throw new Error("the recents capability is not enabled for this miniapp");
    }
    const allowed = await ensureMiniappConsent(sender.miniapp, "recents");
    publishMiniappData();
    if (!allowed) {
      throw new ConsentDeniedError(
        "recents",
        CAPABILITY_DENIALS.recents ?? "Recent documents are off.",
      );
    }
    return recentsService().list(recentsScopeFor(sender));
  });
  onMiniapp(MINIAPP_IPC.forgetRecent, async (sender, id) => {
    if (!miniappAllows(sender.miniapp, "recents") || typeof id !== "string") return;
    await recentsService().forget(recentsScopeFor(sender), id);
  });

  onMiniapp(MINIAPP_IPC.listFiles, (sender, path) => {
    const { scope, service } = filesFor(sender);
    if (path !== undefined && typeof path !== "string") {
      throw new Error("invalid path");
    }
    return service.list(scope, path ?? "");
  });
  onMiniapp(MINIAPP_IPC.statFile, (sender, path) => {
    const { scope, service } = filesFor(sender);
    return service.stat(scope, requirePath(path));
  });
  onMiniapp(MINIAPP_IPC.makeFileDirectory, async (sender, path) => {
    const { scope, service } = filesFor(sender);
    await service.mkdir(scope, requirePath(path));
  });
  onMiniapp(MINIAPP_IPC.readFile, (sender, path, options) => {
    const { scope, service } = filesFor(sender);
    return service.read(scope, requirePath(path), readOptions(options));
  });
  onMiniapp(MINIAPP_IPC.writeFile, (sender, path, bytes, options) => {
    const { scope, service } = filesFor(sender);
    return service.write(scope, requirePath(path), requireBytes(bytes), writeOptions(options));
  });
  onMiniapp(MINIAPP_IPC.renameFile, async (sender, from, to) => {
    const { scope, service } = filesFor(sender);
    await service.rename(scope, requirePath(from), requirePath(to));
  });
  onMiniapp(MINIAPP_IPC.removeFile, async (sender, path, options) => {
    const { scope, service } = filesFor(sender);
    await service.remove(scope, requirePath(path), removeOptions(options));
  });
  onMiniapp(MINIAPP_IPC.backupFile, (sender, path) => {
    const { scope, service } = filesFor(sender);
    return service.backup(scope, requirePath(path));
  });
  onMiniapp(MINIAPP_IPC.lockFile, async (sender, path) => {
    const { scope, service } = filesFor(sender);
    const issued = await service.lock(scope, requirePath(path));
    return issued.token;
  });
  onMiniapp(MINIAPP_IPC.unlockFile, async (sender, token) => {
    const { scope, service } = filesFor(sender);
    if (typeof token !== "string") throw new Error("invalid lock token");
    await service.unlock(scope, token);
  });

  onMiniapp(MINIAPP_IPC.pickExternalFile, (sender, filters) => {
    return externalService().pickOpen(sender, filters);
  });
  onMiniapp(MINIAPP_IPC.pickExternalSave, (sender, suggestedName) => {
    return externalService().pickSave(sender, suggestedName);
  });
  onMiniapp(MINIAPP_IPC.readExternalFile, (sender, token) => {
    return externalService().read(sender, token);
  });
  onMiniapp(MINIAPP_IPC.writeExternalFile, (sender, token, bytes) => {
    return externalService().write(sender, token, bytes);
  });
  onMiniapp(MINIAPP_IPC.closeExternalFile, (sender, token) => {
    return externalService().close(sender, token);
  });
  onMiniapp(MINIAPP_IPC.importExternalFile, (sender, token, name) => {
    return externalService().importFile(sender, token, name);
  });
  onMiniapp(MINIAPP_IPC.importExternalFolder, (sender, destination) => {
    return externalService().importFolder(sender, destination);
  });

  onMiniapp(MINIAPP_IPC.openExternal, (sender, url) => {
    if (typeof url !== "string") return;
    // The OS browser is outside the miniapp's session and CSP, so it is egress
    // under the same capability. A miniapp without `network` gets no browser open.
    const link = externalLinkFor(sender.miniapp, url);
    if (link !== null) window?.openExternal(link);
  });

  ipcMain.on(MINIAPP_IPC.setTitle, (event, title) => {
    const sender = miniappSender(event.sender.id);
    if (sender === undefined) return;
    if (
      !isTrustedSender(event.senderFrame?.url, [
        miniappOrigin(sender.miniappId, sender.containerId),
      ])
    ) {
      return;
    }
    if (typeof title !== "string") return;
    void window?.setTabTitle(sender.tabId, title).catch((error: unknown) => {
      console.warn("[desk] could not persist a tab title", error);
    });
  });

  /**
   * A hosted miniapp publishes the material for the superapp's one menu bar.
   *
   * The miniapp is not trusted, so the value is parsed here rather than at render time: a
   * malformed publish is dropped and the bar keeps what it had. The superapp never reads an
   * id's meaning, which is what lets the same descriptors be explained in any app later.
   */
  ipcMain.on(MINIAPP_IPC.setMenuSlots, (event, value) => {
    const sender = miniappSender(event.sender.id);
    if (sender === undefined) return;
    if (
      !isTrustedSender(event.senderFrame?.url, [
        miniappOrigin(sender.miniappId, sender.containerId),
      ])
    ) {
      return;
    }
    const parsed = parseMenuSlots(value);
    if (!parsed.ok) {
      const first = parsed.issues[0];
      console.warn(
        `[desk] ${sender.miniappId} published menu slots that were refused: ${first?.path ?? ""} ${first?.message ?? "invalid"}`.trim(),
      );
      return;
    }
    window?.setMiniappMenu(sender.tabId, parsed.value);
  });
}

/**
 * The platform pickers the external file surface uses.
 *
 * The dialog is parented to the superapp window and returns an absolute path to the
 * main process only. `external.ts` immediately turns that into a token; a miniapp
 * never sees this value or the picker itself.
 */
function backupInstalledMiniapps(): readonly InstalledMiniappMetadata[] {
  return miniapps.map((miniapp) => ({
    id: miniapp.id,
    publisher: miniapp.publisher?.id ?? "suite",
    version: miniapp.version,
    capabilities: [...miniapp.capabilities],
  }));
}

function isBackupRestoreRequest(value: unknown): value is BackupRestoreRequest {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.token === "string" &&
    typeof record.passphrase === "string" &&
    typeof record.includeIdentity === "boolean" &&
    typeof record.confirmReplace === "boolean"
  );
}

async function readSelectedBackup(
  token: string,
): Promise<{ readonly path: string; readonly bytes: Uint8Array } | string> {
  const selected = selectedBackup;
  if (selected === null || selected.token !== token) return "Choose a backup file again.";
  try {
    const metadata = await stat(selected.path);
    if (!metadata.isFile()) return "That is not a backup file.";
    if (metadata.size > MAX_BACKUP_BYTES) return "That file is too large to be a Suite backup.";
    return { path: selected.path, bytes: new Uint8Array(await readFile(selected.path)) };
  } catch {
    return "The backup file could not be read.";
  }
}

function backupFailure(error: unknown, fallback: string): string {
  if (error instanceof BackupError || error instanceof BackupRestoreError) return error.message;
  return fallback;
}

/** Write one encrypted backup to a person-chosen path. The passphrase never lands anywhere. */
async function exportBackupFromDialog(passphrase: unknown): Promise<BackupActionResult> {
  if (typeof passphrase !== "string" || passphrase.length < 8) {
    return { ok: false, message: "Use a passphrase of at least 8 characters." };
  }
  if (window === null) return { ok: false, message: "The Suite window is not ready." };

  const selection = await dialog.showSaveDialog(window.window, {
    title: "Export a Suite backup",
    buttonLabel: "Export",
    defaultPath: defaultBackupName(),
    properties: ["createDirectory", "showOverwriteConfirmation"],
    filters: [{ name: "Suite backup", extensions: ["suitebackup"] }],
  });
  if (selection.canceled) return { ok: false, message: null };
  const chosen = selection.filePath;
  if (chosen === undefined) return { ok: false, message: null };
  const destination = chosen.endsWith(".suitebackup") ? chosen : `${chosen}.suitebackup`;

  try {
    const bytes = await exportBackup({
      dataRoot: dataRootFor(),
      passphrase,
      installedMiniapps: backupInstalledMiniapps(),
    });
    await writeBackupFile(destination, bytes);
    return { ok: true, message: `Wrote ${basename(destination)}.` };
  } catch (error) {
    console.warn("[desk] the encrypted backup could not be written", error);
    return { ok: false, message: backupFailure(error, "The backup could not be written there.") };
  }
}

/** Choose one backup file and keep its absolute path in the main process. */
async function chooseBackupFile(): Promise<BackupSelectionView | null> {
  if (window === null) return null;
  const selection = await dialog.showOpenDialog(window.window, {
    title: "Restore a Suite backup",
    buttonLabel: "Choose",
    properties: ["openFile"],
    filters: [{ name: "Suite backup", extensions: ["suitebackup"] }],
  });
  if (selection.canceled) return null;
  const file = selection.filePaths[0];
  if (file === undefined) return null;
  const token = randomUUID();
  selectedBackup = { token, path: file, name: basename(file) };
  return { token, name: basename(file) };
}

async function inspectSelectedBackup(
  token: unknown,
  passphrase: unknown,
): Promise<BackupInspectResult> {
  if (typeof token !== "string" || typeof passphrase !== "string") {
    return { ok: false, message: "Choose a backup file first." };
  }
  const selected = await readSelectedBackup(token);
  if (typeof selected === "string") return { ok: false, message: selected };
  try {
    const summary = await inspectBackup(selected.bytes, passphrase);
    return { ok: true, summary };
  } catch (error) {
    return { ok: false, message: backupFailure(error, "The backup could not be opened.") };
  }
}

/**
 * Replace the data root with the chosen bundle.
 *
 * The adapter writes a pre-restore backup first and swaps a fully staged tree
 * into place. The app restarts after a success so no in-memory store writes the
 * old state back over the restored files.
 */
async function restoreSelectedBackup(request: unknown): Promise<BackupRestoreResult> {
  if (!isBackupRestoreRequest(request)) {
    return { ok: false, message: "Choose a backup file again.", preRestoreBackup: null };
  }
  const selected = await readSelectedBackup(request.token);
  if (typeof selected === "string") {
    return { ok: false, message: selected, preRestoreBackup: null };
  }
  try {
    const result = await restoreBackup({
      dataRoot: dataRootFor(),
      bytes: selected.bytes,
      passphrase: request.passphrase,
      includeIdentity: request.includeIdentity,
      confirmReplace: request.confirmReplace,
    });
    setTimeout(() => {
      app.relaunch();
      app.exit(0);
    }, 1500);
    return {
      ok: true,
      message:
        result.preRestoreBackup === null
          ? "Backup restored. Suite will restart."
          : `Backup restored. The previous data was saved as ${basename(result.preRestoreBackup)} with its key beside it as ${basename(result.preRestoreKey ?? `${result.preRestoreBackup}.key`)}. Suite will restart.`,
      preRestoreBackup: result.preRestoreBackup,
    };
  } catch (error) {
    if (error instanceof BackupRestoreError && error.code === "swap-failed") {
      // The old root is at `.replaced-*` and the new root did not take its place.
      // Do not keep running: a superapp store would recreate the data root and the
      // next start would mistake it for a completed swap.
      dialog.showErrorBox("Suite could not finish restoring", error.message);
      app.exit(1);
    }
    return {
      ok: false,
      message: backupFailure(error, "The backup could not be restored."),
      preRestoreBackup: null,
    };
  }
}

/**
 * Clear the installation and restart into first run.
 *
 * Miniapp views close and the relay stops before the root moves, so no live writer
 * can recreate the old data. The adapter keeps the previous tree beside the
 * root until the fresh one exists; a failure returns a sentence and Settings
 * stays usable. A success is followed by the same delayed relaunch a restore uses.
 */
async function resetSuiteFromSettings(): Promise<ResetSuiteResult> {
  let result: Awaited<ReturnType<typeof resetSuite>>;
  try {
    reminderScheduler?.stop();
    relayBroker?.closeAll();
    await relaySupervisor?.stop().catch((error: unknown) => {
      console.warn("[desk] the relay worker could not be stopped before reset", error);
    });
    await window?.closeAllMiniappViews();
    result = await resetSuite({ dataRoot: dataRootFor() });
  } catch (error) {
    if (error instanceof ResetSuiteError && error.code === "recovery-needed") {
      // The old tree is detached and the marker says so. A store flush here
      // would recreate the root and the next launch would discard the only
      // complete copy, so stop rather than leave the superapp running.
      dialog.showErrorBox("Suite could not finish resetting", error.message);
      app.exit(1);
    }
    console.warn("[desk] the Suite data could not be cleared", error);
    return {
      ok: false,
      message:
        error instanceof ResetSuiteError
          ? error.message
          : "The Suite data could not be cleared. Nothing was changed.",
    };
  }

  if (result.cleanupPending) {
    console.warn(
      "[desk] the previous data tree was left at its reset path; the next start retries its removal",
    );
  }

  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 1200);
  return { ok: true, message: "Suite data was cleared. Suite will restart." };
}

function externalDialog(): ExternalDialog {
  return {
    async pickOpen(filters) {
      if (window === null) return null;
      const selection = await dialog.showOpenDialog(window.window, {
        title: "Open a file",
        buttonLabel: "Open",
        properties: ["openFile"],
        filters: filters.map((filter) => ({
          name: filter.name,
          extensions: [...filter.extensions],
        })),
      });
      if (selection.canceled) return null;
      return selection.filePaths[0] ?? null;
    },
    async pickSave(suggestedName) {
      if (window === null) return null;
      const selection = await dialog.showSaveDialog(window.window, {
        title: "Save a file",
        buttonLabel: "Save",
        defaultPath: suggestedName,
        properties: ["createDirectory", "showOverwriteConfirmation"],
      });
      if (selection.canceled) return null;
      return selection.filePath ?? null;
    },
    async pickFolder() {
      if (window === null) return null;
      const selection = await dialog.showOpenDialog(window.window, {
        title: "Import a folder",
        buttonLabel: "Import",
        properties: ["openDirectory"],
      });
      if (selection.canceled) return null;
      return selection.filePaths[0] ?? null;
    },
  };
}

/**
 * Ask for a destination and write one portable `.screen` file.
 *
 * The picker and the path stay in the main process. The file is the person's copy;
 * the superapp keeps its own document and its backups exactly as they were.
 */
async function exportScreenToFile(screenId: string): Promise<void> {
  if (window === null || screenStore === null) return;
  const current = window;
  const bytes = screenStore.exportScreen(screenId);
  if (bytes === null) {
    current.setNotice("That Screen is no longer here.");
    return;
  }

  const selection = await dialog.showSaveDialog(current.window, {
    title: "Export a Screen",
    buttonLabel: "Export",
    defaultPath: `${screenId}${SCREEN_FILE_EXTENSION}`,
    properties: ["createDirectory", "showOverwriteConfirmation"],
    filters: [{ name: "Suite screen", extensions: [SCREEN_FILE_EXTENSION.slice(1)] }],
  });
  if (selection.canceled) return;
  const chosen = selection.filePath;
  if (chosen === undefined) return;
  const file = chosen.endsWith(SCREEN_FILE_EXTENSION)
    ? chosen
    : `${chosen}${SCREEN_FILE_EXTENSION}`;

  try {
    await writeScreenFile(file, bytes);
    current.setNotice(`Exported ${screenId} as a .screen file.`);
  } catch (error) {
    console.warn("[desk] the screen file could not be written", error);
    current.setNotice("The Screen could not be written there.");
  }
}

/**
 * Ask for one portable `.screen` file and import it as a new Screen.
 *
 * The file is validated before the store is touched. A refusal is the sentence the
 * package produced and leaves every Screen and the Home choice alone. A success opens
 * the imported Screen, or Home when the file was the writer's Home.
 */
async function importScreenFromFile(): Promise<void> {
  if (window === null || screenStore === null) return;
  const current = window;

  const selection = await dialog.showOpenDialog(current.window, {
    title: "Import a Screen",
    buttonLabel: "Import",
    properties: ["openFile"],
    filters: [{ name: "Suite screen", extensions: [SCREEN_FILE_EXTENSION.slice(1)] }],
  });
  if (selection.canceled) return;
  const file = selection.filePaths[0];
  if (file === undefined) return;
  await importScreenPath(file);
}

/**
 * Import one Screen file the picker or the OS chose.
 *
 * The path is not a trust signal: the envelope, version and shape are checked
 * before the store is touched, exactly as for the picker.
 */
async function importScreenPath(file: string): Promise<void> {
  if (window === null || screenStore === null) return;
  const current = window;

  let bytes: Uint8Array;
  try {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > SCREEN_FILE_MAX_BYTES) {
      current.setNotice("That file is too large to be a Suite screen file.");
      return;
    }
    bytes = new Uint8Array(await readFile(file));
  } catch {
    current.setNotice("The screen file could not be read.");
    return;
  }

  const imported = await screenStore.importScreen(bytes);
  if (!imported.ok) {
    current.setNotice(imported.message);
    return;
  }

  current.setNotice(
    imported.fromVersion < SUITE_SCREEN_VERSION
      ? `Imported ${imported.name} from Screen version ${imported.fromVersion} and updated it to this version.`
      : null,
  );
  await current.openScreen(imported.id);
}

/**
 * Ask for one archive, verify it, install it, and redraw the launcher.
 *
 * The picker is superapp chrome. A miniapp never gets a path, and this IPC is not in the
 * miniapp preload or `MINIAPP_IPC`. The dialog keeps the absolute path; only the bytes
 * cross into `installMiniappArchive`, and a refusal is a short notice.
 *
 * An archive is checked before anything is written, so an unknown publisher can
 * be shown with its fingerprint and added by the person who chose the file
 * (S2.1). A trusted archive is then shown with its publisher, id, version and
 * capabilities before the installer runs (S2.5).
 */
async function installMiniappFromFile(): Promise<void> {
  if (window === null) return;

  const selection = await dialog.showOpenDialog(window.window, {
    title: "Install a miniapp",
    buttonLabel: "Install",
    properties: ["openFile"],
    filters: [{ name: "Suite miniapp", extensions: ["suiteminiapp"] }],
  });
  if (selection.canceled) return;
  const file = selection.filePaths[0];
  if (file === undefined) return;
  await installMiniappFromPath(file);
}

/**
 * Install one archive the picker or a file association chose.
 *
 * The path never skips a check. The archive is read and verified before a
 * version directory exists, an unknown publisher is shown with its fingerprint,
 * and the person still confirms the install. A file association is a shortcut
 * to the picker, not to the installer.
 */
async function installMiniappFromPath(file: string): Promise<void> {
  if (window === null) return;

  let bytes: Uint8Array;
  try {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > MAX_INSTALL_BYTES) {
      window.setNotice("That file is too large to be a Suite miniapp.");
      return;
    }
    bytes = await readFile(file);
  } catch {
    window.setNotice("The miniapp file could not be read.");
    return;
  }
  if (bytes.byteLength > MAX_INSTALL_BYTES) {
    window.setNotice("That file is too large to be a Suite miniapp.");
    return;
  }

  const current = window;
  let check = await checkMiniappArchive(bytes, miniappTrustOptions());
  if (!check.ok && check.error.reason === "publisher" && check.manifest !== null) {
    const manifest = check.manifest;
    const key = manifest.publisher?.key;
    const fingerprint = check.error.fingerprint;
    if (key !== undefined && fingerprint !== null && !isKeyTrusted(key)) {
      const added = await offerUnknownPublisher(current, manifest, fingerprint);
      if (!added) {
        current.setNotice(installRefusal(check.error));
        return;
      }
      check = await checkMiniappArchive(bytes, miniappTrustOptions());
    }
  }
  if (!check.ok) {
    current.setNotice(installRefusal(check.error));
    return;
  }

  const summary = miniappInstallSummary(check.value.manifest, check.value.publisher);
  const updating = miniapps.some((miniapp) => miniapp.id === summary.id);
  if (!(await confirmInstall(current, summary, updating ? "update" : "install"))) {
    current.setNotice("The install was cancelled.");
    return;
  }

  try {
    const installed = await installMiniappArchive(
      bytes,
      join(dataRootFor(), "miniapps"),
      miniappTrustOptions(),
    );
    await recordInstallConsent(installed);
    await refreshMiniapps();
    publishMiniappData();
    const opened = shouldOpenAfterInstall(current.state().tabs, installed.id);
    if (opened) {
      await current.openMiniapp(installed.id).catch((error: unknown) => {
        console.warn(`[desk] could not open ${installed.id} after install`, error);
      });
    }
    current.setInstallNotice(installedNotice(installed, opened, updating ? "update" : "install"));
  } catch (error) {
    current.setNotice(installRefusal(error));
  }
}

/**
 * Record the install-time capabilities after a verified install.
 *
 * The confirmation showed the publisher, id, version and capability list, so an
 * `install`-tier capability is answered. First-use and token capabilities are
 * deliberately left unanswered; they are asked where they are used.
 */
async function recordInstallConsent(miniapp: InstalledMiniappInfo): Promise<void> {
  if (consentRecord === null) return;
  try {
    await consentRecord.recordInstall(installConsentInput(miniapp));
  } catch (error) {
    console.warn("[desk] the install consent could not be recorded", error);
  }
}

/** Open a small JSON trust file the person chose. Nothing is fetched. */
async function readPickedJson(
  current: ShellWindow,
  title: string,
  button: string,
): Promise<Uint8Array | null> {
  const selection = await dialog.showOpenDialog(current.window, {
    title,
    buttonLabel: button,
    properties: ["openFile"],
    filters: [{ name: "Suite trust file", extensions: ["json"] }],
  });
  if (selection.canceled) return null;
  const file = selection.filePaths[0];
  if (file === undefined) return null;

  try {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > MAX_ADVISORY_BYTES) {
      current.setNotice("That file is too large to be a Suite trust file.");
      return null;
    }
    return await readFile(file);
  } catch {
    current.setNotice("That file could not be read.");
    return null;
  }
}

/**
 * Rotate a publisher's key from a statement the person chose (S2.3).
 *
 * The statement is verified first and the new fingerprint is shown before
 * anything is written. Only the confirmation that follows that display applies
 * it. Installed versions are verified by the retired key, so they keep running;
 * the next update must be signed by the new key.
 */
async function rotatePublisherFromFile(): Promise<void> {
  if (window === null) return;
  const current = window;
  const bytes = await readPickedJson(current, "Rotate a publisher key", "Open statement");
  if (bytes === null) return;

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    current.setNotice("That file is not a rotation statement.");
    return;
  }
  const statement = parseRotationStatement(raw);
  if (statement === null || trustStore === null) {
    current.setNotice("That file is not a rotation statement.");
    return;
  }

  const check = await checkPublisherRotation(statement, trustStore.publishers);
  if (!check.ok) {
    current.setNotice(`The rotation was refused: ${check.message}`);
    return;
  }

  const answer = await dialog.showMessageBox(current.window, {
    type: "warning",
    title: "Rotate this publisher key?",
    message: `Publisher ${check.preview.publisherId} would move to a new key.`,
    detail: `New key fingerprint: ${check.preview.newFingerprint}\nCurrent key fingerprint: ${check.preview.previousFingerprint}\nSequence: ${check.preview.sequence}\n\nOnly confirm if this is the fingerprint the publisher gave you. Installed miniapps keep running.`,
    buttons: ["Cancel", "Rotate this key"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (answer.response !== 1) {
    current.setNotice("The rotation was cancelled.");
    return;
  }

  const applied = await applyPublisherRotation(trustRootFor(dataRootFor()), {
    statement,
    fingerprint: check.preview.newFingerprint,
  });
  if (!applied.ok) {
    current.setNotice(`The rotation was refused: ${applied.message}`);
    return;
  }

  trustStore = await openPublisherTrust(trustRootFor(dataRootFor())).catch(() => trustStore);
  await refreshMiniapps();
  publishMiniappData();
  current.setNotice(
    `Publisher ${applied.publisher.id} now trusts key fingerprint ${applied.publisher.fingerprint}. Installed miniapps keep running; the next update must use the new key.`,
  );
}

/**
 * Record a signed revocation advisory from a file (S2.4).
 *
 * The file is checked against the trust store before it is written. A recorded
 * advisory refuses a new install; it never closes a running miniapp.
 */
async function importRevocationFromFile(): Promise<void> {
  if (window === null) return;
  const current = window;
  const bytes = await readPickedJson(current, "Add a revocation advisory", "Open advisory");
  if (bytes === null) return;

  const result = await importRevocationAdvisory(trustRootFor(dataRootFor()), bytes, {
    publishers: trustStore?.publishers ?? [],
    allowPersonIssuer: true,
  });
  if (!result.ok) {
    current.setNotice(`The advisory was refused: ${result.message}`);
    return;
  }

  await reloadRevocations();
  await refreshMiniapps();
  publishMiniappData();
  current.setNotice(
    `Recorded a revocation for ${result.advisory.publisher} ${result.advisory.miniapp}. New installs are blocked; an installed copy keeps running.`,
  );
}

function isKeyTrusted(key: string): boolean {
  return trustStore !== null && isPublisherKeyTrusted(trustStore.publishers, key);
}

/**
 * Show the key a miniapp names and offer to add it.
 *
 * The person sees the fingerprint before the key exists in the store; only the
 * response that follows that display adds it. The manifest's claimed id is the
 * id the key gets, so a miniapp that claims the first-party id is refused by the
 * store rather than silently aliased to it.
 */
async function offerUnknownPublisher(
  current: ShellWindow,
  manifest: {
    readonly name: string;
    readonly version: string;
    readonly publisher?: { readonly id?: string; readonly key: string } | undefined;
  },
  fingerprint: string,
): Promise<boolean> {
  const key = manifest.publisher?.key;
  if (key === undefined || window === null) return false;
  const answer = await dialog.showMessageBox(current.window, {
    type: "warning",
    title: "Unknown publisher",
    message: `${manifest.name} ${manifest.version} is signed by a publisher this superapp does not trust.`,
    detail: `Publisher id: ${manifest.publisher?.id ?? "(none named)"}\nKey fingerprint: ${fingerprint}\n\nOnly add this key if you know who owns it.`,
    buttons: ["Cancel", "Trust this publisher"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (answer.response !== 1) return false;

  const requested = manifest.publisher?.id;
  const result = await addTrustedPublisher(trustRootFor(dataRootFor()), {
    key,
    fingerprint,
    ...(requested === undefined ? {} : { id: requested }),
  }).catch((error: unknown) => {
    console.warn("[desk] the publisher key could not be added", error);
    return null;
  });
  if (result === null || !result.ok) {
    current.setNotice(
      result === null
        ? "The publisher key could not be added."
        : `The publisher was not added: ${result.message}`,
    );
    return false;
  }
  trustStore = await openPublisherTrust(trustRootFor(dataRootFor())).catch(() => trustStore);
  return true;
}

/** What the chrome asked the installer to do. */
type InstallAction = "install" | "update" | "reinstall";

/** The four facts S2.5 requires, before the installer writes anything. */
async function confirmInstall(
  current: ShellWindow,
  summary: MiniappInstallSummary,
  action: InstallAction,
): Promise<boolean> {
  const answer = await dialog.showMessageBox(current.window, {
    type: "info",
    title: `${action === "install" ? "Install" : action === "update" ? "Update" : "Reinstall"} this miniapp?`,
    message: describeMiniappInstall(summary, action),
    detail: `Publisher id: ${summary.publisher.id}\nKey fingerprint: ${summary.publisher.fingerprint}\nMiniapp id: ${summary.id}\nVersion: ${summary.version}\nCapabilities: ${summary.capabilities.length === 0 ? "none" : summary.capabilities.join(", ")}`,
    buttons: [
      "Cancel",
      action === "install" ? "Install" : action === "update" ? "Update" : "Reinstall",
    ],
    defaultId: 1,
    cancelId: 0,
    noLink: true,
  });
  return answer.response === 1;
}

/**
 * The result of a verified install, as structured data.
 *
 * The renderer composes the toast sentence from this; the publisher, key and capability
 * list stay in the pre-install confirmation and the app's record, never in the transient
 * line. `kept` is the reinstall fact; older versions are a record row.
 */
function installedNotice(
  installed: InstalledMiniappInfo,
  opened: boolean,
  action: InstallAction,
): MiniappInstallNotice {
  return {
    kind: action,
    id: installed.id,
    name: installed.name,
    version: installed.version,
    opened,
    kept: action === "reinstall",
    at: Date.now(),
  };
}

function installRefusal(error: unknown): string {
  if (error instanceof InstalledMiniappError) return `The miniapp was refused: ${error.message}`;
  console.warn("[desk] miniapp install failed", error);
  return "The miniapp could not be installed.";
}

/**
 * Install one trusted archive the catalogue listed.
 *
 * The entry is looked up again by id and version, and `installCatalogueMiniapp`
 * re-reads and re-verifies the bytes. A stale or swapped file is refused by the
 * same rules as the file picker. An update is just a newer version directory;
 * the older one stays until the person removes it from the launcher. The card
 * already showed the publisher fingerprint and capabilities; the confirmation
 * repeats them at the moment of install (S2.5).
 */
async function installMiniappFromCatalogue(
  id: string,
  version: string,
  onProgress: InstallProgressSink = () => {},
): Promise<void> {
  if (window === null) return;

  const entry = catalogue.find(
    (candidate) => candidate.id === id && candidate.version === version && candidate.trusted,
  );
  if (entry === undefined) {
    window.setNotice(`No trusted ${id} ${version} is in the catalogue.`);
    return;
  }
  if (entry.publisher === null) {
    window.setNotice(`No publisher was resolved for ${id} ${version}.`);
    return;
  }

  const current = window;
  const summary: MiniappInstallSummary = {
    id: entry.id,
    name: entry.name,
    version: entry.version,
    capabilities: entry.capabilities,
    publisher: entry.publisher,
  };
  const previous = miniapps.find((miniapp) => miniapp.id === id) ?? null;
  const action = catalogueActionFor(id, version, previous);
  if (!(await confirmInstall(current, summary, action))) {
    onProgress(null);
    current.setNotice("The install was cancelled.");
    return;
  }

  try {
    const installed = await installCatalogueMiniapp(
      entry,
      join(dataRootFor(), "miniapps"),
      miniappTrustOptions(),
      { replace: action === "reinstall" },
      onProgress,
    );
    await recordInstallConsent(installed);
    await refreshMiniapps();
    publishMiniappData();

    const opened = shouldOpenAfterInstall(current.state().tabs, installed.id);
    if (opened) {
      await current.openMiniapp(installed.id).catch((error: unknown) => {
        console.warn(`[desk] could not open ${installed.id} after install`, error);
      });
    }
    current.setInstallNotice(installedNotice(installed, opened, action));
  } catch (error) {
    current.setNotice(installRefusal(error));
  }
}

/**
 * Install one catalogue app from the first-run wizard.
 *
 * The wizard's explicit selection is the consent: the person saw the catalogue cards and chose
 * the app, so the superapp verifies and installs without a second per-app dialog. The archive is
 * still re-read and re-verified by the installer, and only a trusted catalogue entry is named.
 */
async function installFirstRunMiniapp(
  id: string,
  version: string,
  onProgress: InstallProgressSink = () => {},
): Promise<FirstRunInstallResult> {
  const entry = reviewedCatalogueRow(catalogue, id, version);
  if (entry === undefined) {
    return { ok: false, detail: `No trusted ${id} ${version} is in the catalogue.` };
  }
  if (entry.publisher === null) {
    return { ok: false, detail: `No publisher was resolved for ${id} ${version}.` };
  }
  const previous = miniapps.find((miniapp) => miniapp.id === id) ?? null;
  if (previous !== null && previous.version === entry.version) {
    return { ok: true, detail: "Already installed" };
  }
  const action = catalogueActionFor(id, entry.version, previous);
  try {
    const installed = await installCatalogueMiniapp(
      entry,
      join(dataRootFor(), "miniapps"),
      miniappTrustOptions(),
      { replace: action === "reinstall" },
      onProgress,
    );
    // The review showed the catalogue's capability list and publisher key. A file
    // swapped between the scan and this read may declare more or be signed by
    // another trusted key, so remove it rather than record consent for a review
    // nobody saw.
    const changed = reviewedArchiveChange(entry, installed);
    if (changed !== null) {
      const removed = await uninstallMiniappVersion(
        join(dataRootFor(), "miniapps"),
        installed.id,
        installed.version,
      )
        .then(() => true)
        .catch(() => false);
      await refreshMiniapps();
      publishMiniappData();
      const label = changed === "capabilities" ? "capabilities" : "publisher key";
      return {
        ok: false,
        detail: removed
          ? `The archive's ${label} changed after the review; it was removed.`
          : `The archive's ${label} changed after the review and could not be removed. Remove it from the catalogue.`,
      };
    }
    await recordInstallConsent(installed);
    await refreshMiniapps();
    publishMiniappData();
    return { ok: true, detail: "Installed" };
  } catch (error) {
    return { ok: false, detail: installRefusal(error) };
  }
}

/** Record that the person finished the first-run wizard and show the chrome. */
async function completeFirstRun(): Promise<void> {
  await completeOnboarding(dataRootFor());
  // The wizard covers the chrome, so Home can be opened behind it; the completion paint
  // then reveals an empty Home instead of the launcher in the same frame.
  await window?.openHome().catch(() => undefined);
  window?.setFirstRun(false);
  firstRun = false;
}

/**
 * Decide what a catalogue install means for the current installs.
 *
 * A version already on disk is a reinstall and replaces it. A newer version
 * beside the active one is an update; an older or absent one is an install.
 * Document and file roots are untouched by every one of them.
 */
function catalogueActionFor(
  id: string,
  version: string,
  active: MiniappInfo | null,
): InstallAction {
  if (installedVersions.some((entry) => entry.id === id && entry.version === version)) {
    return "reinstall";
  }
  if (active === null) return "install";
  try {
    return compareMiniappVersions(version, active.version) > 0 ? "update" : "install";
  } catch {
    return "install";
  }
}

/**
 * Remove one installed version.
 *
 * If the removed version is the one open tabs are running, those tabs close
 * first; the notice says how many. An older version left behind by an update is
 * removed without touching the tabs running the new one. Documents and files
 * live outside the miniapp root and are never part of this operation.
 */
async function uninstallMiniappVersionFrom(id: string, version: string): Promise<void> {
  if (window === null) return;

  const plan = planUninstall(window.state().tabs, id);
  if (plan.closeTabs.length > 0) {
    await window.closeTabs(plan.closeTabs);
  }

  try {
    await uninstallMiniappVersion(join(dataRootFor(), "miniapps"), id, version);
  } catch (error) {
    window.setNotice(
      error instanceof InstalledMiniappError
        ? `The miniapp version was not removed: ${error.message}`
        : "The miniapp version could not be removed.",
    );
    // A failed removal may still have changed the disk; re-read rather than keep
    // a stale list. The tabs are already closed, which is safe either way.
    await refreshMiniapps();
    publishMiniappData();
    return;
  }

  await refreshMiniapps();
  // A miniapp id with no version left is removed, so its consent goes too. An
  // older version kept after an update still holds the record it was granted.
  if (!installedVersions.some((entry) => entry.id === id)) {
    await consentService()
      .clearForMiniapp(id)
      .catch((error: unknown) => {
        console.warn("[desk] the consent record could not be cleared for a removed miniapp", error);
      });
  }
  publishMiniappData();
  const closed =
    plan.closeTabs.length > 0
      ? ` ${plan.closeTabs.length} open tab${plan.closeTabs.length === 1 ? "" : "s"} closed first.`
      : "";
  window.setNotice(
    `${id} ${version} was removed. Its documents and files were left in place.${closed}`,
  );
}

/** The wall clock. The scheduler is tested with a fake one in `reminders.test.ts`. */
const reminderClock: ReminderClock = {
  now: () => Date.now(),
  setTimer: (at, fire) => {
    const timer = setTimeout(fire, Math.max(0, at - Date.now()));
    return { cancel: () => clearTimeout(timer) };
  },
};

/**
 * The notification token's remembered answer, without opening a dialog.
 *
 * `prompt` means unanswered or past the token's thirty days; the scheduler asks
 * through the one consent surface. A denial is returned and shown, never
 * re-asked by the miniapp.
 */
function reminderPermissionFor(miniappId: string): ReminderPermission {
  if (!Notification.isSupported()) return "unsupported";
  const miniapp = miniapps.find((candidate) => candidate.id === miniappId);
  if (miniapp === undefined) return "denied";
  const state = consentService().state(consentRequestFor(miniapp, "notifications"));
  if (state === "granted") return "granted";
  if (state === "denied") return "denied";
  return "prompt";
}

async function ensureReminderConsent(miniappId: string): Promise<ReminderPermission> {
  if (!Notification.isSupported()) return "unsupported";
  const miniapp = miniapps.find((candidate) => candidate.id === miniappId);
  if (miniapp === undefined) return "denied";
  return (await ensureMiniappConsent(miniapp, "notifications")) ? "granted" : "denied";
}

/**
 * Start the superapp scheduler.
 *
 * It reads only the queue. A denied or unsupported permission is a sentence on
 * Home and a refusal on the miniapp's card, not a silently lost reminder; the rows
 * stay queued until the person asks again from that card.
 */
function startReminderScheduler(): void {
  const queue = reminderQueue;
  if (queue === null) return;

  const delivery = createReminderDelivery(reminderPlatform(), {
    onRoute: (row) => {
      window?.focus();
      handleDeepLink(row.deepLink);
    },
    onFailed: (row, message) => {
      console.warn(`[desk] the reminder “${row.title}” could not be shown: ${message}`);
      window?.setReminderStatus(`“${row.title}” could not be shown.`);
    },
  });

  reminderScheduler = new ReminderScheduler({
    queue,
    clock: reminderClock,
    delivery,
    consent: {
      state: reminderPermissionFor,
      ensure: ensureReminderConsent,
    },
    onPermission: (permission) => {
      window?.setReminderStatus(reminderSentence(permission));
      publishMiniappData();
    },
    onFailed: (row, error) => {
      console.warn(`[desk] the reminder “${row.title}” failed`, error);
      window?.setReminderStatus(`“${row.title}” could not be shown.`);
    },
  });

  void reminderScheduler.start().catch((error: unknown) => {
    console.warn("[desk] the reminder scheduler did not start", error);
  });
}

/**
 * The Electron platform.
 *
 * Electron's main-process `Notification` has no permission probe. The consent
 * question lives in the scheduler's surface, not here; this half only creates
 * and shows a row. A system with no notification channel answers `unsupported`.
 */
function reminderPlatform(): ReminderPlatform {
  return {
    isSupported: () => Notification.isSupported(),
    create: (row) => {
      const icon = packagedIconPath();
      const notification = new Notification({
        title: row.title,
        ...(row.body.length > 0 ? { body: row.body } : {}),
        ...(icon === null ? {} : { icon }),
        urgency: "normal",
      });
      return {
        onClick: (listener) => {
          notification.on("click", listener);
        },
        onFailed: (listener) => {
          notification.on("failed", (_event, error) => listener(error));
        },
        show: () => notification.show(),
      };
    },
  };
}

function reminderSentence(permission: ReminderPermission): string | null {
  if (permission === "denied") {
    return "Reminders are off: Suite is not allowed to show notifications.";
  }
  if (permission === "unsupported") {
    return "Reminders are not available on this system.";
  }
  return null;
}

/**
 * Refresh one miniapp's rows from its declared projection.
 *
 * Called on save and on open, and nowhere else: a background refresh would be
 * the miniapp running by another name. A transport failure keeps the last good
 * rows; a projection that returns an invalid row removes them, because the superapp
 * will not schedule a row it cannot trust.
 */
async function refreshMiniappReminders(sender: MiniappSender, documentId: string): Promise<void> {
  const queue = reminderQueue;
  if (queue === null || !miniappAllows(sender.miniapp, "notifications")) return;

  let declaration: MiniappDocument | null = null;
  try {
    declaration = findDocument(sender.miniapp.documents ?? [], documentId);
  } catch {
    return;
  }
  if (declaration.projection === undefined) return;

  let projected: Uint8Array;
  try {
    projected = await new DocumentMigrations(documentsFor(sender)).project(
      { containerId: sender.containerId, miniappId: sender.miniappId },
      sender.miniapp.documents ?? [],
      documentId,
      new RendererProjectionRunner(sender),
    );
  } catch (error) {
    console.warn(`[desk] ${sender.miniappId} did not project its reminders`, error);
    return;
  }

  let rows: readonly ProjectedReminder[];
  try {
    rows = parseProjectedReminders(decodeProjection(projected), sender.miniappId);
  } catch (error) {
    console.warn(`[desk] ${sender.miniappId} projected an invalid reminder row`, error);
    await queue.removeMiniapp(sender.miniappId);
    await reminderScheduler?.refresh();
    return;
  }

  await queue.replaceMiniapp(sender.miniappId, rows, Date.now());
  await reminderScheduler?.refresh();
}

/** Drop rows for miniapps that are gone, or that no longer declare notifications. */
async function pruneReminders(): Promise<void> {
  const queue = reminderQueue;
  if (queue === null) return;
  const allowed = new Set(
    miniapps
      .filter((miniapp) => miniapp.capabilities.includes("notifications"))
      .map((miniapp) => miniapp.id),
  );
  await queue.prune(allowed);
  await reminderScheduler?.refresh();
}

function decodeProjection(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error("the projection did not return JSON");
  }
}

function onChrome<T>(channel: string, handler: (...args: unknown[]) => T): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event.senderFrame?.url, [CHROME_ORIGIN])) return undefined;
    return handler(...args);
  });
}

/**
 * A chrome handler that also receives the page that asked.
 *
 * The install channels use it to send stage updates back to exactly that renderer and no
 * other window: the surrounding content is not broadcast, and a second window's card
 * never borrows another install's progress.
 */
function onChromeFrom<T>(
  channel: string,
  handler: (sender: WebContents, ...args: unknown[]) => T,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event.senderFrame?.url, [CHROME_ORIGIN])) return undefined;
    return handler(event.sender, ...args);
  });
}

/** A progress callback scoped to one miniapp and one requesting renderer. */
type InstallProgressSink = (progress: MiniappInstallProgress | null) => void;

function installProgressFor(
  sender: WebContents,
  miniappId: string,
  version: string,
): InstallProgressSink {
  return (progress) => {
    const update: MiniappInstallProgressUpdate = { miniappId, version, progress };
    if (!sender.isDestroyed()) sender.send(CHROME_INSTALL_PROGRESS, update);
    // Settings keeps the overlay open while it installs; it draws the same library,
    // so the visible surface receives the same stage.
    window?.installProgress(update, sender);
  };
}

/**
 * The overlay page's own channels.
 *
 * The overlay shares the chrome's origin, so origin trust alone would let either page
 * call the other's handlers. The path check keeps the overlay's action and close calls
 * to the overlay document.
 */
function onOverlay<T>(channel: string, handler: (...args: unknown[]) => T): void {
  ipcMain.handle(channel, (event, ...args) => {
    const url = event.senderFrame?.url ?? "";
    if (!isTrustedSender(url, [CHROME_ORIGIN])) return undefined;
    if (!url.includes("/overlay.html")) return undefined;
    return handler(...args);
  });
}

function onMiniapp<T>(
  channel: string,
  handler: (sender: MiniappSender, ...args: unknown[]) => T,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    const sender = miniappSender(event.sender.id);
    if (sender === undefined) return undefined;
    if (
      !isTrustedSender(event.senderFrame?.url, [
        miniappOrigin(sender.miniappId, sender.containerId),
      ])
    ) {
      return undefined;
    }
    return handler(sender, ...args);
  });
}

/**
 * The store and scope for a sender that declared `files`.
 *
 * Throwing here is the capability answer: a miniapp without the capability gets a
 * rejected call, not a silent empty result that looks like a real file.
 */
function filesFor(sender: MiniappSender): { scope: FilesScope; service: MiniappFilesService } {
  const scope = filesScope(sender);
  if (scope === null) throw new Error("the files capability is not enabled for this miniapp");
  if (files === null) throw new Error("the files service is not ready");
  return { scope, service: files };
}

function externalService(): ExternalFilesService {
  if (externalFiles === null) throw new Error("the external files service is not ready");
  return externalFiles;
}

function requirePath(value: unknown): string {
  if (typeof value !== "string") throw new Error("invalid path");
  return value;
}

function requireBytes(value: unknown): Uint8Array {
  if (!(value instanceof Uint8Array)) throw new Error("file contents must be bytes");
  return value;
}

function readOptions(value: unknown): FileReadOptions {
  if (typeof value !== "object" || value === null) return {};
  const maxBytes = (value as { maxBytes?: unknown }).maxBytes;
  if (maxBytes === undefined) return {};
  if (typeof maxBytes !== "number" || !Number.isFinite(maxBytes) || maxBytes < 0) {
    throw new Error("invalid read options");
  }
  return { maxBytes };
}

function writeOptions(value: unknown): FileWriteOptions {
  const options: { atomic?: boolean; expectedMtimeMs?: number } = {};
  if (typeof value !== "object" || value === null) return options;

  const record = value as { atomic?: unknown; expectedMtimeMs?: unknown };
  if (record.atomic !== undefined) {
    if (typeof record.atomic !== "boolean") throw new Error("invalid write options");
    options.atomic = record.atomic;
  }
  if (record.expectedMtimeMs !== undefined) {
    if (typeof record.expectedMtimeMs !== "number" || !Number.isFinite(record.expectedMtimeMs)) {
      throw new Error("invalid write options");
    }
    options.expectedMtimeMs = record.expectedMtimeMs;
  }
  return options;
}

function removeOptions(value: unknown): FileRemoveOptions {
  const options: { recursive?: boolean } = {};
  if (typeof value !== "object" || value === null) return options;

  const recursive = (value as { recursive?: unknown }).recursive;
  if (recursive !== undefined) {
    if (typeof recursive !== "boolean") throw new Error("invalid remove options");
    options.recursive = recursive;
  }
  return options;
}
