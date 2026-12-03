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

  it("gates the shell on the one persisted flag", () => {
    expect(app).toContain("useState(() => readFirstRun())");
    expect(app).toContain("completeFirstRun()");
    expect(app).toContain("setFirstRun(false)");
  });

  it("feeds it the verified catalogue and the host profile's theme", () => {
    expect(app).toContain("toFirstRunPacks(catalogueEntries)");
    expect(app).toContain("firstRunTheme");
    expect(app).toContain("changeFirstRunTheme");
  });

  it("installs through the existing catalogue, installer and consent path", () => {
    expect(app).toContain("installCataloguePack(entry.id, entry.version)");
    expect(app).toContain("catalogue.install(id, version)");
    expect(app).toContain("recordInstall");
  });
});
