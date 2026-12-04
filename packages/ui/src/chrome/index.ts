/**
 * Host-only chrome.
 *
 * `HostTabBar` and `NewTabPicker` belong to a host's window, not to a pack's content. Packs
 * import the pack-safe entry (`@suite/ui`); Desk and Go import this subpath. Keeping the
 * boundary in the package map means a pack cannot reach host chrome by accident, and the
 * import is visible in review.
 *
 * The superapp surfaces — library, settings, Screens, Command Surface, notices and the host
 * bar — live here once. Each is presentational: props in, callbacks out, no store, route,
 * document or host service, so both hosts mount the same surface from their own model.
 */
export {
  CommandSurface,
  CommandSurfaceView,
  type CommandSurfaceProps,
  type CommandSurfaceSource,
  type CommandSurfaceState,
  type CommandSurfaceViewProps,
} from "./CommandSurface.js";
export {
  FirstRun,
  type FirstRunCatalogueState,
  type FirstRunInstall,
  type FirstRunPack,
  type FirstRunProps,
  type FirstRunRow,
  type FirstRunStep,
  type FirstRunTheme,
} from "./FirstRun.js";
export {
  HostMenuBar,
  type HostMenuBarActions,
  type HostMenuBarOverlayRequest,
  type HostMenuBarPickerData,
  type HostMenuBarPickerDocument,
  type HostMenuBarPickerPack,
  type HostMenuBarPickerScreen,
  type HostMenuBarProps,
  type HostMenuBarSync,
} from "./HostMenuBar.js";
export {
  type HostBarOverlayAnchor,
  type HostBarOverlayFoldGroup,
  type HostBarOverlayFoldRow,
  type HostBarOverlayRequest,
  type HostBarOverlayTab,
  HostTabBar,
  type HostTab,
  type HostTabBarProps,
  type HostTabKind,
} from "./HostTabBar.js";
export { NoticeBar, type NoticeBarProps } from "./NoticeBar.js";
export {
  formatBytes,
  installProgressFraction,
  installProgressText,
  PackInstallProgress,
  type PackInstallProgressProps,
} from "./PackInstallProgress.js";
export { PackLibrary, type PackLibraryProps } from "./PackLibrary.js";
export { PackRecord, type PackRecordProps } from "./PackRecord.js";
export { PackToast, type PackToastProps } from "./PackToast.js";
export {
  packMenuZones,
  type PackMenuControl,
  type PackMenuFoldRow,
  type PackMenuZones,
} from "./PackMenuSlots.js";
export {
  NewTabPicker,
  type NewTabDocument,
  type NewTabPack,
  type NewTabPickerProps,
  type NewTabScreen,
} from "./NewTabPicker.js";
export {
  PackCard,
  type PackCardProps,
  type PackStatus,
} from "./PackCard.js";
export {
  hasPackMark,
  PACK_MARK_ARTWORK,
  PackMark,
  type PackMarkArtwork,
  type PackMarkProps,
  type PackMarkSize,
} from "./PackMark.js";
export { AppShelf, type AppShelfProps } from "./AppShelf.js";
export { PackHomeGrid, type PackHomeGridProps } from "./PackHomeGrid.js";
export {
  PackRail,
  type PackRailAction,
  type PackRailDetail,
  type PackRailPack,
  type PackRailProps,
  type PackRailScreenshot,
} from "./PackRail.js";
export {
  PackSettings,
  type BackupInstalledPackView,
  type BackupSummaryView,
  type PackSettingsDataProps,
  type PackSettingsProps,
  type PackSettingsSection,
  packSettingsSections,
} from "./PackSettings.js";
export { SuiteMark, type SuiteMarkProps, type SuiteMarkSize } from "./SuiteMark.js";
export {
  ScreensPanel,
  ScreensSurface,
  WidgetTile,
  type ScreensActions,
  type ScreensSurfaceProps,
  type ScreensSurfaceView,
  type WidgetContext,
} from "./ScreensSurface.js";
export type {
  CataloguePackRow,
  ChromeSurface,
  ChromeTab,
  ChromeTheme,
  CommandAppRow,
  CommandInvokeResult,
  CommandListingView,
  CommandMode,
  CommandRow,
  CommandScopeView,
  CommandSearchHit,
  CommandSearchView,
  PackDenial,
  PackInstallFailedStage,
  PackInstallNotice,
  PackInstallProgressUpdate,
  PackInstallStage,
  PackPublisher,
  PackRow,
  ScreenChoice,
  ScreenDetail,
  ScreenEntry,
  ScreenPack,
  ScreenRow,
  ScreenRowItem,
  ScreenSummary,
  ScreenWidget,
  ScreenWidgetField,
  ScreenWidgetSetting,
  ThemeChoice,
  ThemeChoiceRow,
} from "./types.js";
