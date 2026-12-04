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
export { CommandSurface, CommandSurfaceView, } from "./CommandSurface.js";
export { FirstRun, } from "./FirstRun.js";
export { HostMenuBar, } from "./HostMenuBar.js";
export { HostTabBar, } from "./HostTabBar.js";
export { NoticeBar } from "./NoticeBar.js";
export { formatBytes, installProgressFraction, installProgressText, PackInstallProgress, } from "./PackInstallProgress.js";
export { PackLibrary } from "./PackLibrary.js";
export { PackRecord } from "./PackRecord.js";
export { PackToast } from "./PackToast.js";
export { packMenuZones, } from "./PackMenuSlots.js";
export { NewTabPicker, } from "./NewTabPicker.js";
export { PackCard, } from "./PackCard.js";
export { hasPackMark, PACK_MARK_ARTWORK, PackMark, } from "./PackMark.js";
export { AppShelf } from "./AppShelf.js";
export { PackHomeGrid } from "./PackHomeGrid.js";
export { PackRail, } from "./PackRail.js";
export { PackSettings, packSettingsSections, } from "./PackSettings.js";
export { SuiteMark } from "./SuiteMark.js";
export { ScreensPanel, ScreensSurface, WidgetTile, } from "./ScreensSurface.js";
//# sourceMappingURL=index.js.map