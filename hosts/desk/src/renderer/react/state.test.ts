import { PackMark } from "@suite/ui/chrome";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import type { RelayView, ShellTab } from "../../shared.js";
import { colorFor, syncPresentation, toHostPack, toHostTabs } from "./state.js";

const tabs: readonly ShellTab[] = [
  { kind: "pack", id: "tab-1", packId: "canvas", title: "Canvas", entry: "index.html" },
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

describe("the host bar's state mapping", () => {
  it("gives a pack tab the app's official mark and a Screen the fallback dot", () => {
    const mapped = toHostTabs(tabs);
    expect(mapped.map(({ id, title, kind }) => ({ id, title, kind }))).toEqual([
      { id: "tab-1", title: "Canvas", kind: "pack" },
      { id: "tab-2", title: "Home", kind: "screen" },
    ]);

    const packIcon = mapped[0]?.icon as ReactElement<{ id: string; size: string }>;
    expect(packIcon.type).toBe(PackMark);
    expect(packIcon.props).toMatchObject({ id: "canvas", size: "xs" });
    expect(mapped[1]?.icon).toBeUndefined();
    // A role, not an hsl literal: the theme decides what the fallback dot is in each mode.
    expect(colorFor("canvas")).toMatch(/^var\(--hue-/u);
  });

  it("keeps the dot for a third-party pack with no official artwork", () => {
    const mapped = toHostTabs([
      { kind: "pack", id: "tab-3", packId: "notes", title: "Notes", entry: "index.html" },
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

  it("gives the pack a row whenever it published anything, including only a title", () => {
    // A pack with a document name and no controls used to be treated as nothing, so its
    // title vanished. Every published zone counts as material.
    expect(toHostPack({ navigation: null })).toBeUndefined();
    expect(toHostPack({ navigation: null, context: "Autumn plan" })).toEqual({
      context: "Autumn plan",
      navigation: null,
    });
    expect(toHostPack({ navigation: null, actions: "Export" })).toEqual({
      navigation: null,
      actions: "Export",
    });
    expect(toHostPack({ navigation: "View", context: "Autumn plan", actions: "Export" })).toEqual({
      context: "Autumn plan",
      navigation: "View",
      actions: "Export",
    });
  });
});
