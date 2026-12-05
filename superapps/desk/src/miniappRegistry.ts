import type { MiniappInfo } from "./miniapps.js";
import type { ShellTab } from "./shared.js";

/**
 * Which miniapp sources the superapp combines at boot.
 *
 * Signed miniapps are the load path. An unsigned directory is a development
 * convenience, so it needs both a checkout and an explicit switch: a packaged
 * build and an ordinary `pnpm start` load only verified installs.
 */

export interface DevMiniappGate {
  readonly isPackaged: boolean;
  readonly env: Readonly<Record<string, string | undefined>>;
}

/** True only when an unpackaged app was started with `SUITE_DESK_DEV_MINIAPPS=1`. */
export function devMiniappsEnabled({ isPackaged, env }: DevMiniappGate): boolean {
  return !isPackaged && env.SUITE_DESK_DEV_MINIAPPS === "1";
}

export interface MiniappSources {
  readonly installed: readonly MiniappInfo[];
  readonly development: readonly MiniappInfo[];
}

/**
 * Merge installed and development miniapps by id, then sort by name.
 *
 * A development miniapp wins a collision because the person running it is editing
 * that directory; the installed copy stays on disk untouched. Callers pass an
 * empty `development` list unless the dev gate opened.
 */
export function mergeMiniappSources({
  installed,
  development,
}: MiniappSources): readonly MiniappInfo[] {
  const byId = new Map<string, MiniappInfo>();
  for (const miniapp of installed) byId.set(miniapp.id, miniapp);
  for (const miniapp of development) byId.set(miniapp.id, miniapp);

  return [...byId.values()].sort(
    (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
  );
}

/**
 * Whether a finished install should open its miniapp.
 *
 * A miniapp that is already open keeps its loaded view — its protocol handler is
 * bound to the version that loaded — so opening it again would only add a
 * duplicate tab. Only a miniapp with no tab opens.
 */
export function shouldOpenAfterInstall(tabs: readonly ShellTab[], miniappId: string): boolean {
  return !tabs.some((tab) => tab.kind === "miniapp" && tab.miniappId === miniappId);
}
