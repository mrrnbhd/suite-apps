import { describe, expect, it } from "vitest";
import {
  devMiniappsEnabled,
  mergeMiniappSources,
  shouldOpenAfterInstall,
} from "./miniappRegistry.js";
import type { MiniappInfo } from "./miniapps.js";
import type { ShellTab } from "./shared.js";

function tab(miniappId: string): ShellTab {
  return { kind: "miniapp", id: miniappId, miniappId, title: miniappId, entry: "index.html" };
}

function miniapp(id: string, name: string, source: MiniappInfo["source"]): MiniappInfo {
  return {
    id,
    name,
    version: "1.0.0",
    description: null,
    entry: "index.html",
    capabilities: [],
    publisher: { id: "suite", fingerprint: "AA:BB" },
    root: `/miniapps/${id}`,
    source,
  };
}

describe("the development miniapp gate", () => {
  it("opens only for an unpackaged app with the explicit switch", () => {
    expect(devMiniappsEnabled({ isPackaged: false, env: { SUITE_DESK_DEV_MINIAPPS: "1" } })).toBe(
      true,
    );
  });

  it("stays closed without the switch", () => {
    expect(devMiniappsEnabled({ isPackaged: false, env: {} })).toBe(false);
    expect(devMiniappsEnabled({ isPackaged: false, env: { SUITE_DESK_DEV_MINIAPPS: "0" } })).toBe(
      false,
    );
    expect(
      devMiniappsEnabled({ isPackaged: false, env: { SUITE_DESK_DEV_MINIAPPS: "true" } }),
    ).toBe(false);
  });

  it("is ignored in a packaged build", () => {
    expect(devMiniappsEnabled({ isPackaged: true, env: { SUITE_DESK_DEV_MINIAPPS: "1" } })).toBe(
      false,
    );
  });
});

describe("merging miniapp sources", () => {
  it("sorts the combined list by name", () => {
    const merged = mergeMiniappSources({
      installed: [miniapp("scratch", "Scratch", "installed")],
      development: [miniapp("welcome", "Welcome", "development")],
    });
    expect(merged.map((entry) => entry.id)).toEqual(["scratch", "welcome"]);
  });

  it("lets a development miniapp win a collision with an installed miniapp", () => {
    const merged = mergeMiniappSources({
      installed: [miniapp("welcome", "Welcome", "installed")],
      development: [miniapp("welcome", "Welcome", "development")],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]?.source).toBe("development");
    expect(merged[0]?.root).toBe("/miniapps/welcome");
  });

  it("keeps installed miniapps that have no development twin", () => {
    const merged = mergeMiniappSources({
      installed: [
        miniapp("welcome", "Welcome", "installed"),
        miniapp("scratch", "Scratch", "installed"),
      ],
      development: [miniapp("welcome", "Welcome", "development")],
    });
    expect(merged.map((entry) => [entry.id, entry.source])).toEqual([
      ["scratch", "installed"],
      ["welcome", "development"],
    ]);
  });

  it("returns an empty list when neither source has a miniapp", () => {
    expect(mergeMiniappSources({ installed: [], development: [] })).toEqual([]);
  });
});

describe("opening a miniapp after install", () => {
  it("opens a miniapp that has no tab", () => {
    expect(shouldOpenAfterInstall([], "demo")).toBe(true);
    expect(shouldOpenAfterInstall([tab("welcome")], "demo")).toBe(true);
  });

  it("does not open a duplicate tab for a miniapp that is already open", () => {
    expect(shouldOpenAfterInstall([tab("demo")], "demo")).toBe(false);
    expect(shouldOpenAfterInstall([tab("welcome"), tab("demo")], "demo")).toBe(false);
  });

  it("matches the miniapp id exactly", () => {
    expect(shouldOpenAfterInstall([tab("demolition")], "demo")).toBe(true);
  });

  it("ignores a screen tab", () => {
    expect(
      shouldOpenAfterInstall(
        [{ kind: "screen", id: "home", screenId: "home", title: "Home" }],
        "demo",
      ),
    ).toBe(true);
  });
});
