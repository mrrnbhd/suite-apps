import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { floorProbe } from "./lib/packProof.mjs";

describe("the host floor a pack declares", () => {
  it("probes one superapp below a declared minSuperapp", () => {
    assert.deepEqual(floorProbe({ contractVersion: 1, minSuperapp: 3 }), {
      field: "superappVersion",
      value: 2,
      expected: "needs superapp 3",
    });
  });

  it("probes the pre-rename minimumSuperapp spelling", () => {
    assert.deepEqual(floorProbe({ contractVersion: 1, minimumSuperappVersion: 2 }), {
      field: "superappVersion",
      value: 1,
      expected: "needs superapp 2",
    });
  });

  it("probes one contract below when no superapp floor is declared", () => {
    assert.deepEqual(floorProbe({ contractVersion: 2 }), {
      field: "contractVersion",
      value: 1,
      expected: "needs miniapp contract 2",
    });
  });

  it("probes a contract-0 host even for contract 1", () => {
    assert.deepEqual(floorProbe({ contractVersion: 1 }), {
      field: "contractVersion",
      value: 0,
      expected: "needs miniapp contract 1",
    });
  });

  it("returns null when the manifest carries no floor at all", () => {
    assert.equal(floorProbe({}), null);
  });
});
