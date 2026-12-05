import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { RelayView } from "../../../shared.js";
import { relayLabels, SyncPanel } from "./SyncPanel.js";

const EMPTY: RelayView = {
  state: "off",
  on: false,
  address: null,
  fingerprint: null,
  code: null,
  consoleUrl: null,
  restartCount: 0,
  lastError: null,
};

function markup(view: { relay: RelayView; visible: boolean }, onClose?: () => void): string {
  return renderToStaticMarkup(
    createElement(SyncPanel, {
      view,
      onStart: vi.fn(),
      onStop: vi.fn(),
      ...(onClose === undefined ? {} : { onClose }),
    }),
  );
}

describe("the Sync panel", () => {
  it("keeps the surface's ids, classes and copy", () => {
    const html = markup({ relay: EMPTY, visible: true });
    for (const fragment of [
      'id="sync-panel"',
      'class="sync-panel"',
      'aria-label="Sync relay"',
      'id="sync-state"',
      'class="pill"',
      'id="sync-address"',
      'id="sync-fingerprint"',
      'id="sync-code"',
      'id="sync-error"',
      'id="sync-start"',
      'id="sync-stop"',
      'class="action action-primary"',
      "Start relay",
      "Stop relay",
      "Sync and collaboration",
      "Suite Desk runs the relay on this machine.",
    ]) {
      expect(html).toContain(fragment);
    }
  });

  it("says Not running for every empty value and hides the error", () => {
    const html = markup({ relay: EMPTY, visible: true });
    expect(html.match(/Not running/gu)).toHaveLength(3);
    expect(html).toContain('id="sync-error"');
    expect(html).toContain("hidden");
  });

  it("draws the lifecycle in the words the tray used", () => {
    for (const [state, label] of Object.entries(relayLabels)) {
      const html = markup({
        relay: { ...EMPTY, state: state as RelayView["state"] },
        visible: true,
      });
      expect(html).toContain(`data-state="${state}"`);
      expect(html).toContain(label);
    }
  });

  it("shows the address, pin and code when the relay is on", () => {
    const html = markup({
      relay: {
        ...EMPTY,
        state: "on",
        on: true,
        address: "127.0.0.1:41100",
        fingerprint: "aa:bb",
        code: "suite://relay?x=1",
      },
      visible: true,
    });
    expect(html).toContain("127.0.0.1:41100");
    expect(html).toContain("aa:bb");
    expect(html).toContain("suite://relay?x=1");
    expect(html).not.toContain("Not running");
  });

  it("counts restarts in the crash sentence", () => {
    const html = markup({
      relay: { ...EMPTY, state: "crashed", restartCount: 2, lastError: "The worker exited." },
      visible: true,
    });
    expect(html).toContain("The worker exited. Restarted 2 times.");
    expect(
      markup({
        relay: { ...EMPTY, state: "crashed", restartCount: 1, lastError: "The worker exited." },
        visible: true,
      }),
    ).toContain("The worker exited. Restarted 1 time.");
  });

  it("disables start and stop in the states the vanilla page disabled", () => {
    const start = (relay: RelayView): string => markup({ relay, visible: true });
    expect(start(EMPTY)).toContain('id="sync-start"');
    expect(start(EMPTY)).not.toMatch(/id="sync-start"[^>]*disabled/u);
    expect(start({ ...EMPTY, state: "on", on: true })).toMatch(/id="sync-start"[^>]*disabled/u);
    expect(start({ ...EMPTY, state: "starting" })).toMatch(/id="sync-start"[^>]*disabled/u);
    expect(start(EMPTY)).toMatch(/id="sync-stop"[^>]*disabled/u);
    expect(
      start({
        ...EMPTY,
        state: "on",
        on: true,
      }),
    ).not.toMatch(/id="sync-stop"[^>]*disabled/u);
  });

  it("is hidden while it is closed or the first run replaces the chrome", () => {
    expect(markup({ relay: EMPTY, visible: false })).toMatch(/id="sync-panel"[^>]*hidden/u);
    expect(markup({ relay: EMPTY, visible: true })).not.toMatch(/id="sync-panel"[^>]*hidden/u);
  });

  it("draws a close control only when the superapp supplies one", () => {
    expect(markup({ relay: EMPTY, visible: true })).not.toContain('id="sync-close"');
    expect(markup({ relay: EMPTY, visible: true }, vi.fn())).toContain('id="sync-close"');
  });
});
