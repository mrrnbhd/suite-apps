import { type MenuBarBridge, menuBarBridge, useViewport } from "@suite/ui";
import { useState } from "react";

/**
 * The host's bar, when one is driving this pack.
 *
 * A standalone Help draws its own header; under Suite Desk the host owns the bar and the
 * pack publishes what belongs in it. The bridge is the same one Canvas, Planner and Budget
 * use, so Help's surface is not a special case.
 */
export function useHostedMenuBar(): MenuBarBridge | null {
  return useState(() => menuBarBridge(globalThis))[0];
}

/**
 * Whether Help should hand its navigation to the shared `AppShell`.
 *
 * A phone would spend its width on a stacked rail, so Help keeps its own drawer there and
 * passes no navigation. Tablet and desktop pass `navigation`; `AppShell` now owns the
 * presentation — a drawer at 768–1199 and the permanent rail at 1200+ — so Help draws no
 * second navigator or toggle in that band.
 *
 * The decision is the shared `useViewport()` rather than a local media query. jsdom has no
 * `matchMedia`, and the hook's desktop fallback is the arrangement the existing tests
 * describe.
 */
export function useWideViewport(): boolean {
  return useViewport() !== "phone";
}
