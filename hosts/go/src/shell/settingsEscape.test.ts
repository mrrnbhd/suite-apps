import { describe, expect, it, vi } from "vitest";
import { handleSettingsEscape } from "./settingsEscape.js";

function keyEvent(key: string) {
  return { key, preventDefault: vi.fn() };
}

describe("Escape on the Go Settings surface", () => {
  it("closes Settings and takes the key", () => {
    const close = vi.fn();
    const event = keyEvent("Escape");

    expect(handleSettingsEscape(event, close)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("leaves every other key to the surface", () => {
    const close = vi.fn();
    const event = keyEvent("Enter");

    expect(handleSettingsEscape(event, close)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});
