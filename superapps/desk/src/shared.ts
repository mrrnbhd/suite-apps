/**
 * The words the superapp, the chrome bridge and the miniapp bridge agree on.
 *
 * The preloads cannot import this module (a sandboxed preload is CommonJS), so
 * `channels.test.ts` reads them and fails if a channel name drifts. Types are
 * duplicated nowhere: both sides of IPC use these shapes.
 */

import { MINIAPP_CAPABILITIES, type MiniappCapability } from "@suite/miniapp/capabilities";
import type {
  MenuSlotAction,
  MenuSlots,
  SuiteWidgetFieldType,
  SuiteWidgetSize,
} from "@suite/miniapp/contracts";
import type { FileHandleInfo } from "@suite/miniapp-runtime";
import type { ConsentTier } from "@suite/superapp-runtime/policy";
import type { Density } from "@suite/theme";
import type {
  CatalogueMiniappRow,
  ChromeTheme,
  CommandMode,
  MiniappInstallNotice,
  MiniappRow,
  MiniappSettingsSection,
  ScreenSummary,
  ThemeChoice,
  ThemeChoiceRow,
} from "@suite/ui/chrome";

export type { ConsentTier };

export const CHROME_SCHEME = "suite-desk";
export const CHROME_HOST = "app";
export const CHROME_ORIGIN = `${CHROME_SCHEME}://${CHROME_HOST}`;

export const MINIAPP_SCHEME = "suite-miniapp";

export const CHROME_IPC = {
  state: "suite:shell:state",
  /** The renderer's measured bar height, so miniapp views sit below the real chrome. */
  chromeHeight: "suite:shell:chrome-height",
  /**
   * A chrome bar popover is up, or the last one closed.
   *
   * The bar's menus and the new-tab picker are HTML inside this page; a miniapp view is a
   * native layer above that page and would cut them off. The superapp hides the active miniapp
   * view while this is true and restores it when it goes false.
   */
  popover: "suite:shell:popover",
  openMiniapp: "suite:shell:open-miniapp",
  activateTab: "suite:shell:activate-tab",
  closeTab: "suite:shell:close-tab",
  tabMenu: "suite:shell:tab-menu",
  newTab: "suite:shell:new-tab",
  home: "suite:shell:home",
  picker: "suite:shell:picker",
  openDocument: "suite:shell:open-document",
  newDocument: "suite:shell:new-document",
  reloadTab: "suite:shell:reload-tab",
  openExternal: "suite:shell:open-external",
  /** Forward a press on the bar's miniapp zones to the miniapp, as its own id. */
  miniappMenuAction: "suite:shell:miniapp-menu-action",
  installMiniapp: "suite:shell:install-miniapp",
  installCatalogueMiniapp: "suite:shell:install-catalogue-miniapp",
  installFirstRunMiniapp: "suite:shell:install-first-run-miniapp",
  completeFirstRun: "suite:shell:complete-first-run",
  setTheme: "suite:shell:set-theme",
  reaskConsent: "suite:shell:reask-consent",
  importRevocation: "suite:shell:import-revocation",
  rotatePublisher: "suite:shell:rotate-publisher",
  uninstallMiniapp: "suite:shell:uninstall-miniapp",
  addWidget: "suite:shell:add-widget",
  removeWidget: "suite:shell:remove-widget",
  moveWidget: "suite:shell:move-widget",
  resizeWidget: "suite:shell:resize-widget",
  placeWidget: "suite:shell:place-widget",
  undoScreenWidget: "suite:shell:undo-screen-widget",
  reorderWidget: "suite:shell:reorder-widget",
  createScreen: "suite:shell:create-screen",
  renameScreen: "suite:shell:rename-screen",
  duplicateScreen: "suite:shell:duplicate-screen",
  deleteScreen: "suite:shell:delete-screen",
  setHomeScreen: "suite:shell:set-home-screen",
  openScreen: "suite:shell:open-screen",
  exportScreen: "suite:shell:export-screen",
  importScreen: "suite:shell:import-screen",
  relayStart: "suite:shell:relay-start",
  relayStop: "suite:shell:relay-stop",
  commandList: "suite:shell:command-list",
  commandInvoke: "suite:shell:command-invoke",
  commandScopes: "suite:shell:command-scopes",
  commandItems: "suite:shell:command-items",
  commandCapture: "suite:shell:command-capture",
  commandOpen: "suite:shell:command-open",
  commandSearch: "suite:shell:command-search",
  commandOpenLink: "suite:shell:command-open-link",
  commandClearRecents: "suite:shell:command-clear-recents",
  backupExport: "suite:shell:backup-export",
  backupChoose: "suite:shell:backup-choose",
  backupInspect: "suite:shell:backup-inspect",
  backupRestore: "suite:shell:backup-restore",
  reset: "suite:shell:reset",
  /**
   * Re-read the catalogue index. The first-run wizard's Retry names this one
   * request; it returns the same rows and source sentence the superapp pushes.
   */
  refreshCatalogue: "suite:shell:refresh-catalogue",
} as const;

/** What one catalogue retry answers: the rows and the sentence naming their source. */
export interface CatalogueRefreshView {
  readonly catalogue: readonly CatalogueEntry[];
  readonly catalogueSource: string;
}

/** Pushed, not invoked: the chrome redraws from the last state it received. */
export const CHROME_STATE = "suite:shell:state-changed";

/**
 * Pushed, not invoked: the stage of a catalogue install this renderer started.
 *
 * The main process sends it only to the webContents that asked for the install, so a
 * progress row cannot appear in another window. The update names the miniapp, and a null
 * progress clears a cancelled install.
 */
export const CHROME_INSTALL_PROGRESS = "suite:shell:install-progress";
/** Main asks the chrome to open Settings; the section is optional. */
export const CHROME_SETTINGS = "suite:shell:open-settings";

/** Pushed, not invoked: the superapp asks the chrome to show the new-tab picker. */
export const CHROME_PICK = "suite:shell:pick";

/**
 * The superapp's one transparent overlay page.
 *
 * It is a second `WebContentsView` above every miniapp, so a bar surface can draw over a
 * miniapp without hiding it. The channels are narrow on purpose: a descriptor names a
 * surface, its trigger and the rows that surface shows — never a document, a path or a
 * miniapp's data. The overlay answers with one action or a close, and the main process
 * forwards the close to the chrome so the trigger can take focus back.
 */
export const OVERLAY_IPC = {
  /** chrome → main: show a surface, or close the one that is up. */
  open: "suite:shell:overlay-open",
  close: "suite:shell:overlay-close",
  /** main → overlay: the descriptor to draw, or the request to hide. */
  show: "suite:overlay:show",
  hide: "suite:overlay:hide",
  /** overlay → main: the chosen row, or the reason the surface closed. */
  action: "suite:overlay:action",
  closed: "suite:overlay:closed",
  /**
   * overlay → main: the Command Surface's live source proxy.
   *
   * The surface needs the superapp's discovery, consent, ranking, recency and provider
   * calls; the overlay page has none of them. One request names the operation and the
   * display rows it already drew, and main validates it before calling a service.
   */
  command: "suite:overlay:command",
  backupExport: "suite:overlay:backup-export",
  backupChoose: "suite:overlay:backup-choose",
  backupInspect: "suite:overlay:backup-inspect",
  backupRestore: "suite:overlay:backup-restore",
  reset: "suite:overlay:reset",
} as const;

/** Pushed, not invoked: main tells the chrome its overlay closed, so focus returns. */
export const CHROME_OVERLAY_CLOSED = "suite:shell:overlay-closed";

/**
 * Pushed, not invoked: an in-place overlay change that keeps the surface open.
 *
 * A section change, a theme choice or a relay start must reach the chrome's existing
 * handler without closing the surface the person is still using. The final choice still
 * arrives on `CHROME_OVERLAY_CLOSED` with its action.
 */
export const CHROME_OVERLAY_ACTION = "suite:shell:overlay-action";

/** One of a miniapp's documents, as the new-tab picker shows it. */
export interface PickerDocumentView {
  readonly id: string;
  readonly name: string;
  /** Epoch milliseconds the superapp recorded, or null when it has no record. */
  readonly openedAt: number | null;
}

/** A miniapp in the picker. `documents` is null when the miniapp declares none. */
export interface PickerMiniappView {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly noun: { readonly singular: string; readonly plural: string } | null;
  readonly documents: readonly PickerDocumentView[] | null;
  readonly unavailable: boolean;
}

export interface PickerScreenView {
  readonly id: string;
  readonly name: string;
}

export interface PickerData {
  readonly miniapps: readonly PickerMiniappView[];
  readonly screens: readonly PickerScreenView[];
  readonly openDocuments: readonly { readonly miniappId: string; readonly documentId: string }[];
}

/** A trigger's box in the chrome page's viewport, so the overlay can point at it. */
export interface OverlayAnchor {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One open tab in the overlay's switch list. */
export interface OverlayTabRow {
  readonly id: string;
  readonly title: string;
  readonly kind: string;
  readonly active: boolean;
}

/**
 * One row of a miniapp's folded controls.
 *
 * It carries the id the miniapp published rather than a callback: the overlay is a
 * different renderer, so the choice has to survive IPC as data. The active tab is
 * resolved by the main process when the action comes back, never named here.
 */
export interface OverlayFoldRow {
  readonly key: string;
  readonly label: string;
  readonly glyph?: string;
  readonly description?: string;
  readonly role: "command" | "choice" | "toggle";
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly group?: string;
  readonly action: MenuSlotAction;
}

/** The folded rows of one control, under its own heading. */
export interface OverlayFoldGroup {
  readonly key: string;
  readonly group?: string;
  readonly rows: readonly OverlayFoldRow[];
}

/**
 * The miniapp library's rows, as the Settings overlay draws them.
 *
 * The payload is display data only: the same rows a Screen or the inline Settings
 * surface receives. A row carries no document byte, path, callback or package code, and
 * every act on a row travels back as an `OverlayAction` to the chrome's existing handler.
 */
export interface OverlayLibraryRows {
  readonly miniapps: readonly MiniappRow[];
  readonly catalogue: readonly CatalogueMiniappRow[];
  readonly cataloguePresent: boolean;
  readonly catalogueSource: string;
  /** The apps whose tab is open now, so the overlay's record can say Open or restart. */
  readonly openMiniappIds?: readonly string[];
  /**
   * The superapp's refusal sentence for one catalogue row, keyed by app id.
   *
   * A refusal can name a newer Desk build, the trust store or a platform this superapp
   * does not serve, and the overlay is a different renderer with no superapp helpers. The
   * chrome resolves the sentence once and carries text, never a callback, across IPC.
   */
  readonly refusalLabels: Readonly<Record<string, string>>;
}

/** The Settings surface's payload: appearance, Home's Screens and the miniapp rows. */
export interface OverlaySettingsPayload {
  readonly section: MiniappSettingsSection;
  readonly theme: ChromeTheme;
  readonly themeChoices: readonly ThemeChoiceRow[];
  readonly screens: readonly ScreenSummary[];
  readonly library: OverlayLibraryRows;
  /** The last install result, for the toast the overlay draws over Settings. */
  readonly installNotice?: MiniappInstallNotice | null;
  /** The app a toast asked the record to show when Settings opened. */
  readonly focusMiniappId?: string | null;
}

/** The relay fields the sync panel draws. The dashboard URL is not shown there. */
export interface OverlayRelayView {
  readonly state: RelayLifecycle;
  readonly on: boolean;
  readonly address: string | null;
  readonly fingerprint: string | null;
  readonly code: string | null;
  readonly restartCount: number;
  readonly lastError: string | null;
}

/** The sync panel's payload. */
export interface OverlaySyncPayload {
  readonly relay: OverlayRelayView;
}

/**
 * What the chrome asks the overlay to draw.
 *
 * `trigger` names the control that opened it (the bar's switch button, its fold
 * button, its new-tab button, its Settings gear or its sync pill), so the chrome can
 * focus that control again on every close route. The payload is display rows the chrome
 * already holds. The two full surfaces need no anchor: they cover the window rather than
 * pointing at a control.
 */
export type OverlayDescriptor =
  | {
      readonly kind: "tab-switch";
      readonly trigger: string;
      readonly anchor: OverlayAnchor;
      readonly payload: { readonly rows: readonly OverlayTabRow[] };
    }
  | {
      readonly kind: "miniapp-fold";
      readonly trigger: string;
      readonly anchor: OverlayAnchor;
      readonly payload: { readonly groups: readonly OverlayFoldGroup[] };
    }
  | {
      readonly kind: "new-tab";
      readonly trigger: string;
      readonly anchor: OverlayAnchor;
      readonly payload: PickerData;
    }
  | {
      readonly kind: "settings";
      readonly trigger: string;
      readonly payload: OverlaySettingsPayload;
    }
  | {
      readonly kind: "sync";
      readonly trigger: string;
      readonly payload: OverlaySyncPayload;
    }
  | {
      /**
       * The Command Surface, live over the IPC proxy.
       *
       * Display-only: the active miniapp the surface starts on, if one is open. The query,
       * listing, recents and scopes never cross here; the surface asks for them through
       * `OVERLAY_IPC.command`, and the main process validates and answers. A full-window
       * surface needs no anchor.
       */
      readonly kind: "command";
      readonly trigger: string;
      readonly payload: { readonly activeMiniappId: string | null };
    };

/**
 * What the overlay asks the chrome to do.
 *
 * `OverlayAction` is the one vocabulary: a final choice closes the surface and runs the
 * chrome's handler, while an in-place change reaches the same handler on
 * `CHROME_OVERLAY_ACTION` and leaves the surface open. The chrome owns every policy
 * decision; the overlay only names the row that was used.
 */
export type OverlayAction =
  | { readonly type: "activate-tab"; readonly tabId: string }
  | { readonly type: "miniapp-menu"; readonly action: MenuSlotAction }
  | { readonly type: "open-miniapp"; readonly miniappId: string }
  | { readonly type: "open-document"; readonly miniappId: string; readonly documentId: string }
  | { readonly type: "new-document"; readonly miniappId: string }
  | { readonly type: "open-screen"; readonly screenId: string }
  | { readonly type: "new-screen" }
  | { readonly type: "open-settings"; readonly section?: string }
  | { readonly type: "settings-section"; readonly section: MiniappSettingsSection }
  | { readonly type: "settings-theme"; readonly choice: ThemeChoice }
  | { readonly type: "settings-open-screen"; readonly screenId: string }
  | { readonly type: "settings-set-home"; readonly screenId: string }
  | { readonly type: "settings-install"; readonly miniappId: string; readonly version: string }
  | {
      readonly type: "settings-reask-consent";
      readonly miniappId: string;
      readonly capability: string;
    }
  | { readonly type: "settings-uninstall"; readonly miniappId: string; readonly version: string }
  | { readonly type: "settings-add-miniapp" }
  | { readonly type: "settings-rotate-publisher" }
  | { readonly type: "settings-import-revocation" }
  | { readonly type: "sync-start" }
  | { readonly type: "sync-stop" };

/**
 * One Command Surface request, forwarded by the overlay to main.
 *
 * The overlay page never reaches a miniapp or a service itself. It sends back only ids it
 * was given in rows (a miniapp, a scope, a command or a search link) and the text the
 * person typed; main validates the shape before any service call.
 */
export type OverlayCommandRequest =
  | {
      readonly method: "list";
      readonly query: string;
      readonly mode: CommandMode;
      readonly miniappId: string | null;
      readonly scope: string;
    }
  | { readonly method: "search"; readonly query: string; readonly scope: string }
  | {
      readonly method: "items";
      readonly miniappId: string;
      readonly scopeId: string;
      readonly limit: number;
    }
  | {
      readonly method: "invoke";
      readonly commandId: string;
      readonly scope: string;
      readonly text: string;
    }
  | {
      readonly method: "capture";
      readonly miniappId: string;
      readonly scopeId: string;
      readonly text: string;
    }
  | {
      readonly method: "open-item";
      readonly miniappId: string;
      readonly scopeId: string;
      readonly itemId: string;
    }
  | { readonly method: "open-hit"; readonly link: string }
  | { readonly method: "clear-recents" };

/** How the overlay closed, and what it chose when the close was a choice. */
export interface OverlayClosedMessage {
  readonly kind: OverlayDescriptor["kind"];
  readonly trigger: string;
  readonly reason: "escape" | "click-away" | "close" | "action" | "superapp" | "blur";
  readonly action: OverlayAction | null;
}

/**
 * Whether an action changes the surface in place.
 *
 * A section, a theme or a relay control must not dismiss the panel that owns it: the
 * person is still using it. A row that opens or navigates somewhere is a final choice.
 * The chrome applies both through the same handlers, so the rule lives with the superapp
 * protocol rather than in the overlay.
 */
export function overlayActionKeepsOpen(action: OverlayAction): boolean {
  switch (action.type) {
    case "settings-section":
    case "settings-theme":
    case "settings-install":
    case "settings-reask-consent":
    case "settings-uninstall":
    case "settings-add-miniapp":
    case "settings-rotate-publisher":
    case "settings-import-revocation":
    case "sync-start":
    case "sync-stop":
      return true;
    default:
      return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAnchor(value: unknown): value is OverlayAnchor {
  if (!isRecord(value)) return false;
  return [value.x, value.y, value.width, value.height].every(
    (part) => typeof part === "number" && Number.isFinite(part),
  );
}

function isMenuSlotAction(value: unknown): value is MenuSlotAction {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || value.id.length === 0) return false;
  return value.item === undefined || typeof value.item === "string";
}

function isFoldRow(value: unknown): value is OverlayFoldRow {
  if (!isRecord(value)) return false;
  if (typeof value.key !== "string" || typeof value.label !== "string") return false;
  if (value.role !== "command" && value.role !== "choice" && value.role !== "toggle") return false;
  return isMenuSlotAction(value.action);
}

function isSettingsSection(value: unknown): value is MiniappSettingsSection {
  return value === "appearance" || value === "home" || value === "miniapps" || value === "data";
}

function isThemeChoice(value: unknown): value is ThemeChoice {
  if (!isRecord(value)) return false;
  return (
    typeof value.preset === "string" &&
    (value.mode === "system" || value.mode === "light" || value.mode === "dark") &&
    typeof value.density === "string"
  );
}

function isSettingsPayload(value: Record<string, unknown>): boolean {
  const theme = value.theme;
  const library = value.library;
  return (
    isSettingsSection(value.section) &&
    isRecord(theme) &&
    typeof theme.preset === "string" &&
    (theme.mode === "light" || theme.mode === "dark") &&
    (theme.source === "system" || theme.source === "light" || theme.source === "dark") &&
    typeof theme.density === "string" &&
    Array.isArray(value.themeChoices) &&
    value.themeChoices.every((choice) => isRecord(choice) && typeof choice.id === "string") &&
    Array.isArray(value.screens) &&
    value.screens.every((screen) => isRecord(screen) && typeof screen.id === "string") &&
    isRecord(library) &&
    Array.isArray(library.miniapps) &&
    Array.isArray(library.catalogue) &&
    typeof library.cataloguePresent === "boolean" &&
    typeof library.catalogueSource === "string" &&
    isRecord(library.refusalLabels) &&
    Object.values(library.refusalLabels).every((label) => typeof label === "string")
  );
}

function isRelayView(value: unknown): value is OverlayRelayView {
  if (!isRecord(value)) return false;
  const nullable = (part: unknown): boolean => part === null || typeof part === "string";
  return (
    typeof value.state === "string" &&
    typeof value.on === "boolean" &&
    nullable(value.address) &&
    nullable(value.fingerprint) &&
    nullable(value.code) &&
    typeof value.restartCount === "number" &&
    nullable(value.lastError)
  );
}

/**
 * Whether a descriptor is one this superapp can hand the overlay.
 *
 * The chrome page is trusted superapp code, but the overlay is a second renderer and a
 * malformed row should not reach it. Only the shapes the bar surfaces, the two full
 * panels and the Command Surface need pass.
 */
export function isOverlayDescriptor(value: unknown): value is OverlayDescriptor {
  if (!isRecord(value)) return false;
  if (typeof value.trigger !== "string") return false;
  if (!isRecord(value.payload)) return false;

  // The full surfaces cover the window; the bar surfaces point at their trigger.
  if (value.kind === "settings") return isSettingsPayload(value.payload);
  if (value.kind === "sync") {
    return isRecord(value.payload.relay) && isRelayView(value.payload.relay);
  }
  if (value.kind === "command") {
    if (value.trigger !== "command") return false;
    const activeMiniappId = value.payload.activeMiniappId;
    return activeMiniappId === null || typeof activeMiniappId === "string";
  }

  if (!isAnchor(value.anchor)) return false;

  if (value.kind === "tab-switch") {
    const rows = value.payload.rows;
    return (
      Array.isArray(rows) &&
      rows.every(
        (row) =>
          isRecord(row) &&
          typeof row.id === "string" &&
          typeof row.title === "string" &&
          typeof row.kind === "string" &&
          typeof row.active === "boolean",
      )
    );
  }

  if (value.kind === "miniapp-fold") {
    const groups = value.payload.groups;
    return (
      Array.isArray(groups) &&
      groups.every(
        (group) =>
          isRecord(group) &&
          typeof group.key === "string" &&
          Array.isArray(group.rows) &&
          group.rows.every(isFoldRow),
      )
    );
  }

  if (value.kind === "new-tab") {
    const payload = value.payload;
    return (
      Array.isArray(payload.miniapps) &&
      Array.isArray(payload.screens) &&
      Array.isArray(payload.openDocuments)
    );
  }

  return false;
}

/** Whether an action the overlay sent is one this superapp will act on. */
export function isOverlayAction(value: unknown): value is OverlayAction {
  if (!isRecord(value)) return false;
  switch (value.type) {
    case "activate-tab":
      return typeof value.tabId === "string";
    case "miniapp-menu":
      return isMenuSlotAction(value.action);
    case "open-miniapp":
      return typeof value.miniappId === "string";
    case "open-document":
      return typeof value.miniappId === "string" && typeof value.documentId === "string";
    case "new-document":
      return typeof value.miniappId === "string";
    case "open-screen":
      return typeof value.screenId === "string";
    case "new-screen":
      return true;
    case "open-settings":
      return value.section === undefined || typeof value.section === "string";
    case "settings-section":
      return isSettingsSection(value.section);
    case "settings-theme":
      return isThemeChoice(value.choice);
    case "settings-open-screen":
      return typeof value.screenId === "string";
    case "settings-set-home":
      return typeof value.screenId === "string";
    case "settings-install":
      return typeof value.miniappId === "string" && typeof value.version === "string";
    case "settings-reask-consent":
      return typeof value.miniappId === "string" && typeof value.capability === "string";
    case "settings-uninstall":
      return typeof value.miniappId === "string" && typeof value.version === "string";
    case "settings-add-miniapp":
    case "settings-rotate-publisher":
    case "settings-import-revocation":
    case "sync-start":
    case "sync-stop":
      return true;
    default:
      return false;
  }
}

/** Whether a close reason is one the overlay page may send. */
export function isOverlayCloseReason(value: unknown): value is OverlayClosedMessage["reason"] {
  return (
    value === "escape" ||
    value === "click-away" ||
    value === "close" ||
    value === "action" ||
    value === "blur"
  );
}

/**
 * Whether one overlay command request has a shape main will act on.
 *
 * This is the first check on the proxy channel. A malformed request answers `undefined`
 * and never reaches the command service; the service still owns consent, discovery and
 * every provider call.
 */
export function isOverlayCommand(value: unknown): value is OverlayCommandRequest {
  if (!isRecord(value)) return false;
  switch (value.method) {
    case "list":
      return (
        typeof value.query === "string" &&
        (value.mode === "capture" || value.mode === "command" || value.mode === "search") &&
        (value.miniappId === null || typeof value.miniappId === "string") &&
        typeof value.scope === "string"
      );
    case "search":
      return typeof value.query === "string" && typeof value.scope === "string";
    case "items":
      return (
        typeof value.miniappId === "string" &&
        typeof value.scopeId === "string" &&
        typeof value.limit === "number" &&
        Number.isFinite(value.limit)
      );
    case "invoke":
      return (
        typeof value.commandId === "string" &&
        typeof value.scope === "string" &&
        typeof value.text === "string"
      );
    case "capture":
      return (
        typeof value.miniappId === "string" &&
        typeof value.scopeId === "string" &&
        typeof value.text === "string"
      );
    case "open-item":
      return (
        typeof value.miniappId === "string" &&
        typeof value.scopeId === "string" &&
        typeof value.itemId === "string"
      );
    case "open-hit":
      return typeof value.link === "string" && value.link.startsWith("suite://");
    case "clear-recents":
      return true;
    default:
      return false;
  }
}

/**
 * The arguments an invocation carries.
 *
 * Planner's quick task is the one command whose typed line is its title, and the rule
 * lives here so the chrome's inline source and main's overlay proxy cannot drift. An
 * empty line sends no argument, as the surface always did.
 */
export function commandInvocationArgs(
  commandId: string,
  text: string,
): Readonly<Record<string, string>> {
  return commandId === "planner.quick-task" && text.length > 0 ? { title: text } : {};
}

/** Whether a successful invocation should clear the input. The surface applies it. */
export function commandClearsQuery(
  commandId: string,
  outcome: { readonly ok: boolean } | undefined,
): boolean {
  return outcome?.ok === true && commandId === "planner.quick-task";
}

export const MINIAPP_IPC = {
  info: "suite:miniapp:info",
  launch: "suite:miniapp:launch",
  identityMiniapp: "suite:identity:miniapp",
  signMiniappData: "suite:identity:sign",
  listDocuments: "suite:documents:list",
  createDocument: "suite:documents:create",
  openDocument: "suite:documents:open",
  saveDocument: "suite:documents:save",
  removeDocument: "suite:documents:remove",
  revealDocument: "suite:documents:reveal",
  pendingDocumentChanges: "suite:documents:pending-changes",
  watchDocuments: "suite:documents:watch",
  listRecents: "suite:recents:list",
  forgetRecent: "suite:recents:forget",
  listFiles: "suite:files:list",
  statFile: "suite:files:stat",
  makeFileDirectory: "suite:files:mkdir",
  readFile: "suite:files:read",
  writeFile: "suite:files:write",
  renameFile: "suite:files:rename",
  removeFile: "suite:files:remove",
  backupFile: "suite:files:backup",
  lockFile: "suite:files:lock",
  unlockFile: "suite:files:unlock",
  pickExternalFile: "suite:files:pick-open",
  pickExternalSave: "suite:files:pick-save",
  readExternalFile: "suite:files:read-external",
  writeExternalFile: "suite:files:write-external",
  closeExternalFile: "suite:files:close-external",
  importExternalFile: "suite:files:import-external",
  importExternalFolder: "suite:files:import-folder",
  relayConnect: "suite:relay:connect",
  relaySend: "suite:relay:send",
  relayClose: "suite:relay:close",
  setTitle: "suite:miniapp:set-title",
  openExternal: "suite:miniapp:open-external",
  /** A hosted miniapp publishes the material for the superapp's one menu bar. */
  setMenuSlots: "suite:miniapp:set-menu-slots",
  /** The superapp sends back the id the miniapp put on the control that was used. */
  menuAction: "suite:miniapp:menu-action",
} as const;

/**
 * The declared-entry channels (S6.3).
 *
 * The superapp invokes a manifest's projection entry in the miniapp's own renderer,
 * scoped to one document. `read` is the superapp's answer to the handle the miniapp
 * receives; `done` and `failed` end the call. `register` tells the superapp the
 * miniapp has bound an entry, so a save does not wait for a handler that will
 * never answer.
 */
export const MINIAPP_PROJECTION = {
  invoke: "suite:projection:invoke",
  register: "suite:projection:register",
  unregister: "suite:projection:unregister",
  read: "suite:projection:read",
  done: "suite:projection:done",
  failed: "suite:projection:failed",
} as const;

/**
 * The scoped command channel (#226).
 *
 * It is separate from the document and file bridge: a request names a command
 * or a scopes call and carries a record of strings, and a reply carries display
 * metadata plus a `suite://` link. No document bytes, path or handle cross it.
 * `register` tells the superapp the miniapp bound a declared provider entry.
 */
export const MINIAPP_COMMAND = {
  invoke: "suite:command:invoke",
  register: "suite:command:register",
  unregister: "suite:command:unregister",
  done: "suite:command:done",
  failed: "suite:command:failed",
} as const;

/** Main-process pushes a miniapp may listen for. */
export const MINIAPP_EVENT = {
  deepLink: "suite:miniapp:deep-link",
  documentsChanged: "suite:documents:changed",
  relayFrame: "suite:relay:frame",
  relayClosed: "suite:relay:closed",
} as const;

export type {
  FileEntry,
  FileFilter,
  FileHandle,
  FileHandleInfo,
  FileLock,
  FileReadOptions,
  FileWriteOptions,
  ImportedFolder,
  MiniappLaunchContext,
  ProjectedReminder,
  ProjectionDocument,
  ProjectionsService,
  RecentDocument,
  RecentsService,
} from "@suite/miniapp-runtime";
export { MINIAPP_CAPABILITIES, type MiniappCapability };

/**
 * What the main process returns for a picked handle.
 *
 * The token is the only name for the file across IPC; the absolute path stays in
 * the main process. `info` is a name and a snapshot of the size and mtime, never
 * a path. The preload wraps this into the `FileHandle` the miniapp sees, with the
 * token closed over rather than exposed as a property.
 */
export interface IssuedFileHandle {
  readonly token: string;
  readonly info: FileHandleInfo;
}

/** The options `files.remove` accepts. The store owns recursion and path checks. */
export interface FileRemoveOptions {
  readonly recursive?: boolean;
}

/** Where a miniapp was found. `development` is an unsigned directory behind a switch. */
export type MiniappSource = "development" | "installed";

/** Who signed a miniapp, as the chrome shows it. The fingerprint is the key's SHA-256. */
export interface MiniappPublisherView {
  readonly id: string;
  readonly fingerprint: string;
}

/**
 * The four strengths a capability can be asked at (S4.2). One vocabulary for
 * the record, the dialog and the miniapp card; the policy package owns the union.
 */

/** One recorded answer, as the miniapp's card shows it. */
export interface MiniappConsentView {
  readonly capability: MiniappCapability;
  readonly tier: ConsentTier;
  readonly answer: "granted" | "denied" | "expired";
  readonly reason: string;
  readonly answeredAt: number;
}

/** What the chrome needs to render a miniapp tile. No path and no code. */
export interface MiniappSummary {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string | null;
  readonly entry: string;
  readonly capabilities: readonly MiniappCapability[];
  readonly source: MiniappSource;
  /** Null only for an unsigned development directory. */
  readonly publisher: MiniappPublisherView | null;
  /** Answers for this installed version (S4.3); a denial is shown, not swallowed. */
  readonly consent?: readonly MiniappConsentView[];
}

/** How this superapp fits a miniapp's `platforms` declaration, as the chrome shows it. */
export type CataloguePlatformState = "available" | "unavailable" | "unknown";

export interface CataloguePlatform {
  /** `unknown` means the manifest predates `platforms`; it is never "supported". */
  readonly state: CataloguePlatformState;
  /** The refusal sentence, or the unknown explanation; null when available. */
  readonly reason: string | null;
}

/**
 * A miniapp on disk that the catalogue found.
 *
 * `trusted` is the superapp's verification result, not the archive's claim. A refused
 * archive still lists, with a sentence a person can read; it can never install.
 * The absolute path stays in the main process. The publisher fingerprint and the
 * capability list are here because S2.5 requires both before an install.
 */
export interface CatalogueEntry {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description: string | null;
  readonly entry: string;
  readonly trusted: boolean;
  readonly refusal: string | null;
  readonly publisher: MiniappPublisherView | null;
  readonly capabilities: readonly MiniappCapability[];
  /** The miniapp's `platforms` intersected with what this superapp serves. */
  readonly platform: CataloguePlatform;
  /** Archive size, so the chrome can show it before an install. */
  readonly sizeBytes: number;
  /** True when this version is newer than the highest valid installed version. */
  readonly updateAvailable: boolean;
}

/** One version directory present under the install root. */
export interface InstalledVersionView {
  readonly id: string;
  readonly version: string;
  /** True for the version the loader selects, which is what a tab runs. */
  readonly current: boolean;
}

/**
 * One app session. The superapp owns the tab; a miniapp owns everything inside it.
 *
 * A tab is either a miniapp tab (a renderer on its own origin) or a screen tab
 * (superapp-owned chrome, reserved for the next slice). Version-1 space documents
 * carry no `kind` and read as miniapp tabs.
 */
export interface MiniappShellTab {
  readonly kind: "miniapp";
  readonly id: string;
  readonly miniappId: string;
  readonly title: string;
  readonly entry: string;
}

export interface ScreenShellTab {
  readonly kind: "screen";
  readonly id: string;
  readonly screenId: string;
  readonly title: string;
}

export type ShellTab = MiniappShellTab | ScreenShellTab;

/**
 * What the chrome paints below the tab strip.
 *
 * A miniapp tab is covered by its own view, so the chrome content is hidden. A screen
 * tab is superapp chrome, so its composition fills that same area. With no active tab
 * the chrome shows its empty state rather than a second copy of Home.
 */
export type ShellSurface = "launcher" | "miniapp" | "screen";

/** Where a placement's descriptor came from. `unknown` is kept, never dropped. */
export type ScreenWidgetSource = "superapp" | "app" | "unknown";

/** One field a widget declares. The superapp draws it; the app never supplies DOM. */
export interface ScreenWidgetFieldView {
  readonly id: string;
  readonly label: string;
  readonly type: SuiteWidgetFieldType;
  readonly required: boolean;
}

/** One instance setting with its saved (or default) value resolved by the registry. */
export interface ScreenWidgetSettingView {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

export interface ScreenWidgetView {
  readonly kind: "widget";
  readonly registryId: string;
  readonly size: SuiteWidgetSize;
  /** Grid cells on a wide window; absent for a child inside a row. */
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
  readonly source: ScreenWidgetSource;
  readonly title: string;
  readonly appId: string | null;
  readonly appName: string | null;
  /** A sentence for an unknown widget or a write path this superapp cannot serve yet. */
  readonly note: string | null;
  readonly fields: readonly ScreenWidgetFieldView[];
  readonly settings: readonly ScreenWidgetSettingView[];
  /** Instance settings the declared descriptor does not know. Kept on the Screen. */
  readonly unknownSettings: readonly string[];
  /** Settings that do not fit their declared field. */
  readonly issues: readonly string[];
}

/** One row child: a widget view plus the share of the row it asks for. */
export interface ScreenRowItemView {
  readonly weight: number;
  readonly widget: ScreenWidgetView;
}

/** A row or carousel the document placed. The superapp draws its children in order. */
export interface ScreenRowView {
  readonly kind: "row";
  /** The document's stable `#row-` key. */
  readonly registryId: string;
  readonly size: SuiteWidgetSize;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly layout: "row" | "carousel";
  readonly mode: "wrap" | "scroll";
  readonly items: readonly ScreenRowItemView[];
}

/** One placement in a Screen: a widget, or a row of widgets one level deep. */
export type ScreenEntryView = ScreenWidgetView | ScreenRowView;

/** One widget the edit surface offers to add. */
export interface ScreenChoiceView {
  readonly registryId: string;
  readonly title: string;
  readonly source: "superapp" | "app";
  readonly appId: string;
  readonly appName: string;
  readonly size: SuiteWidgetSize;
}

/** A Screen as the chrome draws it. `available` is false for a restored unknown screen. */
export interface ScreenView {
  readonly id: string;
  readonly name: string;
  readonly available: boolean;
  readonly narrow: boolean;
  readonly widgets: readonly ScreenEntryView[];
  readonly choices: readonly ScreenChoiceView[];
  /** Flat widgets plus row children, against the Screen's placement ceiling. */
  readonly placements: number;
  readonly placementLimit: number;
}

/** One placement action's answer: the new state, and whether the document changed. */
export interface ScreenActionResult {
  readonly state: ShellState | undefined;
  readonly changed: boolean;
}

/** One Screen in the manager's list. `open` means a tab currently shows it. */
export interface ScreenSummaryView {
  readonly id: string;
  readonly name: string;
  readonly home: boolean;
  readonly open: boolean;
  readonly readable: boolean;
}

export interface ThemeView {
  /** The resolved preset id, after any stored-id rename. */
  readonly preset: string;
  /** The brightness the page draws. */
  readonly mode: "light" | "dark";
  /** The stored choice: `mode` when it is fixed, or follow-the-system. */
  readonly source: "system" | "light" | "dark";
  readonly density: Density;
  readonly values: Readonly<Record<string, string>>;
  /** The type, density, radius, elevation and motion record for this choice. */
  readonly scale: Readonly<Record<string, string>>;
}

/** What a first-run install reports back to the wizard. */
export interface FirstRunInstallResult {
  readonly ok: boolean;
  readonly detail: string;
}

/** What the relay is doing, in the words the tray used to show. */
export type RelayLifecycle = "off" | "starting" | "on" | "stopping" | "crashed" | "failed";

/**
 * The relay's state as the superapp chrome draws it.
 *
 * The superapp supervises the child and owns this surface: on/off, the address a
 * device is given, the certificate pin, the shareable code and the last crash.
 * A miniapp never sees this view; its own service is the opaque connection only.
 */
export interface RelayView {
  readonly state: RelayLifecycle;
  readonly on: boolean;
  readonly address: string | null;
  readonly fingerprint: string | null;
  readonly code: string | null;
  readonly consoleUrl: string | null;
  readonly restartCount: number;
  /** A crash sentence, kept after a successful restart so a crash is not silent. */
  readonly lastError: string | null;
}

/** One installed miniapp the bundle records so the catalogue can reinstall it. */
export interface BackupInstalledMiniappView {
  readonly id: string;
  readonly publisher: string;
  readonly version: string;
  readonly capabilities: readonly string[];
}

/** What a backup contains, after it has been decrypted in the main process. */
export interface BackupSummaryView {
  readonly createdAt: number;
  readonly bytes: number;
  readonly documents: number;
  readonly miniappFiles: number;
  readonly state: number;
  readonly identity: number;
  readonly installedMiniapps: readonly BackupInstalledMiniappView[];
}

/** A chosen backup file, held in the main process behind an opaque token. */
export interface BackupSelectionView {
  readonly token: string;
  readonly name: string;
}

/** A completed export or an explanation; a cancelled dialog has a null message. */
export interface BackupActionResult {
  readonly ok: boolean;
  readonly message: string | null;
}

export type BackupInspectResult =
  | { readonly ok: true; readonly summary: BackupSummaryView }
  | { readonly ok: false; readonly message: string };

export interface BackupRestoreRequest {
  readonly token: string;
  readonly passphrase: string;
  readonly includeIdentity: boolean;
  readonly confirmReplace: boolean;
}

export interface BackupRestoreResult {
  readonly ok: boolean;
  readonly message: string;
  readonly preRestoreBackup: string | null;
}

/** What a Reset Suite call reports. A success restarts the superapp. */
export interface ResetSuiteResult {
  readonly ok: boolean;
  readonly message: string;
}

export interface ShellState {
  readonly tabs: readonly ShellTab[];
  readonly activeTabId: string | null;
  readonly surface: ShellSurface;
  /** The first-run wizard replaces the chrome until the superapp records completion. */
  readonly firstRun: boolean;
  readonly screens: readonly ScreenView[];
  /** Every Screen on this device, for the manager. */
  readonly screenList: readonly ScreenSummaryView[];
  readonly homeScreenId: string;
  /** A manager refusal or note, such as deleting the last Screen. */
  readonly screenManagerNote: string | null;
  readonly miniapps: readonly MiniappSummary[];
  readonly catalogue: readonly CatalogueEntry[];
  /** Which source the catalogue is showing, in a sentence the chrome can print. */
  readonly catalogueSource: string;
  readonly installedVersions: readonly InstalledVersionView[];
  readonly theme: ThemeView;
  /** The palettes the superapp offers, resolved from `@suite/theme` so labels cannot drift. */
  readonly themeChoices: readonly { readonly id: string; readonly name: string }[];
  readonly notice: string | null;
  /** The last verified install, for the superapp toast. A redraw keeps the same object. */
  readonly installNotice?: MiniappInstallNotice | null;
  /** A superapp sentence about reminders, such as a denied permission. Null is the quiet state. */
  readonly reminderStatus: string | null;
  readonly relay: RelayView;
  /**
   * Whether the transparent overlay page is loaded and can draw a bar surface.
   *
   * False until the page reports `did-finish-load`, and false again if it fails. The
   * chrome then keeps the bar's own inline popovers so a menu always opens somewhere.
   */
  readonly overlayAvailable: boolean;
  /**
   * The active miniapp's menu-bar material, or null when it publishes none.
   *
   * Only the active tab's slots are here: the bar draws one miniapp at a time, and carrying
   * every tab's would let a background miniapp's title reach the bar. A Screen tab and a miniapp
   * that has not published both read as null, which is the bar with only the superapp's zones.
   */
  readonly miniappMenu: MenuSlots | null;
}

/** A document as the superapp lists it. `id` is a file name inside the miniapp's root. */
export interface DocumentSummary {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly updatedAt: number;
}

/** A document opened for a miniapp: the summary plus bytes only that miniapp understands. */
export interface DocumentRecord extends DocumentSummary {
  readonly bytes: Uint8Array;
}

export interface MiniappInfoView {
  readonly id: string;
  readonly name: string;
  readonly containerId: string;
  readonly capabilities: readonly MiniappCapability[];
}
