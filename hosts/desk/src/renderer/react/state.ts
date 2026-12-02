import type { MenuSlots } from "@suite/contracts";
import type { SyncSituation } from "@suite/ui";
import { type HostTab, hasPackMark, PackMark, type PackMenuControl } from "@suite/ui/chrome";
import { createElement, type ReactNode } from "react";
import type { RelayView, ShellTab } from "../../shared.js";

/**
 * The page's view of the host state.
 *
 * `ChromeApp` keeps the state and passes a snapshot on every paint; this module only
 * maps it into the shared components' vocabulary. It is pure so the mapping can be
 * tested without a browser.
 */
export interface HostBarSnapshot {
  readonly tabs: readonly ShellTab[];
  readonly activeTabId: string | null;
  readonly syncOpen: boolean;
  /** The command surface is a host-owned dialog; the trigger reports its state. */
  readonly commandOpen: boolean;
  readonly relay: RelayView;
  /** The active pack's bar material, or null for a Screen tab or a pack that published none. */
  readonly packMenu: MenuSlots | null;
}

export interface SyncPresentation {
  readonly situation: SyncSituation;
  readonly label: string;
  readonly tooltip: string;
}

/**
 * A tab's stable identity colour, chosen from the theme's hue roles rather than a literal.
 *
 * Go draws the same strip with the same list and the same hash, so a pack keeps one colour
 * across hosts, and the theme decides what that colour is in each mode.
 */
const HUE_ROLES = [
  "var(--hue-blue)",
  "var(--hue-green)",
  "var(--hue-amber)",
  "var(--hue-rose)",
  "var(--hue-violet)",
  "var(--hue-slate)",
] as const;

/** A stable identity colour for a pack or Screen, where no official mark exists. */
export function colorFor(id: string): string {
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) % 1024;
  return HUE_ROLES[hash % HUE_ROLES.length] ?? HUE_ROLES[0];
}

/**
 * A pack tab wears the app's own mark; a Screen keeps the strip's fallback dot.
 *
 * The shared `PackMark` owns the tile, so the strip cannot disagree with the
 * Home card about what an app looks like. A third-party pack has no official
 * artwork, so it keeps the dot rather than an invented one.
 */
function tabIcon(tab: ShellTab) {
  if (tab.kind !== "pack" || !hasPackMark(tab.packId)) return undefined;
  return createElement(PackMark, { id: tab.packId, size: "xs" });
}

export function toHostTabs(tabs: readonly ShellTab[]): readonly HostTab[] {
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
 * Decide whether the active pack published a row at all.
 *
 * A pack can publish only its document name and no controls. Treating that as "nothing"
 * silently dropped the title, so all three zones count as material.
 */
export function toHostPack(zones: {
  readonly context?: ReactNode;
  readonly navigation: ReactNode | null;
  readonly actions?: ReactNode;
  readonly controls?: readonly PackMenuControl[];
}):
  | {
      readonly context?: ReactNode;
      readonly navigation: ReactNode;
      readonly actions?: ReactNode;
      readonly controls?: readonly PackMenuControl[];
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
