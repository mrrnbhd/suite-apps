import { describe, expect, it } from "@effect/vitest";

import { defineMiniapp, MINIAPP_CONTRACT_VERSION, type MiniappSource } from "./index.js";

describe("defineMiniapp", () => {
  it("returns the declaration unchanged so the build has one source", () => {
    const source = {
      id: "demo",
      name: "Demo",
      version: "0.1.0",
      entry: "index.html",
      contractVersion: MINIAPP_CONTRACT_VERSION,
      capabilities: ["documents"],
    } as const satisfies MiniappSource;

    expect(defineMiniapp(source)).toBe(source);
  });

  it("keeps literal command and document ids through inference", () => {
    const definition = defineMiniapp({
      id: "demo",
      name: "Demo",
      version: "0.1.0",
      entry: "index.html",
      contractVersion: MINIAPP_CONTRACT_VERSION,
      capabilities: ["documents", "commands"],
      documents: [
        {
          id: "note",
          format: "suite.demo.note",
          version: 1,
          mode: "multi",
        },
      ],
      contributions: {
        commands: [{ id: "demo.new", title: "New note", scope: "documents" }],
      },
    } as const);

    expect(definition.documents?.[0]?.format).toBe("suite.demo.note");
    expect(definition.contributions?.commands?.[0]?.id).toBe("demo.new");
  });
});
