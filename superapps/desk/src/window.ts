import { join } from "node:path";
import { SUITE_PUBLISHER_ID } from "@suite/miniapp";
import type {
  MenuSlotAction,
  MenuSlots,
  MiniappInstallProgressUpdate,
} from "@suite/miniapp/contracts";
import {
  isWidgetRegistryId,
  MAX_SCREEN_PLACEMENTS,
  screenPlacementCount,
} from "@suite/miniapp/screens";
import { originKey } from "@suite/superapp-runtime/electron";
import type { MiniappInstallNotice } from "@suite/ui/chrome";
import {
  app,
  BaseWindow,
  Menu,
  type MenuItemConstructorOptions,
  session,
  shell,
  type WebContents,
  WebContentsView,
} from "electron";
import { clearCommandEntries } from "./commandInvocation.js";
import { DEFAULT_CONTAINER_ID } from "./container.js";
import { LAUNCHER_CONTEXT, parseSuiteLink } from "./deepLink.js";
import { navigationReleasesLocks } from "./files.js";
import {
  isWidgetSize,
  preferredWidgetSize,
  screenView,
  shellSurface,
  shellWidgetRegistry,
} from "./home.js";
import { registerMiniappProtocol } from "./miniappProtocol.js";
import {
  externalLinkFor,
  type MiniappInfo,
  miniappOrigin,
  miniappPartition,
  tabViewTarget,
} from "./miniapps.js";
import { clearProjectionEntries } from "./reminderProjections.js";
import type { ScreenSet } from "./screens.js";
import { clearMiniappSender, setMiniappSender } from "./senders.js";
import {
  type CatalogueEntry,
  CHROME_INSTALL_PROGRESS,
  CHROME_ORIGIN,
  CHROME_OVERLAY_ACTION,
  CHROME_OVERLAY_CLOSED,
  CHROME_PICK,
  CHROME_SETTINGS,
  CHROME_STATE,
  type InstalledVersionView,
  isOverlayDescriptor,
  MINIAPP_EVENT,
  MINIAPP_IPC,
  type MiniappLaunchContext,
  type MiniappShellTab,
  OVERLAY_IPC,
  type OverlayAction,
  type OverlayClosedMessage,
  type OverlayDescriptor,
  overlayActionKeepsOpen,
  type PickerData,
  type PickerMiniappView,
  type RelayView,
  type ScreenView,
  type ShellState,
  type ThemeView,
} from "./shared.js";
import type { SpaceState, SpaceStore } from "./spaces.js";
import { paintThemeSurface, themeOptions } from "./theme.js";

/**
 * What a miniapp calls one of its documents.
 *
 * A miniapp may declare several formats; the first one that names itself supplies the word, because
 * a list row can only carry one. A miniapp that names none keeps the neutral "document".
 */
function miniappNoun(
  miniapp: MiniappInfo,
): { readonly singular: string; readonly plural: string } | null {
  for (const document of miniapp.documents ?? []) {
    if (document.name !== undefined) {
      return { singular: document.name.singular, plural: document.name.plural };
    }
  }
  return null;
}

/** The chrome's own height: the shared menu bar's 44px. The chrome page uses the same number. */
export const TAB_BAR_HEIGHT = 44;

/** The superapp state the one visibility rule reads. */
export interface MiniappViewVisibilityState {
  readonly activeTabId: string | null;
  /** A chrome bar popover that can reach below the bar is drawn over the page. */
  readonly popoverOpen: boolean;
  /** The first-run wizard owns the window; no miniapp is drawn behind it. */
  readonly firstRun: boolean;
}

/**
 * Whether one tab's miniapp view may be drawn.
 *
 * A miniapp view is a native layer above the chrome page, and the bar's menus and the new-tab
 * picker are HTML inside that page. While a popover is up the active miniapp has to step aside
 * or it cuts the menu off mid-row. A Screen tab, no tab and the first-run wizard have no
 * miniapp view of their own, so only the active tab is ever visible.
 */
function viewVisible(tabId: string, state: MiniappViewVisibilityState): boolean {
  return !state.firstRun && !state.popoverOpen && tabId === state.activeTabId;
}

/**
 * Show the active miniapp view and hide the rest, or hide them all for a popover.
 *
 * This is the only place the superapp decides a miniapp view's visibility, so every close route
 * comes back through the same answer: a menu that closed, a tab switch, a Screen, the
 * wizard, or the window itself losing focus.
 */
export function applyViewVisibility(
  views: ReadonlyMap<string, Pick<WebContentsView, "setVisible">>,
  state: MiniappViewVisibilityState,
): void {
  for (const [tabId, view] of views) view.setVisible(viewVisible(tabId, state));
}

/**
 * The message the chrome gets when the overlay closes.
 *
 * It names the surface, the trigger to focus and, on a choice, the action to run after
 * focus has moved. Pure so the close contract is proved without an Electron window.
 */
export function overlayClosedMessage(
  descriptor: Pick<OverlayDescriptor, "kind" | "trigger">,
  reason: OverlayClosedMessage["reason"],
  action: OverlayAction | null,
): OverlayClosedMessage {
  return { kind: descriptor.kind, trigger: descriptor.trigger, reason, action };
}

const configuredPartitions = new Set<string>();

/**
 * One OS window: a full-window chrome view with miniapp views laid over its content
 * area. Closing a tab destroys its view; switching a tab only hides it, so a
 * half-typed note survives a trip through the launcher.
 */
export class ShellWindow {
  readonly window: BaseWindow;
  readonly #chrome: WebContentsView;
  /**
   * The superapp's transparent overlay: one view above every miniapp, hidden when idle.
   *
   * It is created with the window and again after its renderer crashes. A bar surface
   * opens it with a descriptor; while it is up it owns focus and input, so a miniapp is
   * never focusable underneath it.
   */
  #overlay: WebContentsView;
  #overlayAttached = false;
  #overlayReady = false;
  #overlayOpen = false;
  #overlayDescriptor: OverlayDescriptor | null = null;
  #overlayThemeKey: string | undefined;
  #overlayRecreating = false;
  /** The overlay page has failed to load; an open stays hidden rather than becoming a scrim. */
  #overlayFailed = false;
  /** The overlay page loaded, so the chrome may ask it to draw a bar surface. */
  #overlayAvailable = false;
  #miniapps: readonly MiniappInfo[];
  #catalogue: readonly CatalogueEntry[];
  #catalogueSource: string;
  #installedVersions: readonly InstalledVersionView[];
  readonly #spaces: SpaceStore;
  readonly #screens: ScreenSet;
  #screenManagerNote: string | null = null;
  readonly #containerId: string;
  readonly #onViewClosed: ((tabId: string) => void) | undefined;
  readonly #views = new Map<string, WebContentsView>();
  /**
   * The stylesheet each miniapp view currently has inserted.
   *
   * `insertCSS` is additive, so a repaint removes the previous sheet after the new one is in
   * place. A view that loaded after the change starts with no key and simply gains the
   * current theme.
   */
  readonly #themeKeys = new Map<string, string>();
  /**
   * What each tab was opened with. It is stored here, keyed by the tab the main
   * process derived from the sender, so a miniapp never parses a launch out of a URL
   * or names another tab. A deep link updates the entry before the tab activates.
   */
  readonly #launchContexts = new Map<string, MiniappLaunchContext>();
  /** The document each miniapp tab was opened on, so the picker leaves it out of Recents. */
  readonly #tabDocuments = new Map<
    string,
    { readonly miniappId: string; readonly documentId: string }
  >();
  /**
   * The bar material each miniapp published, keyed by tab.
   *
   * Kept per tab rather than as one value so switching tabs restores each miniapp's own bar
   * immediately, without waiting for the miniapp to render and publish again. Cleared with the
   * tab, so a closed miniapp cannot leave its title behind on the next one.
   */
  readonly #miniappMenus = new Map<string, MenuSlots>();
  readonly #listDocuments: (
    miniappId: string,
  ) => Promise<readonly { readonly id: string; readonly name: string }[]>;
  readonly #recentRows: () => readonly {
    readonly miniappId: string;
    readonly documentId: string;
    readonly openedAt: number;
  }[];
  #theme: ThemeView;
  #firstRun: boolean;
  #notice: string | null = null;
  #installNotice: MiniappInstallNotice | null = null;
  #reminderStatus: string | null = null;
  #relay: RelayView = {
    state: "off",
    on: false,
    address: null,
    fingerprint: null,
    code: null,
    consoleUrl: null,
    restartCount: 0,
    lastError: null,
  };
  #closed = false;
  /**
   * How tall the chrome actually is right now.
   *
   * The superapp bar is one row on a Screen and two when a miniapp has material to show, and each
   * row follows the density scale. The renderer measures the bar and reports the number, so
   * miniapp views sit under whatever the bar really occupies instead of a fixed 44px.
   */
  #chromeHeight = TAB_BAR_HEIGHT;
  /**
   * A chrome bar popover is up.
   *
   * The bar's menus and the new-tab picker are HTML in the chrome page; a miniapp view is a
   * layer above that page. While this is true the active miniapp view is hidden, not the tab:
   * its web contents stay alive, so closing the menu restores the same scroll and focus.
   */
  #popoverOpen = false;

  constructor(options: {
    readonly miniapps: readonly MiniappInfo[];
    readonly catalogue?: readonly CatalogueEntry[];
    readonly catalogueSource?: string;
    readonly installedVersions?: readonly InstalledVersionView[];
    readonly spaces: SpaceStore;
    readonly screens: ScreenSet;
    readonly theme: ThemeView;
    readonly firstRun?: boolean;
    readonly relay?: RelayView;
    readonly containerId?: string;
    /** The miniapp's documents, read from the store on each picker open. */
    readonly listDocuments?: (
      miniappId: string,
    ) => Promise<readonly { readonly id: string; readonly name: string }[]>;
    /** The superapp's own recent rows, so the picker can order documents. */
    readonly recentRows?: () => readonly {
      readonly miniappId: string;
      readonly documentId: string;
      readonly openedAt: number;
    }[];
    readonly onViewClosed?: (tabId: string) => void;
    readonly onClosed?: () => void;
  }) {
    this.#miniapps = options.miniapps;
    this.#catalogue = options.catalogue ?? [];
    this.#catalogueSource = options.catalogueSource ?? "";
    this.#installedVersions = options.installedVersions ?? [];
    this.#spaces = options.spaces;
    this.#screens = options.screens;
    this.#containerId = options.containerId ?? DEFAULT_CONTAINER_ID;
    this.#listDocuments = options.listDocuments ?? (async () => []);
    this.#recentRows = options.recentRows ?? (() => []);
    this.#onViewClosed = options.onViewClosed;
    this.#theme = options.theme;
    this.#firstRun = options.firstRun ?? false;
    this.#relay = options.relay ?? this.#relay;
    const canvas = options.theme.values["--canvas"] ?? "#1b1917";

    this.window = new BaseWindow({
      width: 1280,
      height: 820,
      minWidth: 760,
      minHeight: 520,
      show: false,
      title: "Suite Desk",
      backgroundColor: canvas,
      // The bar is the visible menu; the template stays installed so its accelerators
      // (⌘W, ⌘K, ⌘S) keep working. Planner and Budget already hide the native band.
      autoHideMenuBar: true,
    });

    this.#chrome = new WebContentsView({
      webPreferences: {
        preload: join(app.getAppPath(), "dist", "preload", "chrome.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: false,
      },
    });
    this.#chrome.setBackgroundColor(canvas);
    this.window.contentView.addChildView(this.#chrome);
    this.window.on("resize", () => this.#layout());
    // Losing the window is a close route for every bar popover; the page closes its own
    // menus on the same event, and this is the superapp-side guarantee that the miniapp returns.
    this.window.on("blur", () => {
      this.setPopoverOpen(false);
      this.#finishOverlay("blur", null);
    });
    this.window.on("closed", () => {
      this.#close();
      options.onClosed?.();
    });

    this.#chrome.webContents.setWindowOpenHandler(({ url }) => {
      this.openExternal(url);
      return { action: "deny" };
    });
    this.#chrome.webContents.on("will-navigate", (event, url) => {
      if (originKey(url) !== originKey(CHROME_ORIGIN)) event.preventDefault();
    });
    // A reload of the chrome page drops every popover with it, so nothing will send the
    // close that restores the miniapp. Treat the page's own navigation as that close.
    this.#chrome.webContents.on("did-start-navigation", (details) => {
      if (!details.isMainFrame || details.isSameDocument) return;
      this.setPopoverOpen(false);
    });
    this.#chrome.webContents.on("render-process-gone", () => {
      // The page that owned the popover is gone; bring the active miniapp back rather than
      // leaving an empty content area with no menu to close. An overlay whose trigger
      // page is gone has nowhere to return focus, so it closes too.
      this.setPopoverOpen(false);
      this.#finishOverlay("superapp", null);
    });
    this.#chrome.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame) return;
      console.error(`[desk] the chrome page failed to load ${url}: ${description} (${code})`);
      // A hidden window with a live process is worse than an empty one: the
      // person can at least close it and see the log.
      this.window.show();
    });

    this.#overlay = this.#createOverlay();
    this.#layout();
    void this.#chrome.webContents.loadURL(`${CHROME_ORIGIN}/index.html`).catch((error: unknown) => {
      console.error("[desk] the chrome page failed to load", error);
    });
    this.#chrome.webContents.once("did-finish-load", () => {
      this.#layout();
      this.window.show();
      // A restored space document can name an active tab. The tab strip draws it, but
      // the miniapp view only exists after it is activated; do that once the chrome
      // can receive the state it produces.
      const active = this.#spaces.state().activeTabId;
      if (active === null) this.broadcast();
      else {
        void this.activateTab(active).catch((error: unknown) => {
          console.warn("[desk] could not restore the active tab", error);
          this.broadcast();
        });
      }
    });
  }

  state(): ShellState {
    const spaceState = this.#spaces.state();
    return {
      tabs: spaceState.tabs,
      activeTabId: spaceState.activeTabId,
      surface: shellSurface(spaceState),
      firstRun: this.#firstRun,
      screens: this.#screenViews(spaceState),
      screenList: this.#screens.summaries().map((screen) => ({
        id: screen.id,
        name: screen.name,
        home: screen.id === this.#screens.homeId,
        open: spaceState.tabs.some((tab) => tab.kind === "screen" && tab.screenId === screen.id),
        readable: screen.readable,
      })),
      homeScreenId: this.#screens.homeId,
      screenManagerNote: this.#screenManagerNote,
      miniapps: this.#miniapps.map((miniapp) => ({
        id: miniapp.id,
        name: miniapp.name,
        version: miniapp.version,
        description: miniapp.description,
        entry: miniapp.entry,
        capabilities: miniapp.capabilities,
        source: miniapp.source,
        publisher: miniapp.publisher,
        consent: miniapp.consent ?? [],
      })),
      catalogue: this.#catalogue,
      catalogueSource: this.#catalogueSource,
      installedVersions: this.#installedVersions,
      theme: this.#theme,
      themeChoices: themeOptions().map((theme) => ({ id: theme.id, name: theme.name })),
      notice: this.#notice,
      installNotice: this.#installNotice,
      reminderStatus: this.#reminderStatus,
      relay: this.#relay,
      overlayAvailable: this.#overlayAvailable,
      miniappMenu:
        spaceState.activeTabId === null
          ? null
          : (this.#miniappMenus.get(spaceState.activeTabId) ?? null),
    };
  }

  /**
   * One view per screen tab the space document names.
   *
   * A tab whose Screen is no longer on this device stays in the strip and draws an
   * unavailable placeholder instead of silently becoming a miniapp.
   */
  #screenViews(spaceState: SpaceState): readonly ScreenView[] {
    const registry = shellWidgetRegistry(this.#miniapps);
    const width = this.window.getContentBounds().width;
    const views: ScreenView[] = [];
    const seen = new Set<string>();

    for (const tab of spaceState.tabs) {
      if (tab.kind !== "screen" || seen.has(tab.screenId)) continue;
      seen.add(tab.screenId);
      const screen = this.#screens.screen(tab.screenId);
      if (screen !== null) {
        views.push(
          screenView(screen, this.#miniapps, registry, width, this.#screens.keys(tab.screenId)),
        );
        continue;
      }
      views.push({
        id: tab.screenId,
        name: tab.title,
        available: false,
        narrow: false,
        widgets: [],
        choices: [],
        placements: 0,
        placementLimit: MAX_SCREEN_PLACEMENTS,
      });
    }

    return views;
  }

  broadcast(): void {
    if (this.#closed) return;
    const state = this.state();
    this.#chrome.webContents.send(CHROME_STATE, state);
    const active = state.tabs.find((tab) => tab.id === state.activeTabId);
    this.window.setTitle(active === undefined ? "Suite Desk" : `${active.title} — Suite Desk`);
  }

  async openMiniapp(
    miniappId: string,
    launch: MiniappLaunchContext = LAUNCHER_CONTEXT,
  ): Promise<void> {
    const miniapp = this.#miniapps.find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) {
      this.#notice = `No miniapp named ${miniappId} is installed.`;
      this.broadcast();
      return;
    }

    // A document miniapp is never opened on its own start page: the superapp owns the picker.
    // An ordinary open is the most recent document, then any document, then a new one.
    if (launch.kind === "launcher" && (miniapp.documents?.length ?? 0) > 0) {
      const recent = this.#recentRows()
        .filter((row) => row.miniappId === miniappId)
        .sort((left, right) => right.openedAt - left.openedAt)[0];
      if (recent !== undefined) {
        await this.openDocument(miniappId, recent.documentId);
        return;
      }
      const documents = await this.#listDocuments(miniappId).catch(() => []);
      const first = documents[0];
      if (first !== undefined) {
        await this.openDocument(miniappId, first.id);
        return;
      }
      await this.newDocument(miniappId);
      return;
    }

    await this.#openMiniappTab(miniapp, launch, miniapp.name);
  }

  /**
   * Open one of a miniapp's documents in its own tab.
   *
   * A document already showing is focused instead of duplicated. The title is the document's own
   * name, because that is what the person chose in the picker.
   */
  async openDocument(miniappId: string, documentId: string): Promise<void> {
    const miniapp = this.#miniapps.find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) {
      this.#notice = `No miniapp named ${miniappId} is installed.`;
      this.broadcast();
      return;
    }
    const open = [...this.#tabDocuments.entries()].find(
      ([, document]) => document.miniappId === miniappId && document.documentId === documentId,
    );
    if (open !== undefined) {
      await this.activateTab(open[0]);
      return;
    }
    const title = await this.#documentTitle(miniappId, documentId);
    await this.#openMiniappTab(miniapp, { kind: "document", documentId }, title, {
      miniappId,
      documentId,
    });
  }

  /** The picker already listed the name; read it again rather than showing a file id. */
  async #documentTitle(miniappId: string, documentId: string): Promise<string> {
    try {
      const documents = await this.#listDocuments(miniappId);
      return documents.find((document) => document.id === documentId)?.name ?? documentId;
    } catch {
      return documentId;
    }
  }

  /** Ask a miniapp to make a document and open it. The tab is named before the miniapp answers. */
  async newDocument(miniappId: string): Promise<void> {
    const miniapp = this.#miniapps.find((candidate) => candidate.id === miniappId);
    if (miniapp === undefined) {
      this.#notice = `No miniapp named ${miniappId} is installed.`;
      this.broadcast();
      return;
    }
    const noun = miniappNoun(miniapp)?.singular ?? "document";
    await this.#openMiniappTab(miniapp, { kind: "create" }, `New ${noun}`);
  }

  /** The picker's data: miniapps, their documents, Screens and what already has a tab. */
  async picker(): Promise<PickerData> {
    const recents = new Map<string, number>();
    for (const row of this.#recentRows()) {
      recents.set(`${row.miniappId}\u0000${row.documentId}`, row.openedAt);
    }

    const miniapps: PickerMiniappView[] = [];
    for (const miniapp of this.#miniapps) {
      const declared = miniapp.documents ?? [];
      let documents: PickerData["miniapps"][number]["documents"] = null;
      if (declared.length > 0) {
        try {
          documents = (await this.#listDocuments(miniapp.id)).map((document) => ({
            id: document.id,
            name: document.name,
            openedAt: recents.get(`${miniapp.id}\u0000${document.id}`) ?? null,
          }));
        } catch {
          // An unreadable list is an empty one; the miniapp can still be opened.
          documents = [];
        }
      }
      miniapps.push({
        id: miniapp.id,
        name: miniapp.name,
        description: miniapp.description ?? null,
        noun: miniappNoun(miniapp),
        documents,
        unavailable: false,
      });
    }

    return {
      miniapps,
      screens: this.#screens.summaries().map((screen) => ({ id: screen.id, name: screen.name })),
      openDocuments: [...this.#tabDocuments.values()],
    };
  }

  async #openMiniappTab(
    miniapp: MiniappInfo,
    launch: MiniappLaunchContext,
    title: string,
    document?: { readonly miniappId: string; readonly documentId: string },
  ): Promise<void> {
    const tab = await this.#spaces.openTab({
      kind: "miniapp",
      miniappId: miniapp.id,
      title,
      entry: miniapp.entry,
    });
    this.#launchContexts.set(tab.id, launch);
    if (document !== undefined) this.#tabDocuments.set(tab.id, document);
    this.#notice = null;
    await this.activateTab(tab.id);
  }

  /**
   * Route a `suite://` link to its installed miniapp.
   *
   * The link never installs or updates. An unknown or malformed link returns to
   * the launcher so the refusal sentence is visible. An already-open tab for the
   * miniapp is focused and receives the new context; otherwise a tab opens with the
   * context stored before its view is created.
   */
  async openDeepLink(link: string): Promise<void> {
    const parsed = parseSuiteLink(link, this.#miniapps);
    if (!parsed.ok) {
      this.#notice = parsed.message;
      // Home is where a superapp sentence is visible; the launcher is no longer a second
      // copy of the miniapp grid.
      await this.openHome().catch(() => undefined);
      this.broadcast();
      return;
    }

    const { miniapp, launch } = parsed.value;
    const open = this.#spaces
      .state()
      .tabs.find((tab) => tab.kind === "miniapp" && tab.miniappId === miniapp.id);
    if (open !== undefined) {
      this.#launchContexts.set(open.id, launch);
      this.#notice = null;
      await this.activateTab(open.id);
      const view = this.#views.get(open.id);
      if (view !== undefined && !view.webContents.isDestroyed()) {
        view.webContents.send(MINIAPP_EVENT.deepLink, parsed.value.url);
      }
      return;
    }

    const tab = await this.#spaces.openTab({
      kind: "miniapp",
      miniappId: miniapp.id,
      title: miniapp.name,
      entry: miniapp.entry,
    });
    this.#launchContexts.set(tab.id, launch);
    this.#notice = null;
    await this.activateTab(tab.id);
  }

  /** The launch context for a tab the main process derived from the sender. */
  launchFor(tabId: string): MiniappLaunchContext {
    return this.#launchContexts.get(tabId) ?? LAUNCHER_CONTEXT;
  }

  async activateTab(tabId: string | null): Promise<void> {
    // A tab change is a different surface; a bar overlay belongs to the one that opened it.
    this.#finishOverlay("superapp", null);
    await this.#spaces.activateTab(tabId);
    const state = this.#spaces.state();
    const tab = tabId === null ? undefined : state.tabs.find((entry) => entry.id === tabId);
    if (tab === undefined) {
      this.#syncViewVisibility();
      this.#chrome.webContents.focus();
      this.broadcast();
      return;
    }

    // The wizard is the only surface until the superapp records completion. Keeping a restored
    // miniapp view hidden means an upgrade cannot show a miniapp over setup with no tab strip to
    // leave it. Completion activates the tab that is current again.
    if (this.#firstRun) {
      this.#syncViewVisibility();
      this.#chrome.webContents.focus();
      this.broadcast();
      return;
    }

    // A screen tab is superapp chrome, not a miniapp view. The chrome page draws the
    // composition in the same content area; hiding every miniapp view is what makes it
    // visible, because a miniapp view is layered over that area.
    if (tab.kind === "screen") {
      this.#syncViewVisibility();
      this.#chrome.webContents.focus();
      this.broadcast();
      return;
    }

    let view: WebContentsView;
    try {
      view = this.#viewFor(tab);
    } catch (error) {
      this.#notice = error instanceof Error ? error.message : String(error);
      // The tab stays in the strip for the person to close; Home is where the
      // sentence can be read, and it is the superapp's own surface rather than a second
      // copy of the launcher.
      await this.openHome().catch(() => undefined);
      this.broadcast();
      return;
    }

    this.#syncViewVisibility();
    this.#layout();
    view.webContents.focus();
    this.broadcast();
  }

  async closeTab(tabId: string): Promise<void> {
    const next = await this.#spaces.closeTab(tabId);
    this.#launchContexts.delete(tabId);
    this.#tabDocuments.delete(tabId);
    this.#miniappMenus.delete(tabId);
    const view = this.#views.get(tabId);
    if (view !== undefined) {
      this.#views.delete(tabId);
      this.window.contentView.removeChildView(view);
      if (!view.webContents.isDestroyed()) {
        clearMiniappSender(view.webContents.id);
        clearProjectionEntries(view.webContents.id);
        clearCommandEntries(view.webContents.id);
        // A page's `beforeunload` may cancel `window.close`, leaving a token
        // owned by a tab that is no longer open. Closing without waiting
        // destroys the contents, so `destroyed` and the lock release run.
        view.webContents.close({ waitForBeforeUnload: false });
      }
    }
    await this.activateTab(next);
  }

  /** Close several tabs, in the order the caller chose, before an uninstall. */
  async closeTabs(tabIds: readonly string[]): Promise<void> {
    for (const tabId of tabIds) {
      await this.closeTab(tabId);
    }
  }

  /**
   * Close every open miniapp view before a reset.
   *
   * This does not activate another tab: `activateTab` finishes the overlay, and
   * an overlay Settings surface must stay open so a failed reset can show its
   * sentence. Closing the web contents releases the tab's file locks and stops a
   * late write from racing the wipe. The chrome keeps its tabs; activating one
   * again builds a view from whatever data root is in place.
   */
  closeAllMiniappViews(): void {
    for (const [tabId, view] of [...this.#views]) {
      this.#views.delete(tabId);
      this.#launchContexts.delete(tabId);
      this.#tabDocuments.delete(tabId);
      this.#miniappMenus.delete(tabId);
      this.window.contentView.removeChildView(view);
      if (!view.webContents.isDestroyed()) {
        clearMiniappSender(view.webContents.id);
        clearProjectionEntries(view.webContents.id);
        clearCommandEntries(view.webContents.id);
        view.webContents.close({ waitForBeforeUnload: false });
      }
    }
    this.#syncViewVisibility();
  }

  async newTab(): Promise<void> {
    this.pick();
  }

  /** Ask the chrome to show the new-tab picker; the picker owns the rest. */
  pick(): void {
    if (this.#closed) return;
    this.#chrome.webContents.send(CHROME_PICK);
  }

  /**
   * Show one bar surface in the transparent overlay.
   *
   * The view is raised above every miniapp, laid over the whole content area and made
   * visible only now. A descriptor that another surface already replaced simply redraws:
   * the overlay renderer renders exactly one surface at a time, so there is no stack to
   * unwind.
   */
  openOverlay(descriptor: OverlayDescriptor): void {
    if (this.#closed || !isOverlayDescriptor(descriptor)) return;
    if (this.#overlay.webContents.isDestroyed()) return;
    // A page that failed to load would be an invisible scrim over the miniapp. Keep the
    // view hidden and say so; the miniapp stays usable instead of losing input to nothing.
    if (this.#overlayFailed) {
      this.#notice = "A menu could not open: the overlay page failed to load.";
      this.broadcast();
      return;
    }
    this.#overlayDescriptor = descriptor;
    this.#overlayOpen = true;
    this.#layout();
    this.#raiseOverlay();
    this.#overlay.setVisible(true);
    if (this.#overlayReady) this.#overlay.webContents.send(OVERLAY_IPC.show, descriptor);
    this.#overlay.webContents.focus();
  }

  /** Close the overlay from the superapp side, for instance when the active tab changes. */
  closeOverlay(reason: OverlayClosedMessage["reason"] = "superapp"): void {
    this.#finishOverlay(reason, null);
  }

  /**
   * A row in the overlay was chosen.
   *
   * A final choice closes the surface first and then reaches the chrome on its close
   * message. A change that belongs to the surface still being used — a section, a theme,
   * a relay control — reaches the same chrome handler on the overlay-action channel and
   * stays open. The chrome holds the descriptor and its callbacks, so the main process
   * never has to know what a miniapp's own control id means.
   */
  overlayChose(action: OverlayAction): void {
    if (overlayActionKeepsOpen(action)) {
      if (this.#closed || !this.#overlayOpen || this.#chrome.webContents.isDestroyed()) return;
      this.#chrome.webContents.send(CHROME_OVERLAY_ACTION, action);
      return;
    }
    this.#finishOverlay("action", action);
  }

  /**
   * Forward one install stage to the open overlay.
   *
   * Settings keeps the overlay open for an install, but the chrome owns the handler and
   * is the requesting renderer. The overlay draws the same library, so it needs the same
   * stage while it is the visible surface. A closed overlay or the sender itself is not
   * sent a second copy.
   */
  installProgress(update: MiniappInstallProgressUpdate, source: WebContents): void {
    if (!this.#overlayOpen || this.#overlay.webContents.isDestroyed()) return;
    if (this.#overlay.webContents.id === source.id) return;
    this.#overlay.webContents.send(CHROME_INSTALL_PROGRESS, update);
  }

  /**
   * Hide the overlay and tell the chrome where focus belongs.
   *
   * The chrome page owns the trigger element, so the close message names it and the page
   * focuses it. The miniapp is never hidden for this route, which is the point of the view.
   */
  #finishOverlay(reason: OverlayClosedMessage["reason"], action: OverlayAction | null): void {
    const descriptor = this.#overlayDescriptor;
    if (!this.#overlayOpen || descriptor === null) return;
    this.#overlayOpen = false;
    this.#overlayDescriptor = null;
    if (!this.#overlay.webContents.isDestroyed()) {
      if (this.#overlayReady) this.#overlay.webContents.send(OVERLAY_IPC.hide);
      this.#overlay.setVisible(false);
    }
    if (this.#closed || this.#chrome.webContents.isDestroyed()) return;
    this.#chrome.webContents.focus();
    this.#chrome.webContents.send(
      CHROME_OVERLAY_CLOSED,
      overlayClosedMessage(descriptor, reason, action),
    );
  }

  /** Build the overlay view. Hidden, transparent and raised once the window has a layer. */
  #createOverlay(): WebContentsView {
    this.#overlayFailed = false;
    this.#overlayAvailable = false;
    const view = new WebContentsView({
      webPreferences: {
        preload: join(app.getAppPath(), "dist", "preload", "overlay.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: false,
      },
    });
    // A WebContentsView paints its own background by default. Transparent is what lets
    // the miniapp show through everywhere the surface and its scrim are not drawn.
    view.setBackgroundColor("#00000000");
    view.setVisible(false);
    view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    view.webContents.on("will-navigate", (event, url) => {
      if (originKey(url) !== originKey(CHROME_ORIGIN)) event.preventDefault();
    });
    view.webContents.on("did-finish-load", () => {
      this.#overlayReady = true;
      this.#overlayFailed = false;
      this.#overlayAvailable = true;
      this.broadcast();
      this.#paintOverlayTheme();
      if (!this.#overlayOpen || this.#overlayDescriptor === null) return;
      view.webContents.send(OVERLAY_IPC.show, this.#overlayDescriptor);
      view.setVisible(true);
      view.webContents.focus();
    });
    view.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame) return;
      console.error(`[desk] the overlay page failed to load ${url}: ${description} (${code})`);
      this.#overlayLoadFailed();
    });
    view.webContents.on("render-process-gone", () => {
      // The page that drew the surface is gone. Close it rather than leaving an
      // invisible input owner, then build a fresh one for the next open.
      this.#recreateOverlay();
    });
    void view.webContents.loadURL(`${CHROME_ORIGIN}/overlay.html`).catch((error: unknown) => {
      console.error("[desk] the overlay page failed to load", error);
    });
    return view;
  }

  /** Put the overlay back after its renderer crashed. The next open paints it again. */
  #recreateOverlay(): void {
    if (this.#closed || this.#overlayRecreating) return;
    this.#overlayRecreating = true;
    try {
      this.#finishOverlay("superapp", null);
      const previous = this.#overlay;
      if (this.#overlayAttached) {
        this.window.contentView.removeChildView(previous);
        this.#overlayAttached = false;
      }
      if (!previous.webContents.isDestroyed()) {
        previous.webContents.close({ waitForBeforeUnload: false });
      }
      this.#overlayReady = false;
      this.#overlayThemeKey = undefined;
      this.#overlay = this.#createOverlay();
      this.#raiseOverlay();
      this.#layout();
    } finally {
      this.#overlayRecreating = false;
    }
  }

  #attachOverlay(): void {
    if (this.#overlayAttached) return;
    this.window.contentView.addChildView(this.#overlay);
    this.#overlayAttached = true;
  }

  /**
   * Put the overlay back on top after a miniapp view was appended.
   *
   * Child views have no z-index, so adding a miniapp puts it above the overlay. Removing and
   * re-adding the same view is the only reorder Electron offers; the view keeps its page.
   */
  #raiseOverlay(): void {
    if (!this.#overlayAttached) {
      this.#attachOverlay();
      return;
    }
    this.window.contentView.removeChildView(this.#overlay);
    this.window.contentView.addChildView(this.#overlay);
  }

  #paintOverlayTheme(): void {
    if (this.#overlay.webContents.isDestroyed()) return;
    void paintThemeSurface(this.#overlay.webContents, this.#theme, this.#overlayThemeKey)
      .then((key) => {
        this.#overlayThemeKey = key;
      })
      .catch(() => undefined);
  }

  /**
   * The overlay page did not load.
   *
   * Its fallback is to stay hidden: an open is closed (so any surface already asked for
   * gets its trigger back) and later opens are refused with a superapp notice. The miniapp keeps
   * input; a blank view never becomes a scrim that eats clicks and then does nothing.
   */
  #overlayLoadFailed(): void {
    this.#overlayReady = false;
    this.#overlayFailed = true;
    this.#overlayAvailable = false;
    this.#finishOverlay("superapp", null);
    if (!this.#overlay.webContents.isDestroyed()) this.#overlay.setVisible(false);
    this.#notice = "A menu could not open: the overlay page failed to load.";
    if (!this.#closed && !this.#chrome.webContents.isDestroyed()) {
      this.#chrome.webContents.focus();
    }
    this.broadcast();
  }

  /** Open the Home screen tab, or activate the one already showing it. */
  async openHome(): Promise<void> {
    await this.openScreen(this.#screens.homeId);
  }

  /** Open one Screen tab, or activate the tab already showing it. */
  async openScreen(screenId: string): Promise<void> {
    const screen = this.#screens.screen(screenId);
    if (screen === null) {
      this.#notice = "That Screen is no longer here.";
      this.broadcast();
      return;
    }
    const open = this.#spaces
      .state()
      .tabs.find((tab) => tab.kind === "screen" && tab.screenId === screen.id);
    if (open !== undefined) {
      await this.activateTab(open.id);
      return;
    }

    const tab = await this.#spaces.openTab({
      kind: "screen",
      screenId: screen.id,
      title: screen.name,
    });
    await this.activateTab(tab.id);
  }

  /** The Screen the active tab draws, if the active tab is a Screen. */
  #activeScreenStore() {
    const active = this.#spaces
      .state()
      .tabs.find((tab) => tab.id === this.#spaces.state().activeTabId);
    if (active === undefined || active.kind !== "screen") return null;
    return this.#screens.store(active.screenId);
  }

  /**
   * Add one placement to the active Screen. The registry decides its first size, and
   * a duplicate id is refused by the document, which says so in the notice.
   */
  async addScreenWidget(registryId: string): Promise<boolean> {
    if (!isWidgetRegistryId(registryId)) return false;
    const store = this.#activeScreenStore();
    if (store === null) return false;
    if (screenPlacementCount(store.state().widgets) >= MAX_SCREEN_PLACEMENTS) {
      this.#notice = `Home has ${MAX_SCREEN_PLACEMENTS} widgets, the most a Screen holds. Remove one to add another.`;
      this.broadcast();
      return false;
    }
    const registry = shellWidgetRegistry(this.#miniapps);
    const added = await store.add({
      registryId,
      size: preferredWidgetSize(registryId, registry),
    });
    this.#notice = added ? null : `${registryId} is already on this Screen.`;
    this.broadcast();
    return added;
  }

  async removeScreenWidget(registryId: string): Promise<boolean> {
    if (!isPlacementKey(registryId)) return false;
    const changed = (await this.#activeScreenStore()?.remove(registryId)) ?? false;
    this.#notice = changed ? null : "That tile cannot be removed.";
    this.broadcast();
    return changed;
  }

  async moveScreenWidget(registryId: string, direction: string): Promise<boolean> {
    if (!isPlacementKey(registryId)) return false;
    if (direction !== "earlier" && direction !== "later") return false;
    const changed = (await this.#activeScreenStore()?.moveBy(registryId, direction)) ?? false;
    this.#notice = changed ? null : "No room to move there.";
    this.broadcast();
    return changed;
  }

  async resizeScreenWidget(registryId: string, size: string): Promise<boolean> {
    if (!isPlacementKey(registryId)) return false;
    if (!isWidgetSize(size)) return false;
    const changed = (await this.#activeScreenStore()?.resize(registryId, size)) ?? false;
    this.#notice = changed ? null : "That tile cannot be resized there.";
    this.broadcast();
    return changed;
  }

  /** Move a placement to a cell on the Screen's four-cell grid. */
  async placeScreenWidget(registryId: string, x: number, y: number): Promise<boolean> {
    if (!isPlacementKey(registryId)) return false;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return false;
    const changed = (await this.#activeScreenStore()?.place(registryId, x, y)) ?? false;
    this.#notice = changed ? null : "That tile cannot move there.";
    this.broadcast();
    return changed;
  }

  /** Move one placement to a one-column insertion point. */
  async reorderScreenWidget(registryId: string, beforeRegistryId: string | null): Promise<boolean> {
    if (!isPlacementKey(registryId)) return false;
    if (beforeRegistryId !== null && !isPlacementKey(beforeRegistryId)) return false;
    const changed =
      (await this.#activeScreenStore()?.reorder(registryId, beforeRegistryId)) ?? false;
    this.#notice = changed ? null : "That tile cannot move there.";
    this.broadcast();
    return changed;
  }

  /** Undo the last placement change on the active Screen. */
  async undoScreenWidget(): Promise<boolean> {
    const changed = (await this.#activeScreenStore()?.undo()) ?? false;
    this.#notice = changed ? null : "There is nothing to undo.";
    this.broadcast();
    return changed;
  }

  /** Create a Screen, then show it in a tab. */
  async createScreen(name: string): Promise<void> {
    this.#screenManagerNote = null;
    const id = await this.#screens.create(name);
    await this.openScreen(id);
    this.broadcast();
  }

  async renameScreen(screenId: string, name: string): Promise<void> {
    const renamed = await this.#screens.rename(screenId, name);
    this.#screenManagerNote = renamed ? null : "That Screen is no longer here.";
    await this.#retitleScreenTab(screenId);
    this.broadcast();
  }

  async duplicateScreen(screenId: string): Promise<void> {
    this.#screenManagerNote = null;
    const copy = await this.#screens.duplicate(screenId);
    if (copy === null) {
      this.#screenManagerNote = "That Screen is no longer here.";
      this.broadcast();
      return;
    }
    await this.openScreen(copy);
    this.broadcast();
  }

  async deleteScreen(screenId: string, replacementId: string | null): Promise<void> {
    const removal = await this.#screens.remove(screenId, replacementId);
    if (!removal.ok) {
      this.#screenManagerNote = removal.message;
      this.broadcast();
      return;
    }

    this.#screenManagerNote = null;
    for (const tab of this.#spaces.state().tabs) {
      if (tab.kind === "screen" && tab.screenId === screenId) {
        await this.#spaces.closeTab(tab.id);
      }
    }
    await this.openHome();
    this.broadcast();
  }

  async setHomeScreen(screenId: string): Promise<void> {
    const changed = await this.#screens.setHome(screenId);
    this.#screenManagerNote = changed ? null : "That Screen is no longer here.";
    if (changed) {
      const screen = this.#screens.screen(screenId);
      if (screen !== null) await this.#retitleScreenTab(screenId);
    }
    this.broadcast();
  }

  /**
   * The context menu for one tab.
   *
   * A Screen tab can become Home; a miniapp tab can reload. Both close, and Close is the menu's
   * last item so the destructive choice is not where a hurried click lands first.
   */
  showTabMenu(tabId: string): void {
    const tab = this.#spaces.state().tabs.find((entry) => entry.id === tabId);
    if (tab === undefined) return;
    const items: MenuItemConstructorOptions[] = [];

    if (tab.kind === "screen") {
      const isHome = tab.screenId === this.#screens.homeId;
      items.push({
        label: isHome ? "This is Home" : "Set as Home",
        enabled: !isHome,
        click: () => {
          void this.setHomeScreen(tab.screenId);
        },
      });
    } else {
      items.push({
        label: "Reload Tab",
        click: () => {
          this.reloadTab(tab.id);
        },
      });
    }

    items.push(
      {
        label: "Settings…",
        click: () => {
          this.openSettings(tab.kind === "screen" ? "home" : "appearance");
        },
      },
      { type: "separator" },
      {
        label: "Close Tab",
        accelerator: process.platform === "darwin" ? "Cmd+W" : "Ctrl+W",
        click: () => {
          void this.closeTab(tab.id);
        },
      },
    );

    Menu.buildFromTemplate(items).popup({ window: this.window });
  }

  /** Ask the chrome to draw Settings; the page owns the surface and its section. */
  openSettings(section?: "appearance" | "home" | "miniapps"): void {
    if (this.#closed) return;
    this.#chrome.webContents.send(CHROME_SETTINGS, section ?? null);
  }

  /** Keep a renamed Screen's tab title in step with its document. */
  async #retitleScreenTab(screenId: string): Promise<void> {
    const screen = this.#screens.screen(screenId);
    if (screen === null) return;
    for (const tab of this.#spaces.state().tabs) {
      if (tab.kind === "screen" && tab.screenId === screenId) {
        await this.#spaces.setTitle(tab.id, screen.name);
      }
    }
  }

  reloadTab(tabId: string): void {
    // Reload is a command for the miniapp, so the miniapp has to be the layer in front first.
    // A bar menu is already gone by the time its row or a native item is chosen; this is
    // the superapp-side guarantee for a command that needs the view it is reloading.
    this.setPopoverOpen(false);
    this.#views.get(tabId)?.webContents.reload();
  }

  async setTabTitle(tabId: string, title: string): Promise<void> {
    await this.#spaces.setTitle(tabId, title);
    this.broadcast();
  }

  /**
   * Hold the bar material one miniapp published.
   *
   * The value was validated at the IPC boundary; this records it against the tab the
   * sender was mapped to and repaints the chrome. Only the active tab's slots reach the
   * bar, so a background miniapp publishing does not move the bar.
   */
  setMiniappMenu(tabId: string, slots: MenuSlots): void {
    this.#miniappMenus.set(tabId, slots);
    this.broadcast();
  }

  /**
   * Send a press on the bar back to the miniapp that published the control.
   *
   * The superapp never interprets the id, so it stays the miniapp's own word for its own
   * behaviour. A view that is gone, or a miniapp that published nothing, simply gets nothing:
   * a stale press is not an error worth a notice.
   */
  miniappMenuAction(tabId: string, action: MenuSlotAction): void {
    const view = this.#views.get(tabId);
    if (view === undefined || view.webContents.isDestroyed()) return;
    view.webContents.send(MINIAPP_IPC.menuAction, action);
  }

  setTheme(theme: ThemeView): void {
    this.#theme = theme;
    const canvas = theme.values["--canvas"] ?? "#1b1917";
    this.window.setBackgroundColor(canvas);
    this.#chrome.setBackgroundColor(canvas);
    for (const view of this.#views.values()) view.setBackgroundColor(canvas);
    this.broadcast();
    // A theme is superapp state, so every open miniapp moves with it instead of waiting for a
    // reload. The chrome is repainted by the broadcast above.
    for (const [tabId, view] of this.#views) this.#paintMiniappTheme(tabId, view);
    // The overlay keeps a transparent background; only its tokens and attributes move.
    this.#paintOverlayTheme();
  }

  setFirstRun(firstRun: boolean): void {
    if (this.#firstRun === firstRun) return;
    this.#firstRun = firstRun;
    if (!firstRun) {
      // Completion may have opened Home behind the wizard, or a restored/deep-linked miniapp may
      // still be the active tab. Activating it now is what paints a view for the first time.
      const active = this.#spaces.state().activeTabId;
      if (active !== null) {
        void this.activateTab(active).catch((error: unknown) => {
          console.warn("[desk] could not activate the tab after first run", error);
          // The onboarding write already succeeded; reveal the chrome even if the saved
          // tab cannot be painted, rather than leaving the wizard up with no way forward.
          this.broadcast();
        });
        return;
      }
    }
    this.broadcast();
  }

  /**
   * Paint the superapp's resolved tokens onto one miniapp view.
   *
   * Two halves: the stylesheet carries the values and `color-scheme`, and a constant script
   * carries the attributes a stylesheet may key off. Neither reads anything from the miniapp,
   * and both are replaced rather than appended on the next change.
   */
  #paintMiniappTheme(tabId: string, view: WebContentsView): void {
    if (view.webContents.isDestroyed()) return;
    void paintThemeSurface(view.webContents, this.#theme, this.#themeKeys.get(tabId))
      .then((key) => this.#themeKeys.set(tabId, key))
      .catch(() => undefined);
  }

  /** Replace the launcher's data without rebuilding the window. */
  setMiniappData(
    miniapps: readonly MiniappInfo[],
    catalogue: readonly CatalogueEntry[] = this.#catalogue,
    installedVersions: readonly InstalledVersionView[] = this.#installedVersions,
    catalogueSource: string = this.#catalogueSource,
  ): void {
    this.#miniapps = miniapps;
    this.#catalogue = catalogue;
    this.#installedVersions = installedVersions;
    this.#catalogueSource = catalogueSource;
    this.broadcast();
  }

  /** Show a superapp-owned message, such as the result of an install. */
  setNotice(message: string | null): void {
    this.#notice = message;
    this.broadcast();
  }

  /** Show the result of a verified install as the superapp toast. */
  setInstallNotice(notice: MiniappInstallNotice | null): void {
    this.#installNotice = notice;
    // A successful install replaces whatever the previous refusal left on the page.
    if (notice !== null) this.#notice = null;
    this.broadcast();
  }

  /** Show the reminder permission state, or clear it on Home. */
  setReminderStatus(message: string | null): void {
    if (this.#reminderStatus === message) return;
    this.#reminderStatus = message;
    this.broadcast();
  }

  /** Replace the relay state the chrome draws. */
  setRelayStatus(relay: RelayView): void {
    this.#relay = relay;
    this.broadcast();
  }

  openExternal(url: string): void {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
      void shell.openExternal(parsed.toString()).catch(() => undefined);
    } catch {
      // A malformed URL is not something to hand to the OS.
    }
  }

  /**
   * Show a file the superapp owns in the platform file manager.
   *
   * The path is resolved by the document store in the main process; no miniapp ever
   * sees it. The window is superapp chrome, so the action is the superapp's.
   */
  revealFile(path: string): void {
    shell.showItemInFolder(path);
  }

  focus(): void {
    if (this.#closed) return;
    if (this.window.isMinimized()) this.window.restore();
    this.window.show();
    this.window.focus();
  }

  #viewFor(tab: MiniappShellTab): WebContentsView {
    const existing = this.#views.get(tab.id);
    if (existing !== undefined) return existing;

    const target = tabViewTarget(this.#miniapps, tab, this.#containerId);
    if (target === null) throw new Error(`miniapp ${tab.miniappId} is no longer installed`);
    const { miniapp } = target;

    configureMiniappSession(miniapp, this.#containerId);
    const view = new WebContentsView({
      webPreferences: {
        preload: join(app.getAppPath(), "dist", "preload", "miniapp.cjs"),
        session: session.fromPartition(
          miniappPartition(
            miniapp.id,
            this.#containerId,
            miniapp.publisher?.id ?? SUITE_PUBLISHER_ID,
          ),
        ),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: true,
      },
    });
    const webContentsId = view.webContents.id;
    view.setBackgroundColor(this.#theme.values["--canvas"] ?? "#1b1917");
    this.window.contentView.addChildView(view);
    // A new child is appended above the overlay. Put the overlay back on top before the
    // next surface opens; doing it here keeps the order true for the window's lifetime.
    this.#raiseOverlay();
    this.#views.set(tab.id, view);
    setMiniappSender(webContentsId, {
      containerId: this.#containerId,
      miniappId: miniapp.id,
      tabId: tab.id,
      miniapp,
      webContentsId,
      webContents: view.webContents,
    });

    view.webContents.setWindowOpenHandler(({ url }) => {
      const link = externalLinkFor(miniapp, url);
      if (link !== null) this.openExternal(link);
      return { action: "deny" };
    });
    view.webContents.on("will-navigate", (event, url) => {
      if (originKey(url) !== originKey(miniappOrigin(miniapp.id, this.#containerId))) {
        event.preventDefault();
      }
    });
    view.webContents.on("will-attach-webview", (event) => {
      event.preventDefault();
    });
    view.webContents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame) return;
      this.#notice = `${miniapp.name} failed to load ${url}: ${description} (${code}).`;
      this.broadcast();
    });
    view.webContents.on("did-finish-load", () => {
      // Theme tokens are superapp-provided. A miniapp may style itself from them, but it does not
      // ship a copy of the palette and it cannot choose a different one.
      this.#paintMiniappTheme(tab.id, view);
      if (this.#notice?.startsWith(miniapp.name) === true) {
        this.#notice = null;
        this.broadcast();
      }
    });
    view.webContents.on("did-start-navigation", (details) => {
      // A reload or a same-origin navigation replaces the document that held
      // the tab's locks. Same-document navigation keeps that page alive.
      if (!navigationReleasesLocks(details.isMainFrame, details.isSameDocument)) return;
      // The bar's material belonged to the document that is being replaced. Dropping it
      // now means the bar shows the superapp's own zones until the new page publishes, rather
      // than keeping the previous page's controls live over a page they cannot reach.
      this.#miniappMenus.delete(tab.id);
      this.#onViewClosed?.(tab.id);
    });
    view.webContents.on("render-process-gone", (_event, details) => {
      // The page that held the tokens is gone even though the view may reload.
      this.#onViewClosed?.(tab.id);
      this.#notice = `${miniapp.name} stopped: ${details.reason}.`;
      this.broadcast();
    });
    view.webContents.once("destroyed", () => {
      clearMiniappSender(webContentsId);
      clearProjectionEntries(webContentsId);
      clearCommandEntries(webContentsId);
      this.#themeKeys.delete(tab.id);
      // Locks are owned by the tab id. A destroyed view cannot release its own
      // writer, so the superapp does it here.
      this.#onViewClosed?.(tab.id);
    });

    void view.webContents.loadURL(target.url).catch((error: unknown) => {
      this.#notice = `${miniapp.name} failed to load: ${error instanceof Error ? error.message : String(error)}`;
      this.broadcast();
    });
    return view;
  }

  #layout(): void {
    if (this.#closed) return;
    const { width, height } = this.window.getContentBounds();
    this.#chrome.setBounds({ x: 0, y: 0, width, height });
    const contentHeight = Math.max(0, height - this.#chromeHeight);
    for (const view of this.#views.values()) {
      view.setBounds({ x: 0, y: this.#chromeHeight, width, height: contentHeight });
    }
    // The overlay covers the whole content area, so its scrim receives a click anywhere
    // and its anchored surface can sit below a bar trigger with the same coordinates the
    // chrome reported. It is hidden whenever it is idle, so input never reaches it then.
    if (this.#overlay !== undefined) this.#overlay.setBounds({ x: 0, y: 0, width, height });
  }

  /**
   * Report the chrome's measured height.
   *
   * The bar is one row on a Screen and two when the active miniapp published material, and
   * the rows follow density, so the main process cannot assume 44px. The chrome page is
   * trusted superapp code; the value is still clamped to a sane band.
   */
  setChromeHeight(height: number): void {
    if (!Number.isFinite(height)) return;
    const next = Math.min(Math.max(Math.round(height), 0), 240);
    if (next === this.#chromeHeight) return;
    this.#chromeHeight = next;
    this.#layout();
  }

  /**
   * A chrome bar popover that can reach below the bar is up, or has closed.
   *
   * The bar's menus and the new-tab picker are HTML in this page, and a miniapp view is a
   * native layer above it. Hiding the view is what lets them draw past the bar; the tab and
   * its web contents stay untouched, so the miniapp keeps its scroll and focus when restored.
   */
  setPopoverOpen(open: boolean): void {
    if (this.#popoverOpen === open) return;
    this.#popoverOpen = open;
    this.#syncViewVisibility();
  }

  /** One answer for every view after a tab change, the wizard, a Screen or a popover. */
  #syncViewVisibility(): void {
    applyViewVisibility(this.#views, {
      activeTabId: this.#spaces.state().activeTabId,
      popoverOpen: this.#popoverOpen,
      firstRun: this.#firstRun,
    });
  }

  #close(): void {
    if (this.#closed) return;
    this.#closed = true;
    for (const view of this.#views.values()) {
      if (!view.webContents.isDestroyed()) {
        clearMiniappSender(view.webContents.id);
        clearProjectionEntries(view.webContents.id);
        clearCommandEntries(view.webContents.id);
        view.webContents.close({ waitForBeforeUnload: false });
      }
    }
    this.#views.clear();
    if (!this.#overlay.webContents.isDestroyed()) {
      this.#overlay.webContents.close({ waitForBeforeUnload: false });
    }
    if (!this.#chrome.webContents.isDestroyed()) {
      this.#chrome.webContents.close({ waitForBeforeUnload: false });
    }
  }
}

/**
 * A miniapp's session is its storage boundary and its network policy.
 *
 * Permissions are denied wholesale. A miniapp without `network` may reach only its
 * own `suite-miniapp://` origin; a miniapp with the capability may also reach HTTPS and
 * WSS. The CSP set by the protocol handler is the second line.
 */
function configureMiniappSession(miniapp: MiniappInfo, containerId: string): void {
  const partition = miniappPartition(
    miniapp.id,
    containerId,
    miniapp.publisher?.id ?? SUITE_PUBLISHER_ID,
  );
  if (configuredPartitions.has(partition)) return;
  configuredPartitions.add(partition);

  const miniappSession = session.fromPartition(partition);
  registerMiniappProtocol(miniappSession, miniapp, containerId);
  miniappSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
  miniappSession.setPermissionCheckHandler(() => false);
  // A download writes outside the miniapp's document root and has no size cap. A
  // miniapp that needs to export a file must use the superapp's file service (later).
  miniappSession.on("will-download", (event) => event.preventDefault());

  const network = miniapp.capabilities.includes("network");
  const ownOrigin = miniappOrigin(miniapp.id, containerId);
  miniappSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    const local =
      url.startsWith(`${ownOrigin}/`) ||
      url.startsWith("devtools:") ||
      url.startsWith("blob:") ||
      url.startsWith("data:");
    if (local) {
      callback({});
      return;
    }
    if (network && (url.startsWith("https:") || url.startsWith("wss:"))) {
      callback({});
      return;
    }
    callback({ cancel: true });
  });
}

/** A flat widget id or the stable key of a composite row. */
function isPlacementKey(value: string): boolean {
  return isWidgetRegistryId(value) || /^#row-[1-9][0-9]*$/u.test(value);
}
