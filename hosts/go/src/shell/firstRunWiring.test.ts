import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "App.tsx"), "utf8");

/**
 * The shell mounts the shared first-run surface, not a Go copy of it.
 *
 * A source check is the cheap half of the contract: the package owns the steps and
 * the host owns the catalogue, the theme and the installer behind them.
 */
describe("Suite Go first-run wiring", () => {
  it("mounts the shared FirstRun surface before the chrome", () => {
    expect(app).toContain("<FirstRun");
    expect(app).toContain("if (firstRun)");
    expect(app).not.toContain("function FirstRun");
  });

  it("gates the shell on the one persisted record", () => {
    expect(app).toContain("firstRunRecord()");
    expect(app).toContain("markFirstRunStarted()");
    expect(app).toContain("completeFirstRun()");
    expect(app).toContain("setFirstRun(false)");
  });

  it("treats a profile with documents, a theme or packs as already set up", () => {
    expect(app).toContain("firstRunDecision(");
    expect(app).toContain("hasStoredThemeChoice()");
    expect(app).toContain("documents.list()");
    expect(app).toContain("hasPacks: installed.length > 0");
  });

  it("feeds it the verified catalogue and the host profile's theme", () => {
    expect(app).toContain("toFirstRunPacks(catalogueEntries)");
    expect(app).toContain("firstRunTheme");
    expect(app).toContain("changeFirstRunTheme");
  });

  it("holds completion while the catalogue is loading or refused", () => {
    expect(app).toContain("firstRunCatalogueState");
    expect(app).toContain("catalogueLoaded");
    expect(app).toContain("catalogueLoading");
    expect(app).toContain("if (!catalogueLoaded)");
    expect(app).toContain("catalogueError={catalogueNotice}");
    expect(app).toContain("onRefreshCatalogue={() => void refreshCatalogue()}");
  });

  it("installs through the existing catalogue, installer and consent path", () => {
    expect(app).toContain("installCataloguePack(entry.id, entry.version)");
    expect(app).toContain("catalogue.install(id, version)");
    expect(app).toContain("recordInstall");
  });
});
