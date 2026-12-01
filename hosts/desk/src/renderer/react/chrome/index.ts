/**
 * The chrome surfaces that have moved to React.
 *
 * `shell.js` imports these mounts from the island bundle and hands each one the host's
 * snapshot on every paint; nothing here owns host state.
 */

export type { ChromeActions, ChromeApi, ThemeChoice } from "./bridge.js";
export type {
  CommandMode,
  CommandSurfaceHandle,
  CommandSurfaceProps,
  CommandSurfaceState,
  CommandSurfaceViewProps,
} from "./CommandSurface.js";
export { CommandSurface, CommandSurfaceView, mountCommandSurface } from "./CommandSurface.js";
export type { LauncherEmptyHandle, LauncherEmptyProps } from "./LauncherEmpty.js";
export { LauncherEmpty, mountLauncherEmpty } from "./LauncherEmpty.js";
export type { LibraryHandle, LibraryProps } from "./Library.js";
export {
  formatBytes,
  Library,
  mountLibrary,
  refusalActionLabel,
} from "./Library.js";
export type {
  ScreenSurfaceHandle,
  ScreenSurfaceProps,
  ScreenSurfaceView,
} from "./ScreenSurface.js";
export { mountScreen, ScreenSurface } from "./ScreenSurface.js";
export type {
  SettingsHandle,
  SettingsSection,
  SettingsSurfaceProps,
  SettingsView,
} from "./SettingsSurface.js";
export { mountSettings, SettingsSurface, settingsSections } from "./SettingsSurface.js";
export type { SyncPanelHandle, SyncPanelProps, SyncPanelView } from "./SyncPanel.js";
export { EMPTY_RELAY, mountSyncPanel, relayLabels, SyncPanel } from "./SyncPanel.js";
