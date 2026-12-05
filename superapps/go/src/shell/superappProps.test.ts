import type { Screen } from "@suite/miniapp/screens";
import { SUITE_SCREEN_FORMAT, SUITE_SCREEN_VERSION } from "@suite/miniapp/screens";
import { describe, expect, it } from "vitest";
import type { CatalogueEntry } from "../superapp/catalogue.js";
import type { InstalledMiniapp } from "../superapp/miniapps.js";
import { GO_APPS_WIDGET } from "../superapp/screens.js";
import { miniappTab, screenTab } from "../superapp/tabs.js";
import {
  installedPublisherFingerprints,
  screenDetail,
  toCatalogueRows,
  toFirstRunMiniapps,
  toMiniappRows,
  toSuperappTabs,
} from "./superappProps.js";

function miniapp(id: string, name: string, version = "1.0.0"): InstalledMiniapp {
  return {
    manifest: {
      format: "suite.miniapp",
      id,
      name,
      version,
      entry: "index.html",
      contractVersion: 3,
      independent: false,
      isolation: "shared",
      capabilities: ["documents"],
      widgets: [
        {
          id: "card",
          title: "Card",
          size: "2x1",
          action: { fields: [] },
        },
      ],
      files: [],
      signature: "",
    },
    entryUrl: "https://localhost/miniapp/index.html",
    installedAt: 1,
    bytes: 1024,
  } as unknown as InstalledMiniapp;
}

function catalogueEntry(id: string, name: string): CatalogueEntry {
  return {
    id,
    name,
    order: 0,
    description: "A miniapp",
    version: "1.0.0",
    capabilities: ["documents"],
    platform: { state: "available", reason: null },
    sizeBytes: 2048,
    sha256: "a".repeat(64),
    url: "https://flatpak.suite.run/a.suiteminiapp",
    publisher: "suite",
    installedVersion: null,
    action: "install",
  } as CatalogueEntry;
}

describe("mapping the superapp into shared chrome props", () => {
  it("offers the verified catalogue to the first-run wizard with its install state", () => {
    const available = catalogueEntry("canvas", "Canvas");
    const installed = {
      ...catalogueEntry("help", "Help"),
      installedVersion: "1.0.0",
      action: "current",
    } as CatalogueEntry;
    const update = {
      ...catalogueEntry("planner", "Planner"),
      installedVersion: "0.9.0",
      action: "update",
    } as CatalogueEntry;
    const unavailable = {
      ...catalogueEntry("budget", "Budget"),
      platform: { state: "unavailable", reason: "not built for this phone" },
    } as CatalogueEntry;

    const rows = toFirstRunMiniapps([available, installed, update, unavailable]);

    expect(rows.map((row) => [row.id, row.status])).toEqual([
      ["canvas", "available"],
      ["help", "installed"],
      ["planner", "update"],
      ["budget", "unavailable"],
    ]);
    expect(rows[0]).toMatchObject({
      description: "A miniapp",
      publisher: "suite",
      capabilities: ["documents"],
    });
  });

  it("names the pinned key for an installed row, not the manifest's declared key", () => {
    const base = miniapp("notes", "Notes");
    const declared: InstalledMiniapp = {
      ...base,
      manifest: {
        ...base.manifest,
        publisher: { id: "suite", key: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" },
      },
    };
    const map = installedPublisherFingerprints([declared], "AA:BB");
    expect(map.get("notes")).toBe("AA:BB");
    expect(declared.manifest.publisher?.key).not.toBe("AA:BB");
  });

  it("names a tab by its surface and marks a first-party miniapp with its own art", () => {
    const tabs = toSuperappTabs([miniappTab("canvas", "Canvas"), screenTab("home", "Home")]);
    expect(tabs.map((tab) => tab.kind)).toEqual(["miniapp", "screen"]);
    expect(tabs[0]?.title).toBe("Canvas");
    expect(tabs[0]?.icon).toBeTruthy();
    expect(tabs[1]?.icon).toBeUndefined();
  });

  it("keeps the dot for a miniapp with no official artwork", () => {
    const tabs = toSuperappTabs([miniappTab("notes", "Notes")]);
    expect(tabs[0]?.icon).toBeUndefined();
  });

  it("keeps an installed miniapp's update and denial sentence", () => {
    const rows = toMiniappRows(
      [miniapp("notes", "Notes")],
      [{ ...catalogueEntry("notes", "Notes"), action: "update", version: "1.1.0" }],
      { of: () => ({ id: "suite", fingerprint: "AA:BB" }) },
      () => [{ capability: "notifications", label: "reminders" }],
    );
    expect(rows[0]).toMatchObject({
      id: "notes",
      version: "1.0.0",
      update: { id: "notes", version: "1.1.0" },
      denials: [{ capability: "notifications", label: "reminders" }],
    });
  });

  it("offers only uninstalled catalogue rows, from the verified index", () => {
    const rows = toCatalogueRows(
      [catalogueEntry("notes", "Notes"), catalogueEntry("canvas", "Canvas")],
      [miniapp("notes", "Notes")],
    );
    expect(rows.map((row) => row.id)).toEqual(["canvas"]);
    expect(rows[0]?.trusted).toBe(true);
  });

  it("draws a superapp widget from the superapp table and an unknown one as unknown", () => {
    const screen: Screen = {
      format: SUITE_SCREEN_FORMAT,
      version: SUITE_SCREEN_VERSION,
      id: "home",
      name: "Home",
      widgets: [
        { registryId: GO_APPS_WIDGET, size: "full", x: 0, y: 0 },
        { registryId: "future.widget", size: "1x1", x: 0, y: 1 },
      ],
    };
    const detail = screenDetail(screen, [], undefined, 1024);
    const [superapp, unknown] = detail.widgets;

    expect(superapp).toMatchObject({ kind: "widget", source: "superapp", title: "Apps" });
    expect(unknown).toMatchObject({ kind: "widget", source: "unknown" });
    if (unknown?.kind === "widget") {
      expect(unknown.note).toContain("not installed here");
    }
    expect(detail.choices.map((choice) => choice.registryId)).toContain(GO_APPS_WIDGET);
  });

  it("turns a row into a narrow scrolling line below the shared phone width", () => {
    const screen: Screen = {
      format: SUITE_SCREEN_FORMAT,
      version: SUITE_SCREEN_VERSION,
      id: "home",
      name: "Home",
      widgets: [
        {
          kind: "row",
          size: "full",
          x: 0,
          y: 0,
          layout: "row",
          items: [
            { registryId: "notes.card", weight: 1 },
            { registryId: GO_APPS_WIDGET, weight: 1 },
          ],
        },
      ],
    };
    const wide = screenDetail(screen, [], undefined, 1024);
    const narrow = screenDetail(screen, [], undefined, 600);
    expect(wide.narrow).toBe(false);
    expect(narrow.narrow).toBe(true);
    expect(wide.widgets[0]).toMatchObject({ kind: "row", mode: "wrap" });
    expect(narrow.widgets[0]).toMatchObject({ kind: "row", mode: "scroll" });
  });
});
