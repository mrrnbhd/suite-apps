import { createRoot } from "react-dom/client";
import { ChromeApp } from "./chrome/App.js";
import type { ChromeApi } from "./chrome/bridge.js";

/**
 * The chrome page's one React root.
 *
 * The preload exposes `window.suiteShell`; this page is a read-only view of the state
 * the main process pushes and calls host actions that answer with the new state.
 */
const api = (globalThis as { suiteShell?: ChromeApi }).suiteShell;
const container = document.getElementById("root");

if (container === null) {
  throw new Error("The chrome page has no #root.");
}

if (api === undefined) {
  createRoot(container).render(
    <p className="notice">The Suite bridge is unavailable. The preload did not load.</p>,
  );
} else {
  createRoot(container).render(<ChromeApp api={api} />);
}
