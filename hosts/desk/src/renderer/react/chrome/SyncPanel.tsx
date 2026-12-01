import { createRoot } from "react-dom/client";
import type { RelayLifecycle, RelayView } from "../../../shared.js";
import type { ChromeActions } from "./bridge.js";

/** The relay lifecycle in the words the tray app used. */
export const relayLabels: Readonly<Record<RelayLifecycle, string>> = {
  off: "Off",
  starting: "Starting…",
  on: "On",
  stopping: "Stopping…",
  crashed: "Restarting after a crash",
  failed: "Stopped after repeated crashes",
};

export const EMPTY_RELAY: RelayView = {
  state: "off",
  on: false,
  address: null,
  fingerprint: null,
  code: null,
  consoleUrl: null,
  restartCount: 0,
  lastError: null,
};

/** What the shell paints: the relay view and whether the panel is open at all. */
export interface SyncPanelView {
  readonly relay: RelayView;
  readonly visible: boolean;
}

export interface SyncPanelProps {
  readonly view: SyncPanelView;
  readonly actions: ChromeActions;
}

/**
 * The relay state the tray app used to own.
 *
 * This is host chrome and a read-only view: the page asks main to start or stop and
 * draws the answer. The address, pin and code are the values a person copies; a crash is
 * a sentence here rather than a silent exit.
 */
export function SyncPanel({ view, actions }: SyncPanelProps) {
  const relay = { ...EMPTY_RELAY, ...view.relay };
  const restarts =
    relay.restartCount > 0
      ? ` Restarted ${relay.restartCount} time${relay.restartCount === 1 ? "" : "s"}.`
      : "";
  const error = relay.lastError === null ? "" : `${relay.lastError}${restarts}`;
  const busy = relay.state === "starting" || relay.state === "stopping";

  return (
    <section id="sync-panel" className="sync-panel" aria-label="Sync relay" hidden={!view.visible}>
      <div className="sync-heading">
        <p className="eyebrow">Sync and collaboration</p>
        <span id="sync-state" className="pill" data-state={relay.state}>
          {relayLabels[relay.state] ?? relay.state}
        </span>
      </div>
      <p className="sync-lede">
        Suite Desk runs the relay on this machine. A pack asks the host for one pinned connection;
        the host never reads its frames.
      </p>
      <div className="sync-grid">
        <p className="sync-row">
          <span className="sync-label">Address</span>
          <code id="sync-address">{relay.address ?? "Not running"}</code>
        </p>
        <p className="sync-row">
          <span className="sync-label">Fingerprint</span>
          <code id="sync-fingerprint">{relay.fingerprint ?? "Not running"}</code>
        </p>
        <p className="sync-row">
          <span className="sync-label">Code</span>
          <code id="sync-code">{relay.code ?? "Not running"}</code>
        </p>
      </div>
      <p
        id="sync-error"
        className="notice"
        role="status"
        aria-live="polite"
        hidden={error.length === 0}
      >
        {error}
      </p>
      <div className="sync-actions">
        <button
          id="sync-start"
          className="action action-primary"
          type="button"
          disabled={busy || relay.state === "on" || relay.state === "crashed"}
          onClick={() => actions.runRelay(actions.api.relayStart())}
        >
          Start relay
        </button>
        <button
          id="sync-stop"
          className="action"
          type="button"
          disabled={relay.state === "off" || relay.state === "failed" || busy}
          onClick={() => actions.runRelay(actions.api.relayStop())}
        >
          Stop relay
        </button>
      </div>
    </section>
  );
}

export interface SyncPanelHandle {
  update(view: SyncPanelView): void;
  unmount(): void;
}

/** Mount the panel once; the shell hands it the relay view on every paint. */
export function mountSyncPanel(container: HTMLElement, actions: ChromeActions): SyncPanelHandle {
  const root = createRoot(container);
  return {
    update(view) {
      root.render(<SyncPanel view={view} actions={actions} />);
    },
    unmount() {
      root.unmount();
    },
  };
}
