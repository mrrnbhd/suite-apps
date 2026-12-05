import { describe, expect, it } from "vitest";
import {
  commandClearsQuery,
  commandInvocationArgs,
  isOverlayCommand,
  isOverlayDescriptor,
  type OverlayDescriptor,
} from "./shared.js";

const command: OverlayDescriptor = {
  kind: "command",
  trigger: "command",
  payload: { activeMiniappId: "planner" },
};

describe("the command descriptor", () => {
  it("accepts the display-only payload, with or without an active miniapp", () => {
    expect(isOverlayDescriptor(command)).toBe(true);
    expect(isOverlayDescriptor({ ...command, payload: { activeMiniappId: null } })).toBe(true);
  });

  it("rejects a non-string, non-null active miniapp and a different trigger", () => {
    expect(isOverlayDescriptor({ ...command, payload: { activeMiniappId: 7 } })).toBe(false);
    expect(isOverlayDescriptor({ ...command, payload: {} })).toBe(false);
    expect(isOverlayDescriptor({ ...command, payload: null })).toBe(false);
    expect(isOverlayDescriptor({ ...command, trigger: "settings" })).toBe(false);
    expect(isOverlayDescriptor({ ...command, kind: "unknown" })).toBe(false);
  });
});

describe("the overlay command request", () => {
  it("accepts every request the surface can send", () => {
    for (const request of [
      { method: "list", query: "task", mode: "command", miniappId: null, scope: "global" },
      { method: "search", query: "task", scope: "global" },
      { method: "items", miniappId: "planner", scopeId: "today", limit: 20 },
      { method: "invoke", commandId: "planner.quick-task", scope: "today", text: "Buy milk" },
      { method: "capture", miniappId: "planner", scopeId: "today", text: "Buy milk" },
      {
        method: "open-item",
        miniappId: "planner",
        scopeId: "today",
        itemId: "planner.item.1",
      },
      { method: "open-hit", link: "suite://planner/today/1" },
      { method: "clear-recents" },
    ]) {
      expect(isOverlayCommand(request)).toBe(true);
    }
  });

  it("refuses a malformed shape before it could reach the service", () => {
    for (const request of [
      null,
      {},
      { method: "unknown" },
      { method: "list", query: 1, mode: "command", miniappId: null, scope: "global" },
      { method: "list", query: "task", mode: "lost", miniappId: null, scope: "global" },
      { method: "search", query: "task" },
      { method: "items", miniappId: "planner", scopeId: "today", limit: "20" },
      { method: "items", miniappId: "planner", scopeId: "today", limit: Number.NaN },
      { method: "invoke", commandId: "planner.quick-task", scope: "today" },
      { method: "capture", miniappId: "planner", scopeId: "today" },
      { method: "open-item", miniappId: "planner", scopeId: "today", itemId: 4 },
      { method: "open-hit", link: "https://example.com" },
    ]) {
      expect(isOverlayCommand(request)).toBe(false);
    }
  });
});

describe("the quick-capture rule", () => {
  it("sends Planner's typed line as the title", () => {
    expect(commandInvocationArgs("planner.quick-task", "Buy milk")).toEqual({ title: "Buy milk" });
  });

  it("sends no argument for an empty line or another command", () => {
    expect(commandInvocationArgs("planner.quick-task", "")).toEqual({});
    expect(commandInvocationArgs("desk.home", "Buy milk")).toEqual({});
  });

  it("clears only a successful quick task", () => {
    expect(commandClearsQuery("planner.quick-task", { ok: true })).toBe(true);
    expect(commandClearsQuery("planner.quick-task", { ok: false })).toBe(false);
    expect(commandClearsQuery("planner.quick-task", undefined)).toBe(false);
    expect(commandClearsQuery("desk.home", { ok: true })).toBe(false);
  });
});
