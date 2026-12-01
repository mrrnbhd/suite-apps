import { type MenuBarBridge, menuBarBridge } from "@suite/ui";
import { useState } from "react";

/**
 * The host's bar, when one is driving this pack.
 *
 * A standalone Help draws its own header; under Suite Desk or Go the host owns the bar and the
 * pack publishes what belongs in it. The bridge is the same one Canvas, Planner and Budget use,
 * so Help's surface is not a special case.
 *
 * Whether the navigator is a rail, the shell's drawer or Help's own phone drawer is the shared
 * `useViewport()` decision, taken in the surfaces that draw it. Help keeps no breakpoint of its
 * own.
 */
export function useHostedMenuBar(): MenuBarBridge | null {
  return useState(() => menuBarBridge(globalThis))[0];
}
