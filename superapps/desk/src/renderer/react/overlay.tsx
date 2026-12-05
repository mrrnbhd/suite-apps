import { createRoot } from "react-dom/client";
import "./chrome.css";
import "../shell.css";
import "./overlay/overlay.css";
import type { OverlayApi } from "./overlay/bridge.js";
import { OverlayApp } from "./overlay/OverlayApp.js";

/**
 * The overlay page's one React root.
 *
 * Its preload exposes `window.suiteOverlay`; the page is transparent until a descriptor
 * arrives, draws exactly one bar surface, and answers with an action or a close. The
 * stylesheet is shared with the chrome page so a surface looks the same in both.
 */
const api = (globalThis as { suiteOverlay?: OverlayApi }).suiteOverlay;
const container = document.getElementById("root");

if (container === null) {
  throw new Error("The overlay page has no #root.");
}

if (api === undefined) {
  createRoot(container).render(
    <p className="notice">The Suite overlay bridge is unavailable. The preload did not load.</p>,
  );
} else {
  createRoot(container).render(<OverlayApp api={api} />);
}
