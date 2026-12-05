import { verify } from "@noble/ed25519";
import { describe, expect, it } from "vitest";
import {
  base64ToBytes,
  deriveMiniappKey,
  deriveMiniappSecretKey,
  FIRST_PARTY_PUBLISHER_ID,
  generateDeviceKey,
  type MiniappRecordPurpose,
  MiniappSigningRefusal,
  miniappIdentityView,
  publicKeyFromSecret,
  signMiniappRecord,
} from "./identity.js";

/**
 * Cross-superapp vectors for the per-miniapp identity (S2.6, S4.7).
 *
 * The expected values were produced by the desktop superapp's derivation
 * (`superapps/desk/src/miniappIdentityKey.ts`, HKDF-SHA256 over a fixed 0x07 device
 * seed). Go must derive the same key from the same tuple, or one identity does
 * not work across both superapps.
 */

/** A fixed device seed: 32 bytes of 0x07, the desktop test's seed. */
const DEVICE_SECRET = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=";

const DEVICE = {
  version: 1 as const,
  secretKey: DEVICE_SECRET,
  publicKey: publicKeyFromSecret(DEVICE_SECRET),
};

describe("the per-miniapp derivation vectors", () => {
  // spec: S2.6
  it("derives the same secret and public key the desktop superapp derives", () => {
    expect(deriveMiniappSecretKey(DEVICE_SECRET, "suite", "canvas")).toBe(
      "vLl1P0JatdPRAKLNgjMeoZ/dpFGfvaYJJWUmin2rRCo=",
    );
    expect(deriveMiniappKey(DEVICE, "suite", "canvas").publicKey).toBe(
      "GfxhpApvwlGxZOt15uub6STClHPJLaaH4Lpy+d1e6J8=",
    );

    expect(deriveMiniappSecretKey(DEVICE_SECRET, "suite", "planner")).toBe(
      "vD6qcRL4hOjYDKZhYbTZqmF/yrI9/OXqfB7fjH/7sCw=",
    );
    expect(deriveMiniappKey(DEVICE, "suite", "planner").publicKey).toBe(
      "MNH6tiEm3+ho8pNhjs1SjKkGXbZExVAe75Q4tzEh6bQ=",
    );
  });

  // spec: S2.6
  it("keys the derivation on (publisher id, miniapp id), not the miniapp id alone", () => {
    const suiteCanvas = deriveMiniappKey(DEVICE, "suite", "canvas");
    const acmeCanvas = deriveMiniappKey(DEVICE, "acme", "canvas");

    expect(acmeCanvas.secretKey).toBe("+q36mn9M9SQmiVclLIG1RSRiiAX/BHuTFQ3gkFVRueY=");
    expect(acmeCanvas.publicKey).toBe("UmLGlF1BCgfOPw8uvNnjTT1V+kcLh415cYa+XB3vpCY=");
    expect(acmeCanvas.publicKey).not.toBe(suiteCanvas.publicKey);

    // The same tuple is stable across calls, so a restart does not change it.
    expect(deriveMiniappKey(DEVICE, "suite", "canvas").publicKey).toBe(suiteCanvas.publicKey);
    // The device key is not the miniapp key.
    expect(suiteCanvas.publicKey).not.toBe(DEVICE.publicKey);
    expect(suiteCanvas.secretKey).not.toBe(DEVICE.secretKey);
  });

  // spec: S4.7
  it("returns the public identity, its fingerprint, and no secret", async () => {
    const key = deriveMiniappKey(DEVICE, "suite", "canvas");
    const view = await miniappIdentityView(key);

    expect(view).toEqual({
      publisherId: "suite",
      miniappId: "canvas",
      algorithm: "Ed25519",
      publicKey: "GfxhpApvwlGxZOt15uub6STClHPJLaaH4Lpy+d1e6J8=",
      fingerprint:
        "01:AB:27:27:70:A2:ED:8A:BE:E1:B7:A4:FB:3B:42:B7:4B:21:DD:4A:9B:10:4A:15:6B:A4:9F:C2:31:9E:A2:B1",
    });
    expect("secretKey" in view).toBe(false);
    const serialised = JSON.stringify(view);
    expect(serialised).not.toContain(DEVICE.secretKey);
    expect(serialised).not.toContain(key.secretKey);
  });

  // spec: S2.6
  it("mints a device key whose public half matches its secret", () => {
    const created = generateDeviceKey();
    expect(created.publicKey).toBe(publicKeyFromSecret(created.secretKey));
    expect(base64ToBytes(created.secretKey)).toHaveLength(32);
  });

  it("uses the first-party publisher id as the default identity namespace", () => {
    expect(FIRST_PARTY_PUBLISHER_ID).toBe("suite");
  });
});

describe("what a miniapp key may sign", () => {
  // spec: S4.7
  it("refuses a relay frame, a role record and a membership change", () => {
    const key = deriveMiniappKey(DEVICE, "suite", "canvas");
    const bytes = new TextEncoder().encode("not the miniapp's data");

    const refusals: readonly MiniappRecordPurpose[] = [
      "relay-frame",
      "role-record",
      "membership-change",
    ];
    for (const purpose of refusals) {
      expect(() => signMiniappRecord(purpose, bytes, key.secretKey)).toThrow(MiniappSigningRefusal);
    }
    expect(() => signMiniappRecord("relay-frame", bytes, key.secretKey)).toThrow(/relay frame/u);
    expect(() => signMiniappRecord("role-record", bytes, key.secretKey)).toThrow(
      /relay role record/u,
    );
    expect(() => signMiniappRecord("membership-change", bytes, key.secretKey)).toThrow(
      /membership change/u,
    );
  });

  // spec: S2.6
  it("signs the miniapp's own data with the derived key, not the device key", async () => {
    const key = deriveMiniappKey(DEVICE, "suite", "canvas");
    const bytes = new TextEncoder().encode("canvas document bytes");
    const signature = signMiniappRecord("miniapp-data", bytes, key.secretKey);

    expect(await verify(base64ToBytes(signature), bytes, base64ToBytes(key.publicKey))).toBe(true);
    expect(await verify(base64ToBytes(signature), bytes, base64ToBytes(DEVICE.publicKey))).toBe(
      false,
    );
  });
});
