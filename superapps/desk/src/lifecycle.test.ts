import { describe, expect, it } from "vitest";
import { miniappTabsFor, planUninstall } from "./lifecycle.js";
import type { ShellTab } from "./shared.js";

const tabs: readonly ShellTab[] = [
  { kind: "miniapp", id: "a", miniappId: "welcome", title: "Welcome", entry: "index.html" },
  { kind: "miniapp", id: "b", miniappId: "welcome", title: "Welcome again", entry: "index.html" },
  { kind: "miniapp", id: "c", miniappId: "scratch", title: "Scratch", entry: "index.html" },
  { kind: "screen", id: "d", screenId: "home", title: "Home" },
];

describe("uninstall and open tabs", () => {
  it("closes every open tab for the miniapp being uninstalled", () => {
    expect(planUninstall(tabs, "welcome")).toEqual({
      closeTabs: ["a", "b"],
      closesOpenTabs: true,
    });
  });

  it("ignores screen tabs and other miniapps", () => {
    expect(miniappTabsFor(tabs, "welcome").map((tab) => tab.id)).toEqual(["a", "b"]);
    expect(miniappTabsFor(tabs, "screen-only")).toEqual([]);
  });

  it("removes a version even when no tab is open", () => {
    expect(planUninstall([tabs[3] as ShellTab], "welcome")).toEqual({
      closeTabs: [],
      closesOpenTabs: false,
    });
  });
});
