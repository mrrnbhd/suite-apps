/**
 * Superapp-only chrome.
 *
 * `SuperappTabBar` and `NewTabPicker` belong to a superapp's window, not to a miniapp's content. Miniapps
 * import the miniapp-safe entry (`@suite/ui`); Desk and Go import this subpath. Keeping the
 * boundary in the package map means a miniapp cannot reach superapp chrome by accident, and the
 * import is visible in review.
 *
 * The superapp surfaces — library, settings, Screens, Command Surface, notices and the superapp
 * bar — live here once. Each is presentational: props in, callbacks out, no store, route,
 * document or superapp service, so both superapps mount the same surface from their own model.
 */

export { AppShelf, type AppShelfProps } from "./AppShelf.js";
export {
  CommandSurface,
  type CommandSurfaceProps,
  type CommandSurfaceSource,
  type CommandSurfaceState,
  CommandSurfaceView,
  type CommandSurfaceViewProps,
} from "./CommandSurface.js";
export {
  FirstRun,
  type FirstRunCatalogueState,
  type FirstRunInstall,
  type FirstRunMiniapp,
  type FirstRunProps,
  type FirstRunRow,
  type FirstRunStep,
  type FirstRunTheme,
} from "./FirstRun.js";
export {
  MiniappCard,
  type MiniappCardProps,
  type MiniappStatus,
} from "./MiniappCard.js";
export { MiniappHomeGrid, type MiniappHomeGridProps } from "./MiniappHomeGrid.js";
export {
  formatBytes,
  installProgressFraction,
  installProgressText,
  MiniappInstallProgress,
  type MiniappInstallProgressProps,
} from "./MiniappInstallProgress.js";
export { MiniappLibrary, type MiniappLibraryProps } from "./MiniappLibrary.js";
export {
  hasMiniappMark,
  MINIAPP_MARK_ARTWORK,
  MiniappMark,
  type MiniappMarkArtwork,
  type MiniappMarkProps,
  type MiniappMarkSize,
} from "./MiniappMark.js";
export {
  type MiniappMenuControl,
  type MiniappMenuFoldRow,
  type MiniappMenuZones,
  miniappMenuZones,
} from "./MiniappMenuSlots.js";
export {
  MiniappRail,
  type MiniappRailAction,
  type MiniappRailDetail,
  type MiniappRailMiniapp,
  type MiniappRailProps,
  type MiniappRailScreenshot,
} from "./MiniappRail.js";
export { MiniappRecord, type MiniappRecordProps } from "./MiniappRecord.js";
export {
  type BackupInstalledMiniappView,
  type BackupSummaryView,
  MiniappSettings,
  type MiniappSettingsDataProps,
  type MiniappSettingsProps,
  type MiniappSettingsSection,
  miniappSettingsSections,
} from "./MiniappSettings.js";
export { MiniappToast, type MiniappToastProps } from "./MiniappToast.js";
export {
  type NewTabDocument,
  type NewTabMiniapp,
  NewTabPicker,
  type NewTabPickerProps,
  type NewTabScreen,
} from "./NewTabPicker.js";
export { NoticeBar, type NoticeBarProps } from "./NoticeBar.js";
export {
  type ScreensActions,
  ScreensPanel,
  ScreensSurface,
  type ScreensSurfaceProps,
  type ScreensSurfaceView,
  type WidgetContext,
  WidgetTile,
} from "./ScreensSurface.js";
export { SuiteMark, type SuiteMarkProps, type SuiteMarkSize } from "./SuiteMark.js";
export {
  SuperappMenuBar,
  type SuperappMenuBarActions,
  type SuperappMenuBarOverlayRequest,
  type SuperappMenuBarPickerData,
  type SuperappMenuBarPickerDocument,
  type SuperappMenuBarPickerMiniapp,
  type SuperappMenuBarPickerScreen,
  type SuperappMenuBarProps,
  type SuperappMenuBarSync,
} from "./SuperappMenuBar.js";
export {
  type SuperappBarOverlayAnchor,
  type SuperappBarOverlayFoldGroup,
  type SuperappBarOverlayFoldRow,
  type SuperappBarOverlayRequest,
  type SuperappBarOverlayTab,
  type SuperappTab,
  SuperappTabBar,
  type SuperappTabBarProps,
  type SuperappTabKind,
} from "./SuperappTabBar.js";
export type {
  CatalogueMiniappRow,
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
  MiniappDenial,
  MiniappInstallFailedStage,
  MiniappInstallNotice,
  MiniappInstallProgressUpdate,
  MiniappInstallStage,
  MiniappPublisher,
  MiniappRow,
  ScreenChoice,
  ScreenDetail,
  ScreenEntry,
  ScreenMiniapp,
  ScreenRow,
  ScreenRowItem,
  ScreenSummary,
  ScreenWidget,
  ScreenWidgetField,
  ScreenWidgetSetting,
  ThemeChoice,
  ThemeChoiceRow,
} from "./types.js";
