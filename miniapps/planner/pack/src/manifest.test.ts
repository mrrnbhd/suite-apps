import { describe, expect, it } from "@effect/vitest";

import manifestText from "../miniapp.json?raw";
import { plannerMiniapp } from "./contract";
import { SCHEMA_VERSION, WORKSPACE_FILE_FORMAT } from "./core/index.js";

/**
 * The source manifest, the signed file and Planner's document layer agree.
 *
 * The host stamps the envelope with the version the manifest declares, and the
 * pack reads a payload with the schema its core writes. A drift between the two
 * numbers would make the host refuse a document the pack can read, or accept one
 * it cannot, so this test reads the manifest the build signs and compares it to
 * the typed declaration beside it. The build reads `miniapp.json`; this test is the
 * thing that stops the two from drifting.
 */
const manifest = JSON.parse(manifestText) as unknown;

describe("Planner's declared document", () => {
  it("matches the contract the miniapp declares", () => {
    expect(manifest).toEqual(plannerMiniapp);
  });

  it("declares the one workspace format its core writes at the current schema", () => {
    expect(plannerMiniapp.documents).toEqual([
      {
        id: "workspace",
        format: WORKSPACE_FILE_FORMAT,
        version: SCHEMA_VERSION,
        name: { singular: "Planner", plural: "Planners" },
        mode: "multi",
        projection: "reminders",
      },
    ]);
  });

  it("declares the one document sync covers", () => {
    expect(plannerMiniapp.sync).toEqual({ documents: ["workspace"] });
  });

  it("asks the host only for what it uses", () => {
    // `documents` holds the workspace; `files` is the picker and the pack's own sync
    // state; `notifications` lets the host invoke the reminder projection; `recents`
    // lists this pack's other documents. `commands` is optional: Desk serves the
    // Command Surface provider, and a host without it (Go until #227) runs the same
    // pack without offering commands. Sync is optional for the same reason (S7.1):
    // Desk serves the `relay` frame transport, and a phone without one runs the
    // same pack as a local-only planner. It never asks for a general network.
    expect(plannerMiniapp.capabilities).toEqual([
      "documents",
      "files",
      "notifications",
      "recents",
    ]);
    expect(plannerMiniapp.optionalCapabilities).toEqual(["relay", "commands"]);
  });

  it("declares the command and scope providers the pack binds", () => {
    expect(plannerMiniapp.contributions?.providers).toEqual([
      { kind: "commands", entry: "commands", scopes: ["global"] },
      { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
    ]);
    expect(
      plannerMiniapp.contributions?.commands?.map((command) => command.id),
    ).toEqual([
      "planner.quick-task",
      "planner.complete-task",
      "planner.move-task",
      "planner.schedule-task",
      "planner.today",
      "planner.inbox",
    ]);
    for (const command of plannerMiniapp.contributions?.commands ?? []) {
      expect(command.provider).toBe("commands");
    }
  });
});
