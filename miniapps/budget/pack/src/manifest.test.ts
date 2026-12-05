import { describe, expect, it } from "@effect/vitest";

import manifestText from "../miniapp.json?raw";
import { budgetMiniapp } from "./contract.js";

/**
 * The source manifest, the signed file and Budget's document layer agree.
 *
 * The host stamps the envelope with the version the manifest declares, and the
 * miniapp reads a payload with the schema its core writes. A drift between the two
 * numbers would make the host refuse a document the miniapp can read, or accept one
 * it cannot, so this test reads the manifest the build signs.
 */
const manifest = JSON.parse(manifestText) as unknown;

describe("Budget's declared document", () => {
  it("matches the contract the miniapp declares", () => {
    expect(manifest).toEqual(budgetMiniapp);
  });

  it("declares the one format its library writes at the core schema version", () => {
    expect(budgetMiniapp.documents).toEqual([
      {
        id: "budget",
        format: "suite.budget.snapshot",
        version: 2,
        name: { singular: "Budget", plural: "Budgets" },
        mode: "multi",
      },
    ]);
  });

  it("names its ring, host floor and capabilities for the catalogue", () => {
    expect(budgetMiniapp.ring).toBe("stable");
    expect(budgetMiniapp.minSuperapp).toBe(1);
    expect(budgetMiniapp.capabilities).toEqual(["documents", "files"]);
  });

  it("declares no sync, network or command contribution it does not use", () => {
    expect(budgetMiniapp).not.toHaveProperty("sync");
    expect(budgetMiniapp).not.toHaveProperty("contributions");
  });
});
