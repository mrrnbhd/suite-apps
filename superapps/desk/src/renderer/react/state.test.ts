import { MiniappMark } from "@suite/ui/chrome";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import type { RelayView, ShellTab } from "../../shared.js";
import { syncPresentation, toSuperappMiniapp, toSuperappTabs } from "./state.js";

const tabs: readonly ShellTab[] = [
  { kind: "miniapp", id: "tab-1", miniappId: "canvas", title: "Canvas", entry: "index.html" },
  { kind: "screen", id: "tab-2", screenId: "home", title: "Home" },
];

function relay(overrides: Partial<RelayView> = {}): RelayView {
  return {
    state: "off",
    on: false,
    address: null,
    fingerprint: null,
    code: null,
    consoleUrl: null,
    restartCount: 0,
    lastError: null,
    ...overrides,
  };
}

describe("the superapp bar's state mapping", () => {
  it("gives a miniapp tab the app's official mark and a Screen the fallback dot", () => {
    const mapped = toSuperappTabs(tabs);
    expect(mapped.map(({ id, title, kind }) => ({ id, title, kind }))).toEqual([
      { id: "tab-1", title: "Canvas", kind: "miniapp" },
      { id: "tab-2", title: "Home", kind: "screen" },
    ]);

    const miniappIcon = mapped[0]?.icon as ReactElement<{ id: string; size: string }>;
    expect(miniappIcon.type).toBe(MiniappMark);
    expect(miniappIcon.props).toMatchObject({ id: "canvas", size: "xs" });
    expect(mapped[1]?.icon).toBeUndefined();
  });

  it("keeps the dot for a third-party miniapp with no official artwork", () => {
    const mapped = toSuperappTabs([
      { kind: "miniapp", id: "tab-3", miniappId: "notes", title: "Notes", entry: "index.html" },
    ]);
    expect(mapped[0]?.icon).toBeUndefined();
  });

  it("names the relay lifecycle as the shared pill does", () => {
    expect(syncPresentation(relay()).situation).toBe("local");
    expect(syncPresentation(relay({ state: "starting" })).situation).toBe("connecting");
    expect(
      syncPresentation(relay({ state: "on", on: true, address: "wss://127.0.0.1:1/sync" })),
    ).toEqual({
      situation: "synced",
      label: "Sync on",
      tooltip: "wss://127.0.0.1:1/sync",
    });
    expect(syncPresentation(relay({ state: "failed", lastError: "no bus" }))).toEqual({
      situation: "refused",
      label: "Sync failed",
      tooltip: "no bus",
    });
    expect(syncPresentation(relay({ state: "crashed", lastError: "no bus" })).label).toBe(
      "Sync failed",
    );
  });

  it("gives the miniapp a row whenever it published anything, including only a title", () => {
    // A miniapp with a document name and no controls used to be treated as nothing, so its
    // title vanished. Every published zone counts as material.
    expect(toSuperappMiniapp({ navigation: null })).toBeUndefined();
    expect(toSuperappMiniapp({ navigation: null, context: "Autumn plan" })).toEqual({
      context: "Autumn plan",
      navigation: null,
    });
    expect(toSuperappMiniapp({ navigation: null, actions: "Export" })).toEqual({
      navigation: null,
      actions: "Export",
    });
    expect(
      toSuperappMiniapp({ navigation: "View", context: "Autumn plan", actions: "Export" }),
    ).toEqual({
      context: "Autumn plan",
      navigation: "View",
      actions: "Export",
    });
  });
});
