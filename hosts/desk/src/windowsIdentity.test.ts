import { describe, expect, it } from "vitest";
import { windowsIdentity } from "../scripts/package-windows.mjs";

/**
 * The Windows installer's channel identity.
 *
 * The release workflow names the asset from this identity and the release notes
 * name it from `scripts/release-status.mjs`; the two have to agree or the draft
 * links a file that was never built. Stable keeps the shipped id, and a
 * pre-release gets its own id and data root so a nightly install cannot replace
 * a stable one.
 */
describe("windowsIdentity", () => {
  it("keeps the stable identity", () => {
    expect(windowsIdentity("stable", "0.7.0")).toEqual({
      appId: "run.suite.desk",
      productName: "Suite Desk",
      shortcutName: "Suite Desk",
      artifactName: "Suite-Desk-Setup-0.7.0.exe",
    });
  });

  it("scopes a pre-release to its channel", () => {
    expect(windowsIdentity("nightly", "0.7.0")).toEqual({
      appId: "run.suite.nightly.desk",
      productName: "Suite Desk Nightly",
      shortcutName: "Suite Desk Nightly",
      artifactName: "Suite-Desk-Nightly-Setup-0.7.0-nightly.exe",
    });
    expect(windowsIdentity("preview", "0.7.0").appId).toBe("run.suite.preview.desk");
    expect(windowsIdentity("slop", "0.7.0").artifactName).toBe(
      "Suite-Desk-Slop-Setup-0.7.0-slop.exe",
    );
  });
});
