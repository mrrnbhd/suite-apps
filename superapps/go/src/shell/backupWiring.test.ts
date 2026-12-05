import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(here, "App.tsx"), "utf8");

/**
 * The shell wires the same Backup section Desk draws. A source check is the
 * cheap half of the contract: the shared surface owns the render and actions,
 * while the shell owns the adapter calls and must never copy a passphrase into
 * a notice.
 */
describe("Suite Go backup wiring", () => {
  it("passes the Backup section to the shared Settings surface", () => {
    expect(app).toContain("data={backupData}");
    expect(app).toContain("type MiniappSettingsDataProps");
    expect(app).toContain("type BackupSummaryView");
  });

  it("uses the shared adapter rather than a second format", () => {
    expect(app).toContain("exportGoBackup");
    expect(app).toContain("inspectGoBackup");
    expect(app).toContain("restoreGoBackup");
    expect(app).toContain("createGoBackupStore");
    expect(app).toContain("backupFileName");
  });

  it("never writes a passphrase into a notice", () => {
    expect(app).not.toContain("setBackupNotice(passphrase");
    expect(app).not.toContain("setNotice(passphrase");
    expect(app).not.toContain("notice: passphrase");
  });
});
