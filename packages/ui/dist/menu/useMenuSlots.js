import { useEffect, useRef } from "react";
/**
 * The bridge, when a host is driving this pack.
 *
 * A host exposes it at `window.suite.menuBar`, beside the documents and files services. A
 * standalone window (the frozen Flatpak, a browser) has no such member, which is exactly how
 * a pack tells the two cases apart: it draws its own bar and publishes nothing.
 */
export function menuBarBridge(scope = globalThis) {
    if (typeof scope !== "object" || scope === null)
        return null;
    const suite = scope.suite;
    if (typeof suite !== "object" || suite === null)
        return null;
    const menuBar = suite.menuBar;
    if (typeof menuBar !== "object" || menuBar === null)
        return null;
    const candidate = menuBar;
    return typeof candidate.setSlots === "function" &&
        typeof candidate.onAction === "function"
        ? candidate
        : null;
}
/**
 * Publish the bar material whenever it changes.
 *
 * The comparison is on the serialized value, not on identity. A `slots` object built
 * inline is a new object on every render, so publishing on identity would send a message
 * per render and repaint the host's bar each time. The value is plain JSON by contract —
 * it crosses IPC in exactly this form — so its serialization is its meaning: two renders
 * that publish the same description really are the same bar, and nothing crosses when
 * nothing changed.
 */
export function useMenuSlots(bridge, slots) {
    const serialized = slots === null ? null : JSON.stringify(slots);
    useEffect(() => {
        if (bridge === null || serialized === null)
            return;
        bridge.setSlots(JSON.parse(serialized));
    }, [bridge, serialized]);
}
/**
 * Handle a press from the host's bar.
 *
 * The latest handler is read through a ref, so a handler that closes over fresh state does
 * not force a resubscribe on every render; the subscription lasts as long as the bridge.
 */
export function useMenuAction(bridge, handler) {
    const latest = useRef(handler);
    latest.current = handler;
    useEffect(() => {
        if (bridge === null)
            return;
        return bridge.onAction((action) => latest.current(action));
    }, [bridge]);
}
//# sourceMappingURL=useMenuSlots.js.map