import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "App.tsx"), "utf8");

/**
 * The shell hands the same Reset Suite block Desk draws to the shared Settings
 * surface. A source check is the cheap half of the contract: the adapter owns
 * the stores and App owns the release, the reload and the failure sentence.
 */
describe("Suite Go Reset Suite wiring", () => {
  it("passes reset state and the action to the shared Settings surface", () => {
    expect(app).toContain("resetBusy,");
    expect(app).toContain("resetNotice,");
    expect(app).toContain("onReset:");
    expect(app).toContain("data={backupData}");
  });

  it("uses the superapp adapter rather than clearing stores in the shell", () => {
    expect(app).toContain("createGoResetSuite");
    expect(app).toContain("cancelReminders");
    expect(app).toContain("resetAdapter.run()");
    expect(app).not.toContain("localStorage.removeItem");
    expect(app).not.toContain("Filesystem.rmdir");
  });

  it("releases mounted miniapps before the wipe and reloads after it", () => {
    expect(app).toContain("await releaseModule(moduleId)");
    expect(app).toContain("window.location.reload()");
  });

  it("shows a failure sentence and leaves Settings usable", () => {
    expect(app).toContain("setResetNotice(sentence)");
    expect(app).toContain("setResetBusy(false)");
    expect(app).not.toContain("setResetNotice(passphrase");
  });
});
