import { describe, expect, it } from "vitest";
import { revisionFrom, windowsBuildArgs, windowsIdentity } from "../scripts/package-windows.mjs";
import { appIdForChannel, productNameForChannel } from "./channelIdentity.js";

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

  it.each(["stable", "slop", "nightly", "preview"])(
    "names the runtime and taskbar id like the installer on %s",
    (channel) => {
      const identity = windowsIdentity(channel, "0.7.0");
      expect(productNameForChannel(channel)).toBe(identity.productName);
      expect(appIdForChannel(channel)).toBe(identity.appId);
    },
  );
});

describe("windowsBuildArgs", () => {
  it("writes the channel into the packaged app metadata", () => {
    expect(windowsBuildArgs("slop", "0.7.0")).toContain("-c.extraMetadata.suiteChannel=slop");
    expect(windowsBuildArgs("stable", "0.7.0")).toContain("-c.extraMetadata.suiteChannel=stable");
  });

  it("keeps the identity arguments the installer is named from", () => {
    const args = windowsBuildArgs("nightly", "0.7.0");
    expect(args).toContain("-c.appId=run.suite.nightly.desk");
    expect(args).toContain("-c.productName=Suite Desk Nightly");
    expect(args).toContain("-c.nsis.shortcutName=Suite Desk Nightly");
    expect(args).toContain("-c.nsis.artifactName=Suite-Desk-Nightly-Setup-0.7.0-nightly.exe");
  });

  it("records the commit and package time the slop updater orders builds by", () => {
    const args = windowsBuildArgs("slop", "0.8.0", {
      revision: "abc1234",
      builtAt: "2026-12-04T12:00:00.000Z",
    });
    expect(args).toContain("-c.extraMetadata.suiteRevision=abc1234");
    expect(args).toContain("-c.extraMetadata.suiteBuiltAt=2026-12-04T12:00:00.000Z");
  });

  it("omits a missing revision but keeps the package time", () => {
    const args = windowsBuildArgs("slop", "0.8.0", {
      builtAt: "2026-12-04T12:00:00.000Z",
    });
    expect(args.some((arg) => arg.includes("suiteRevision"))).toBe(false);
    expect(args).toContain("-c.extraMetadata.suiteBuiltAt=2026-12-04T12:00:00.000Z");
  });
});

describe("revisionFrom", () => {
  it("uses an explicit short commit, then the CI environment", () => {
    expect(revisionFrom("abcdef123456")).toBe("abcdef1");
    expect(revisionFrom(undefined, { GITHUB_SHA: "1234567890abcdef" })).toBe("1234567");
    expect(revisionFrom(undefined, {})).toBeUndefined();
  });
});
