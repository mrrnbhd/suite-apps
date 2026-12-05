/**
 * The chrome page's superapp-only pieces.
 *
 * The superapp surfaces themselves live once in `@suite/ui/chrome`; this page owns the
 * snapshot, the bridge, the first-run gate and the two things that are genuinely
 * Desk-platform chrome: the supervised relay panel and the empty launcher.
 */

export type { ChromeAppProps } from "./App.js";
export { ChromeApp, firstRunMiniapps, firstRunTheme } from "./App.js";
export type { ChromeActions, ChromeApi, ChromeTheme, ThemeChoice } from "./bridge.js";
export type { LauncherEmptyProps } from "./LauncherEmpty.js";
export { LauncherEmpty } from "./LauncherEmpty.js";
export type { SyncPanelProps, SyncPanelView } from "./SyncPanel.js";
export { EMPTY_RELAY, relayLabels, SyncPanel } from "./SyncPanel.js";
export {
  consentLabel,
  refusalActionLabel,
  toCatalogueRows,
  toMiniappRows,
} from "./superappProps.js";
