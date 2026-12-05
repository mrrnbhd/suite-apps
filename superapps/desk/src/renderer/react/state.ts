import type { MenuSlots } from "@suite/miniapp/contracts";
import type { SyncSituation } from "@suite/ui";
import {
  hasMiniappMark,
  MiniappMark,
  type MiniappMenuControl,
  type SuperappTab,
} from "@suite/ui/chrome";
import { createElement, type ReactNode } from "react";
import type { RelayView, ShellTab } from "../../shared.js";

/**
 * The page's view of the superapp state.
 *
 * `ChromeApp` keeps the state and passes a snapshot on every paint; this module only
 * maps it into the shared components' vocabulary. It is pure so the mapping can be
 * tested without a browser.
 */
export interface SuperappBarSnapshot {
  readonly tabs: readonly ShellTab[];
  readonly activeTabId: string | null;
  readonly syncOpen: boolean;
  /** The command surface is a superapp-owned dialog; the trigger reports its state. */
  readonly commandOpen: boolean;
  readonly relay: RelayView;
  /** The active miniapp's bar material, or null for a Screen tab or a miniapp that published none. */
  readonly miniappMenu: MenuSlots | null;
}

export interface SyncPresentation {
  readonly situation: SyncSituation;
  readonly label: string;
  readonly tooltip: string;
}

/**
 * A tab's stable identity colour, chosen from the theme's hue roles rather than a literal.
 *
 * Go draws the same strip with the same list and the same hash, so a miniapp keeps one colour
 * across superapps, and the theme decides what that colour is in each mode.
 */

/**
 * A miniapp tab wears the app's own mark; a Screen keeps the strip's fallback dot.
 *
 * The shared `MiniappMark` owns the tile, so the strip cannot disagree with the
 * Home card about what an app looks like. A third-party miniapp has no official
 * artwork, so it keeps the dot rather than an invented one.
 */
function tabIcon(tab: ShellTab) {
  if (tab.kind !== "miniapp" || !hasMiniappMark(tab.miniappId)) return undefined;
  return createElement(MiniappMark, { id: tab.miniappId, size: "xs" });
}

export function toSuperappTabs(tabs: readonly ShellTab[]): readonly SuperappTab[] {
  return tabs.map((tab) => {
    const icon = tabIcon(tab);
    return {
      id: tab.id,
      title: tab.title,
      kind: tab.kind,
      ...(icon === undefined ? {} : { icon }),
    };
  });
}

/**
 * Decide whether the active miniapp published a row at all.
 *
 * A miniapp can publish only its document name and no controls. Treating that as "nothing"
 * silently dropped the title, so all three zones count as material.
 */
export function toSuperappMiniapp(zones: {
  readonly context?: ReactNode;
  readonly navigation: ReactNode | null;
  readonly actions?: ReactNode;
  readonly controls?: readonly MiniappMenuControl[];
}):
  | {
      readonly context?: ReactNode;
      readonly navigation: ReactNode;
      readonly actions?: ReactNode;
      readonly controls?: readonly MiniappMenuControl[];
    }
  | undefined {
  if (zones.navigation === null && zones.actions === undefined && zones.context === undefined) {
    return undefined;
  }
  return {
    ...(zones.context === undefined ? {} : { context: zones.context }),
    navigation: zones.navigation,
    ...(zones.actions === undefined ? {} : { actions: zones.actions }),
    ...(zones.controls === undefined ? {} : { controls: zones.controls }),
  };
}

/** The relay lifecycle as the shared pill names it. */
export function syncPresentation(relay: RelayView): SyncPresentation {
  const situation: SyncSituation =
    relay.state === "on"
      ? "synced"
      : relay.state === "starting" || relay.state === "stopping"
        ? "connecting"
        : relay.state === "crashed" || relay.state === "failed"
          ? "refused"
          : "local";
  return {
    situation,
    label:
      relay.state === "on"
        ? "Sync on"
        : relay.state === "crashed" || relay.state === "failed"
          ? "Sync failed"
          : "Sync",
    tooltip: relay.lastError ?? relay.address ?? "Sync relay",
  };
}
