import { describe, expect, it, vi } from "vitest";
import { type ChromeOverlaySources, chromeOverlayOpen, overlayReporter } from "./overlay.js";

const closed: ChromeOverlaySources = {
  bar: false,
  settings: false,
  command: false,
  sync: false,
};

const surfaces = ["bar", "settings", "command", "sync"] as const;

describe("the chrome overlays as one signal", () => {
  it.each(surfaces)("counts the %s surface as covering the pack area", (surface) => {
    expect(chromeOverlayOpen({ ...closed, [surface]: true })).toBe(true);
  });

  it("is closed only when every surface is closed", () => {
    expect(chromeOverlayOpen(closed)).toBe(false);
    expect(chromeOverlayOpen({ bar: true, settings: true, command: true, sync: true })).toBe(true);
  });

  it("tells the host once on the first open and once on the last close", () => {
    const report = vi.fn();
    const send = overlayReporter(report);
    let sources = closed;
    const update = (next: Partial<ChromeOverlaySources>): void => {
      sources = { ...sources, ...next };
      send(chromeOverlayOpen(sources));
    };

    update({ settings: true });
    expect(report.mock.calls).toEqual([[true]]);

    // A second surface opening is not a second message, and closing the first must not
    // send `false` while the second is still covering the pack.
    update({ command: true });
    update({ settings: false });
    expect(report.mock.calls).toEqual([[true]]);

    update({ sync: true });
    update({ command: false });
    expect(report.mock.calls).toEqual([[true]]);

    update({ sync: false });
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
