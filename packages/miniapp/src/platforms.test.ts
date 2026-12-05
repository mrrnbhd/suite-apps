import { describe, expect, it } from "@effect/vitest";
import { DESK_SUPERAPP, GO_SUPERAPP, hostsOfKind, platformFit } from "./platforms.js";

describe("platform fit", () => {
  // spec: S3.5
  it("is available when the superapp kind is declared and every capability is served", () => {
    const fit = platformFit(
      { platforms: ["desktop"], capabilities: ["documents", "files"] },
      DESK_SUPERAPP,
    );
    expect(fit.state).toBe("available");
    expect(fit.reason).toBeNull();
    expect(fit.missingCapabilities).toEqual([]);
  });

  // spec: S4.8
  it("names the capability a declared platform cannot get", () => {
    const fit = platformFit(
      { platforms: ["desktop", "mobile"], capabilities: ["relay"] },
      GO_SUPERAPP,
    );
    expect(fit.state).toBe("unavailable");
    expect(fit.reason).toBe("not available on Go — needs `relay`");
    expect(fit.missingCapabilities).toEqual(["relay"]);
  });

  // spec: S4.8 — Go serves its own scoped file store, so a miniapp that needs one installs.
  it("serves files on the phone as well as the desktop", () => {
    const fit = platformFit(
      { platforms: ["desktop", "mobile"], capabilities: ["documents", "files"] },
      GO_SUPERAPP,
    );
    expect(fit.state).toBe("available");
    expect(fit.missingCapabilities).toEqual([]);
  });

  // spec: S3.5
  it("names the kind when the miniapp does not declare this superapp at all", () => {
    const fit = platformFit({ platforms: ["desktop"], capabilities: [] }, GO_SUPERAPP);
    expect(fit.state).toBe("unavailable");
    expect(fit.reason).toBe("not available on Go — built for `desktop`");
  });

  // spec: S3.5
  it("treats a manifest without platforms as unknown, never available", () => {
    const fit = platformFit({ capabilities: ["documents"] }, GO_SUPERAPP);
    expect(fit.state).toBe("unknown");
    expect(fit.platforms).toBeNull();
    expect(fit.reason).toContain("declares no platforms");
  });

  // spec: S4.8
  it("still refuses a missing capability when the platform declaration is absent", () => {
    const fit = platformFit({ capabilities: ["commands"] }, GO_SUPERAPP);
    expect(fit.state).toBe("unavailable");
    expect(fit.reason).toBe("not available on Go — needs `commands`");
  });

  // spec: S4.8 — the relay is the one capability that stays desktop-only.
  it("keeps relay off the phone and identity on both superapps", () => {
    expect(DESK_SUPERAPP.capabilities).toContain("relay");
    expect(GO_SUPERAPP.capabilities).not.toContain("relay");
    expect(DESK_SUPERAPP.capabilities).toContain("identity.miniapp");
    expect(GO_SUPERAPP.capabilities).toContain("identity.miniapp");
  });

  // spec: S3.5
  it("finds a superapp by kind without closing the vocabulary", () => {
    expect(hostsOfKind("mobile")).toEqual([GO_SUPERAPP]);
    expect(hostsOfKind("tv")).toEqual([]);
    expect(platformFit({ platforms: ["tv"], capabilities: [] }, DESK_SUPERAPP).state).toBe(
      "unavailable",
    );
  });
});
