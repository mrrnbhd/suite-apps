import type { MiniappShellTab, ShellTab } from "./shared.js";

/**
 * What removing one installed version does to open tabs.
 *
 * A tab's view is bound to the version that loaded it, and the superapp does not keep
 * a second copy of that binding. Any open tab for the miniapp is therefore closed
 * before the version directory is removed, whichever version it loaded, and the
 * notice says how many. Removing a version with no tab open is unaffected.
 */
export interface UninstallPlan {
  /** Tabs to close before the version directory is removed. */
  readonly closeTabs: readonly string[];
  /** True when at least one open tab had to close. */
  readonly closesOpenTabs: boolean;
}

export function planUninstall(tabs: readonly ShellTab[], miniappId: string): UninstallPlan {
  const closeTabs = miniappTabsFor(tabs, miniappId).map((tab) => tab.id);
  return { closeTabs, closesOpenTabs: closeTabs.length > 0 };
}

/** The open miniapp tabs for one miniapp, ignoring screen tabs and other miniapps. */
export function miniappTabsFor(
  tabs: readonly ShellTab[],
  miniappId: string,
): readonly MiniappShellTab[] {
  return tabs.filter(
    (tab): tab is MiniappShellTab => tab.kind === "miniapp" && tab.miniappId === miniappId,
  );
}
