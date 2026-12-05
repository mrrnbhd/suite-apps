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
 * the superapp owns the catalogue, the theme and the installer behind them.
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

  it("treats a profile with documents, a theme or miniapps as already set up", () => {
    expect(app).toContain("firstRunDecision(");
    expect(app).toContain("hasStoredThemeChoice()");
    expect(app).toContain("documentsPresent()");
    expect(app).toContain("hasMiniapps: installed.length > 0");
  });

  it("bounds the upgrade probe and offers a retry instead of an endless splash", () => {
    expect(app).not.toContain("documents.list()");
    expect(app).toContain("setProbeFailed(true)");
    expect(app).toContain("setProbeAttempt(");
    expect(app).toContain("Open Suite anyway");
  });

  it("keeps an existing profile out of setup when the probe fails", () => {
    expect(app).toContain("probeFailureDecision(");
    expect(app).toContain("hasTheme: hasStoredThemeChoice()");
    expect(app).toContain("hasMiniapps: installed.length > 0");
    // The failure screen opens the chrome; it never starts the wizard.
    expect(app).not.toContain("Continue to setup");
  });

  it("names the pinned key fingerprint the installer will check", () => {
    expect(app).toContain("MINIAPP_PUBLIC_KEY");
    expect(app).toContain("publisherFingerprint");
    expect(app).toContain("publisherFingerprints.get(miniapp.id)");
  });

  it("feeds it the verified catalogue and the superapp profile's theme", () => {
    expect(app).toContain("toFirstRunMiniapps(catalogueEntries)");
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
    expect(app).toContain("installCatalogueMiniapp(entry.id, entry.version)");
    expect(app).toContain("catalogue.install(id, version, report)");
    expect(app).toContain("recordInstall");
  });
});
