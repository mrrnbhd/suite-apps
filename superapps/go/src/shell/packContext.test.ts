import { describe, expect, it } from "vitest";
import { decodePackContext, encodePackContext, type PackBootstrapContext } from "./packContext.js";

const context: PackBootstrapContext = {
  packId: "planner",
  packName: "Suite Planner",
  containerId: "suite-go",
  platform: "android",
  capabilities: ["documents", "files", "recents", "notifications"],
  declaredCapabilities: ["documents", "files"],
  theme: { scheme: "dark", density: "cozy", cssVariables: { "--suite-accent": "#8ab4f8" } },
};

describe("the pack bootstrap context", () => {
  it("round-trips without a `+`, `/`, `=` or quote in the token", () => {
    const encoded = encodePackContext(context);
    expect(encoded).not.toMatch(/[+/="'<>]/u);
    expect(decodePackContext(encoded)).toEqual(context);
  });

  it("still reads a token written as a `#suite=` fragment", () => {
    expect(decodePackContext(`#suite=${encodePackContext(context)}`)).toEqual(context);
  });

  it("returns null for a missing, malformed or incomplete token", () => {
    expect(decodePackContext("")).toBeNull();
    expect(decodePackContext("not-base64%%")).toBeNull();
    expect(decodePackContext("eyJwYWNrSWQiOiJ4In0")).toBeNull();
  });

  it("keeps the two capability lists apart", () => {
    const decoded = decodePackContext(encodePackContext(context));
    expect(decoded?.capabilities).toContain("recents");
    expect(decoded?.declaredCapabilities).not.toContain("recents");
  });
});
