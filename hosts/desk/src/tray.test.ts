import { describe, expect, it } from "vitest";
import { TRAY_IDS, trayMenuTemplate, trayTooltip } from "./tray.js";

describe("trayMenuTemplate", () => {
  it("offers the window and no update items when the build cannot update", () => {
    const items = trayMenuTemplate({ updateEligible: false, autoUpdate: true, hasWindow: true });
    expect(items.map((item) => item.id)).toEqual([
      TRAY_IDS.show,
      TRAY_IDS.newTab,
      TRAY_IDS.settings,
      null,
      null,
      TRAY_IDS.quit,
    ]);
    expect(items.some((item) => item.label === "Check for Updates…")).toBe(false);
  });

  it("adds the slop update controls with the stored answer", () => {
    const items = trayMenuTemplate({ updateEligible: true, autoUpdate: false, hasWindow: false });
    expect(items.find((item) => item.id === TRAY_IDS.autoUpdate)).toMatchObject({
      type: "checkbox",
      checked: false,
    });
    expect(items.find((item) => item.id === TRAY_IDS.show)?.label).toBe("Open Suite Desk");
  });
});

describe("trayTooltip", () => {
  it("names the product and says what it is", () => {
    expect(trayTooltip("Suite Desk Slop")).toContain("Suite Desk Slop");
  });
});
