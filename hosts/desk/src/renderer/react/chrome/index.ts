/**
 * The chrome page's surfaces.
 *
 * `ChromeApp` owns the host snapshot and draws every surface; each module below is one
 * surface. Components keep only what a person typed or toggled; the host keeps the tabs,
 * the Screens, the catalogue, the theme and the notice.
 */

export type { ChromeAppProps } from "./App.js";
export { ChromeApp } from "./App.js";
export type { ChromeActions, ChromeApi, ThemeChoice } from "./bridge.js";
export type {
  CommandMode,
  CommandSurfaceProps,
  CommandSurfaceState,
  CommandSurfaceViewProps,
} from "./CommandSurface.js";
export { CommandSurface, CommandSurfaceView } from "./CommandSurface.js";
export type { LauncherEmptyProps } from "./LauncherEmpty.js";
export { LauncherEmpty } from "./LauncherEmpty.js";
export type { LibraryProps } from "./Library.js";
export { formatBytes, Library, refusalActionLabel } from "./Library.js";
export type {
  ScreenSurfaceProps,
  ScreenSurfaceView,
  WidgetContext,
} from "./ScreenSurface.js";
export { ScreenSurface, ScreensPanel, WidgetTile } from "./ScreenSurface.js";
export type {
  SettingsSection,
  SettingsSurfaceProps,
  SettingsView,
} from "./SettingsSurface.js";
export { SettingsSurface, settingsSections } from "./SettingsSurface.js";
export type { SyncPanelProps, SyncPanelView } from "./SyncPanel.js";
export { EMPTY_RELAY, relayLabels, SyncPanel } from "./SyncPanel.js";
export type { PickerBridge, TabBarActions, TabBarProps } from "./TabBar.js";
export { TabBar } from "./TabBar.js";
