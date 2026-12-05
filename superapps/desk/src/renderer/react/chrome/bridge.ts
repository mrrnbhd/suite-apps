import type {
  CommandOutcome,
  CommandScope,
  MenuSlotAction,
  MiniappInstallProgressUpdate,
} from "@suite/miniapp/contracts";
import type { CommandListing, ScopeView, SearchView } from "../../../commandBroker.js";
import type {
  BackupActionResult,
  BackupInspectResult,
  BackupRestoreRequest,
  BackupRestoreResult,
  BackupSelectionView,
  CatalogueRefreshView,
  FirstRunInstallResult,
  OverlayAction,
  OverlayClosedMessage,
  OverlayDescriptor,
  PickerData,
  RelayView,
  ResetSuiteResult,
  ScreenActionResult,
  ShellState,
  ThemeView,
} from "../../../shared.js";

/**
 * The chrome bridge as the React surfaces see it.
 *
 * The preload spells these methods out by hand and the main process answers them; this
 * interface only names the shape on the page's side. It is a view type, not a second
 * implementation: no component reads a file, keeps document state or learns a miniapp's
 * internals.
 */
export interface ChromeApi {
  state(): Promise<ShellState>;
  chromeHeight(height: number): Promise<unknown>;
  /** A bar popover is up; the superapp hides the miniapp view until it closes. */
  popover(open: boolean): Promise<unknown>;
  openMiniapp(miniappId: string): Promise<unknown>;
  activateTab(tabId: string): Promise<unknown>;
  closeTab(tabId: string): Promise<unknown>;
  tabMenu(tabId: string): Promise<unknown>;
  newTab(): Promise<unknown>;
  home(): Promise<unknown>;
  picker(): Promise<PickerData>;
  /** Ask the superapp to draw one bar surface above the miniapps. */
  overlayOpen(descriptor: OverlayDescriptor): Promise<unknown>;
  /** Close whatever the overlay is showing, from this page. */
  overlayClose(): Promise<unknown>;
  openDocument(miniappId: string, documentId: string): Promise<unknown>;
  newDocument(miniappId: string): Promise<unknown>;
  reloadTab(tabId: string): Promise<unknown>;
  miniappMenuAction(action: MenuSlotAction): Promise<unknown>;
  openExternal(url: string): Promise<unknown>;
  installMiniapp(): Promise<unknown>;
  installCatalogueMiniapp(id: string, version: string): Promise<unknown>;
  installFirstRunMiniapp(id: string, version: string): Promise<FirstRunInstallResult>;
  completeFirstRun(): Promise<unknown>;
  /** Re-read the catalogue index and answer the rows and source sentence it found. */
  refreshCatalogue(): Promise<CatalogueRefreshView | undefined>;
  setTheme(choice: ThemeChoice): Promise<unknown>;
  reaskConsent(miniappId: string, capability: string): Promise<ShellState | undefined>;
  importRevocation(): Promise<unknown>;
  rotatePublisher(): Promise<unknown>;
  uninstallMiniapp(id: string, version: string): Promise<unknown>;
  addWidget(registryId: string): Promise<ScreenActionResult | undefined>;
  removeWidget(registryId: string): Promise<ScreenActionResult | undefined>;
  moveWidget(
    registryId: string,
    direction: "earlier" | "later",
  ): Promise<ScreenActionResult | undefined>;
  resizeWidget(registryId: string, size: string): Promise<ScreenActionResult | undefined>;
  placeWidget(registryId: string, x: number, y: number): Promise<ScreenActionResult | undefined>;
  undoScreenWidget(): Promise<ScreenActionResult | undefined>;
  reorderWidget(
    registryId: string,
    beforeRegistryId: string | null,
  ): Promise<ScreenActionResult | undefined>;
  createScreen(name: string): Promise<ShellState | undefined>;
  renameScreen(screenId: string, name: string): Promise<ShellState | undefined>;
  duplicateScreen(screenId: string): Promise<ShellState | undefined>;
  deleteScreen(screenId: string, replacementId: string | null): Promise<ShellState | undefined>;
  setHomeScreen(screenId: string): Promise<ShellState | undefined>;
  openScreen(screenId: string): Promise<unknown>;
  exportScreen(screenId: string): Promise<ShellState | undefined>;
  importScreen(): Promise<ShellState | undefined>;
  relayStart(): Promise<RelayView | undefined>;
  relayStop(): Promise<RelayView | undefined>;
  commandList(
    query: string,
    mode: string,
    miniappId: string | null,
    scope: string,
  ): Promise<CommandListing | undefined>;
  commandInvoke(
    commandId: string,
    scope: string,
    args: Readonly<Record<string, string>>,
  ): Promise<CommandOutcome | undefined>;
  commandScopes(miniappId: string): Promise<readonly CommandScope[] | undefined>;
  commandItems(miniappId: string, scopeId: string, limit: number): Promise<ScopeView | undefined>;
  commandCapture(
    miniappId: string,
    scopeId: string,
    values: Readonly<Record<string, string>>,
  ): Promise<CommandOutcome | undefined>;
  commandOpen(
    miniappId: string,
    scopeId: string,
    itemId: string,
  ): Promise<CommandOutcome | undefined>;
  commandSearch(query: string, scope: string): Promise<SearchView | undefined>;
  commandOpenLink(link: string): Promise<unknown>;
  commandClearRecents(): Promise<CommandListing | undefined>;
  backupExport(passphrase: string): Promise<BackupActionResult>;
  backupChoose(): Promise<BackupSelectionView | null>;
  backupInspect(token: string, passphrase: string): Promise<BackupInspectResult>;
  backupRestore(request: BackupRestoreRequest): Promise<BackupRestoreResult>;
  reset(): Promise<ResetSuiteResult>;
  onState(listener: (state: ShellState) => void): void;
  /** The stage of a catalogue install this page started; call the result to stop listening. */
  onInstallProgress(listener: (update: MiniappInstallProgressUpdate) => void): () => void;
  onPick(listener: () => void): void;
  onOpenSettings(listener: (section?: string) => void): void;
  /** The superapp closed the overlay; name its trigger and, on a choice, its action. */
  onOverlayClosed(listener: (message: OverlayClosedMessage) => void): void;
  /** An in-place overlay change that leaves the surface open. */
  onOverlayAction(listener: (action: OverlayAction) => void): void;
}

/** The stored appearance choice, as Settings sends it back. */
export interface ThemeChoice {
  readonly preset: string;
  readonly mode: "system" | "light" | "dark";
  readonly density: string;
}

/**
 * What the shell hands a surface.
 *
 * The shell still owns the superapp state and the one notice: a surface calls an action and
 * the answer comes back through `run`/`runAction` exactly as it did from the vanilla
 * page. Components keep only what a person typed or toggled.
 */
export interface ChromeActions {
  readonly api: ChromeApi;
  /** Call an action; a refusal becomes the superapp's notice. */
  run(action: Promise<unknown> | unknown): void;
  /** A widget or Screen action answers with the new state; draw it without the push. */
  runAction(action: Promise<ShellState | undefined>): void;
  /** A relay action answers with the relay view only. */
  runRelay(action: Promise<RelayView | undefined>): void;
  /** Show the one superapp notice with this sentence. */
  notify(message: string): void;
}

/** The theme view the appearance choices read. */
export type ChromeTheme = ThemeView;
