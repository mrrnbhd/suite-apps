import { describe, expect, it, vi } from "vitest";
import type { CatalogueEntry, InstalledVersionView, ShellState } from "../../../shared.js";
import {
  applyCatalogueRefresh,
  catalogueFetchFailed,
  deskCatalogueState,
  firstRunMiniapps,
  firstRunTheme,
  requestCatalogueRefresh,
  reviewedFirstRunMiniapp,
  superappToastVisible,
} from "./App.js";

const entry = (overrides: Partial<CatalogueEntry> = {}): CatalogueEntry => ({
  id: "canvas",
  name: "Canvas",
  version: "1.0.0",
  description: "Draw things.",
  entry: "index.html",
  trusted: true,
  refusal: null,
  publisher: { id: "suite", fingerprint: "aa:bb" },
  capabilities: ["documents"],
  platform: { state: "available", reason: null },
  sizeBytes: 1024,
  updateAvailable: false,
  ...overrides,
});

function state(overrides: Partial<ShellState> = {}): ShellState {
  return {
    tabs: [],
    activeTabId: null,
    surface: "launcher",
    firstRun: true,
    screens: [],
    screenList: [],
    homeScreenId: "",
    screenManagerNote: null,
    miniapps: [],
    catalogue: [],
    catalogueSource: "",
    installedVersions: [],
    theme: {
      preset: "suite",
      mode: "dark",
      source: "system",
      density: "cozy",
      values: {},
      scale: {},
    },
    themeChoices: [],
    notice: null,
    reminderStatus: null,
    relay: {
      state: "off",
      on: false,
      address: null,
      fingerprint: null,
      code: null,
      consoleUrl: null,
      restartCount: 0,
      lastError: null,
    },
    overlayAvailable: true,
    miniappMenu: null,
    ...overrides,
  } as ShellState;
}

const current = (id: string, version: string): InstalledVersionView => ({
  id,
  version,
  current: true,
});

describe("the superapp install toast", () => {
  it("hides the corner toast while either Settings route owns it", () => {
    expect(
      superappToastVisible({ settingsOpen: false, overlaySurface: null, firstRun: false }),
    ).toBe(true);
    expect(
      superappToastVisible({ settingsOpen: true, overlaySurface: null, firstRun: false }),
    ).toBe(false);
    expect(
      superappToastVisible({ settingsOpen: false, overlaySurface: "settings", firstRun: false }),
    ).toBe(false);
    expect(
      superappToastVisible({ settingsOpen: false, overlaySurface: null, firstRun: true }),
    ).toBe(false);
  });
});

describe("the first-run wizard's catalogue", () => {
  it("offers the highest version once per app id", () => {
    const miniapps = firstRunMiniapps(
      state({
        catalogue: [
          entry({ id: "planner", name: "Planner", version: "0.9.0", description: null }),
          entry({ id: "planner", name: "Planner", version: "0.10.0", description: null }),
          entry(),
        ],
      }),
    );
    expect(miniapps.map((miniapp) => [miniapp.id, miniapp.version])).toEqual([
      ["planner", "0.10.0"],
      ["canvas", "1.0.0"],
    ]);
  });

  it("installs the exact reviewed row when two versions and keys exist", () => {
    const miniapps = firstRunMiniapps(
      state({
        catalogue: [
          entry({
            id: "planner",
            version: "0.4.1",
            publisher: { id: "suite", fingerprint: "key-b" },
          }),
          entry({
            id: "planner",
            version: "0.5.2",
            publisher: { id: "suite", fingerprint: "key-a" },
          }),
        ],
      }),
    );

    expect(miniapps).toHaveLength(1);
    expect(miniapps[0]).toMatchObject({ version: "0.5.2", publisherFingerprint: "key-a" });
    expect(reviewedFirstRunMiniapp(miniapps, "planner")).toBe(miniapps[0]);
  });

  it("skips an untrusted entry and one with no publisher", () => {
    const miniapps = firstRunMiniapps(
      state({
        catalogue: [
          entry({ id: "canvas", trusted: false }),
          entry({ id: "budget", version: "0.1.0", publisher: null }),
        ],
      }),
    );
    expect(miniapps).toEqual([]);
  });

  it("names the publisher and its key fingerprint separately", () => {
    const [miniapp] = firstRunMiniapps(state({ catalogue: [entry()] }));
    expect(miniapp?.publisher).toBe("suite");
    expect(miniapp?.publisherFingerprint).toBe("aa:bb");
    expect(miniapp?.capabilities).toEqual(["documents"]);
    expect(miniapp?.description).toBe("Draw things.");
  });

  it("calls an installed app installed, and a newer one an update", () => {
    const miniapps = firstRunMiniapps(
      state({
        catalogue: [entry(), entry({ id: "planner", version: "2.0.0", description: null })],
        installedVersions: [current("canvas", "1.0.0"), current("planner", "1.0.0")],
      }),
    );
    const statuses = new Map(miniapps.map((miniapp) => [miniapp.id, miniapp.status]));
    expect(statuses.get("canvas")).toBe("installed");
    expect(statuses.get("planner")).toBe("update");
    expect(miniapps[0]?.status).toBeDefined();
  });

  it("does not count an older installed version as current", () => {
    const [miniapp] = firstRunMiniapps(
      state({
        catalogue: [entry()],
        installedVersions: [{ id: "canvas", version: "1.0.0", current: false }],
      }),
    );
    expect(miniapp?.status).toBe("available");
  });
});

describe("the first-run wizard's theme", () => {
  it("keeps follow-the-system as the choice", () => {
    expect(firstRunTheme(state())).toEqual({ preset: "suite", mode: "system", density: "cozy" });
  });

  it("uses the fixed choice when the superapp is not following the system", () => {
    const theme = firstRunTheme(
      state({
        theme: {
          preset: "slate",
          mode: "light",
          source: "light",
          density: "compact",
          values: {},
          scale: {},
        },
      }),
    );
    expect(theme).toEqual({ preset: "slate", mode: "light", density: "compact" });
  });
});

const READY_SOURCE = "The published catalogue index is in use (sequence 41).";
const LOCAL_ONLY_SOURCE =
  "The local catalogue directory is in use; no catalogue index is configured.";
const REFUSED_SOURCE =
  "The local catalogue directory is in use; the published index was refused. The index is not signed.";

describe("the first-run wizard's catalogue fetch", () => {
  it("is unknown before the first state, never an empty success", () => {
    expect(
      deskCatalogueState({ source: "", received: false, retrying: false, failure: null }),
    ).toBe("unknown");
    expect(catalogueFetchFailed("")).toBe(false);
  });

  it("shows a failed index fetch and returns to ready after Retry", async () => {
    const failed = { catalogue: [], catalogueSource: REFUSED_SOURCE };
    expect(catalogueFetchFailed(REFUSED_SOURCE)).toBe(true);
    expect(
      deskCatalogueState({
        source: failed.catalogueSource,
        received: true,
        retrying: false,
        failure: null,
      }),
    ).toBe("failed");
    // The Retry request is in flight: the wizard says it is reading, not that it is empty.
    expect(
      deskCatalogueState({
        source: failed.catalogueSource,
        received: true,
        retrying: true,
        failure: null,
      }),
    ).toBe("loading");
    let applied = failed;
    await requestCatalogueRefresh(
      {
        refreshCatalogue: async () => ({
          catalogue: [],
          catalogueSource: READY_SOURCE,
        }),
      },
      (next) => {
        applied = applyCatalogueRefresh(applied, next);
      },
    );
    expect(
      deskCatalogueState({
        source: applied.catalogueSource,
        received: true,
        retrying: false,
        failure: null,
      }),
    ).toBe("ready");
  });

  it("sends exactly one refresh request and applies its answer", async () => {
    const refreshCatalogue = vi.fn(async () => ({
      catalogue: [entry()],
      catalogueSource: READY_SOURCE,
    }));
    const apply = vi.fn();
    await requestCatalogueRefresh({ refreshCatalogue }, apply);
    expect(refreshCatalogue).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ catalogue: [entry()], catalogueSource: READY_SOURCE });
  });

  it("treats an empty successful catalogue as ready, not failed", () => {
    expect(catalogueFetchFailed(READY_SOURCE)).toBe(false);
    expect(
      deskCatalogueState({
        source: READY_SOURCE,
        received: true,
        retrying: false,
        failure: null,
      }),
    ).toBe("ready");
  });

  it("keeps the deliberate local-only source ready", () => {
    expect(catalogueFetchFailed(LOCAL_ONLY_SOURCE)).toBe(false);
  });
});
