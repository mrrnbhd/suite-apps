import { describe, expect, it } from "@effect/vitest";
import { isProtocolCompatible, SYNC_PROTOCOL_VERSION } from "./version.js";

describe("the sync protocol version", () => {
  it("names a positive integer", () => {
    expect(Number.isInteger(SYNC_PROTOCOL_VERSION)).toBe(true);
    expect(SYNC_PROTOCOL_VERSION).toBeGreaterThan(0);
  });

  it("accepts this version", () => {
    expect(isProtocolCompatible(SYNC_PROTOCOL_VERSION)).toBe(true);
  });

  it("refuses another integer version", () => {
    expect(isProtocolCompatible(SYNC_PROTOCOL_VERSION - 1)).toBe(false);
    expect(isProtocolCompatible(SYNC_PROTOCOL_VERSION + 1)).toBe(false);
  });

  it("refuses a non-integer or non-number", () => {
    for (const value of [
      SYNC_PROTOCOL_VERSION + 0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      "1",
      null,
    ]) {
      expect(isProtocolCompatible(value as number)).toBe(false);
    }
  });
});
