import { describe, expect, it, vi } from "vitest";
import { type ChromeOverlaySources, chromeOverlayOpen, overlayReporter } from "./overlay.js";

/**
 * Settings and the sync panel are drawn by the transparent overlay view, so only the
 * bar's own surfaces and the Command Surface still hide the active miniapp.
 */
const closed: ChromeOverlaySources = {
  bar: false,
  command: false,
};

const surfaces = ["bar", "command"] as const;

describe("the chrome overlays as one signal", () => {
  it.each(surfaces)("counts the %s surface as covering the miniapp area", (surface) => {
    expect(chromeOverlayOpen({ ...closed, [surface]: true })).toBe(true);
  });

  it("is closed only when every surface is closed", () => {
    expect(chromeOverlayOpen(closed)).toBe(false);
    expect(chromeOverlayOpen({ bar: true, command: true })).toBe(true);
  });

  it("tells the superapp once on the first open and once on the last close", () => {
    const report = vi.fn();
    const send = overlayReporter(report);
    let sources = closed;
    const update = (next: Partial<ChromeOverlaySources>): void => {
      sources = { ...sources, ...next };
      send(chromeOverlayOpen(sources));
    };

    update({ command: true });
    expect(report.mock.calls).toEqual([[true]]);

    // A second surface opening is not a second message, and closing the first must not
    // send `false` while the second is still covering the miniapp.
    update({ bar: true });
    update({ command: false });
    expect(report.mock.calls).toEqual([[true]]);

    update({ bar: false });
    expect(report.mock.calls).toEqual([[true], [false]]);

    update({ bar: true });
    update({ bar: false });
    expect(report.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it("says nothing when the answer has not changed", () => {
    const report = vi.fn();
    const send = overlayReporter(report);

    send(false);
    send(false);
    expect(report).not.toHaveBeenCalled();

    send(true);
    send(true);
    expect(report).toHaveBeenCalledTimes(1);
  });
});
