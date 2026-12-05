import { describe, expect, it } from "vitest";
import {
  decodeMiniappContext,
  encodeMiniappContext,
  type MiniappBootstrapContext,
} from "./miniappContext.js";

const context: MiniappBootstrapContext = {
  miniappId: "planner",
  miniappName: "Suite Planner",
  containerId: "suite-go",
  platform: "android",
  capabilities: ["documents", "files", "recents", "notifications"],
  declaredCapabilities: ["documents", "files"],
  theme: { scheme: "dark", density: "cozy", cssVariables: { "--suite-accent": "#8ab4f8" } },
};

describe("the miniapp bootstrap context", () => {
  it("round-trips without a `+`, `/`, `=` or quote in the token", () => {
    const encoded = encodeMiniappContext(context);
    expect(encoded).not.toMatch(/[+/="'<>]/u);
    expect(decodeMiniappContext(encoded)).toEqual(context);
  });

  it("still reads a token written as a `#suite=` fragment", () => {
    expect(decodeMiniappContext(`#suite=${encodeMiniappContext(context)}`)).toEqual(context);
  });

  it("returns null for a missing, malformed or incomplete token", () => {
    expect(decodeMiniappContext("")).toBeNull();
    expect(decodeMiniappContext("not-base64%%")).toBeNull();
    expect(decodeMiniappContext("eyJwYWNrSWQiOiJ4In0")).toBeNull();
  });

  it("keeps the two capability lists apart", () => {
    const decoded = decodeMiniappContext(encodeMiniappContext(context));
    expect(decoded?.capabilities).toContain("recents");
    expect(decoded?.declaredCapabilities).not.toContain("recents");
  });
});
