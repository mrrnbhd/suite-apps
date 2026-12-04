import { describe, expect, it } from "vitest";
import {
  appIdForChannel,
  productNameForChannel,
  runtimeProductName,
  suiteChannelFromMetadata,
} from "./channelIdentity.js";

/**
 * The Windows runtime name per channel. On Windows the name is also Electron's
 * `userData` root, so this mapping is what keeps a stable profile and a
 * pre-release profile apart. Stable must keep the shipped name; a missing or
 * unknown marker falls back to it rather than inventing a channel.
 */
describe("productNameForChannel", () => {
  it.each([
    ["stable", "Suite Desk"],
    ["slop", "Suite Desk Slop"],
    ["nightly", "Suite Desk Nightly"],
    ["preview", "Suite Desk Preview"],
  ])("names %s as %s", (channel, productName) => {
    expect(productNameForChannel(channel)).toBe(productName);
  });

  it("falls back to stable for a missing, unknown or non-string marker", () => {
    expect(productNameForChannel(undefined)).toBe("Suite Desk");
    expect(productNameForChannel(null)).toBe("Suite Desk");
    expect(productNameForChannel("canary")).toBe("Suite Desk");
    expect(productNameForChannel(609)).toBe("Suite Desk");
  });
});

describe("appIdForChannel", () => {
  it.each([
    ["stable", "run.suite.desk"],
    ["slop", "run.suite.slop.desk"],
    ["nightly", "run.suite.nightly.desk"],
    ["preview", "run.suite.preview.desk"],
  ])("matches the installer app id for %s", (channel, appId) => {
    expect(appIdForChannel(channel)).toBe(appId);
  });

  it("falls back to stable for a missing or unknown marker", () => {
    expect(appIdForChannel(undefined)).toBe("run.suite.desk");
    expect(appIdForChannel("canary")).toBe("run.suite.desk");
    expect(appIdForChannel(609)).toBe("run.suite.desk");
  });
});

describe("runtimeProductName", () => {
  it("uses the channel name on Windows", () => {
    expect(runtimeProductName("win32", "slop")).toBe("Suite Desk Slop");
    expect(runtimeProductName("win32", undefined)).toBe("Suite Desk");
  });

  it("stays stable on Linux and the Flatpak, even when a marker is present", () => {
    expect(runtimeProductName("linux", "slop")).toBe("Suite Desk");
    expect(runtimeProductName("darwin", "nightly")).toBe("Suite Desk");
  });
});

describe("suiteChannelFromMetadata", () => {
  it("reads the marker electron-builder writes into package.json", () => {
    expect(suiteChannelFromMetadata({ name: "@suite/desk", suiteChannel: "preview" })).toBe(
      "preview",
    );
  });

  it("returns undefined for a checkout, a malformed file or a non-string marker", () => {
    expect(suiteChannelFromMetadata({ name: "@suite/desk" })).toBeUndefined();
    expect(suiteChannelFromMetadata(null)).toBeUndefined();
    expect(suiteChannelFromMetadata("Suite Desk")).toBeUndefined();
    expect(suiteChannelFromMetadata({ suiteChannel: 609 })).toBeUndefined();
  });
});
