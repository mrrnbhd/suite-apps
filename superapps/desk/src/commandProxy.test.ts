import type { CommandOutcome } from "@suite/miniapp/contracts";
import { describe, expect, it, vi } from "vitest";
import type { CommandListing, ScopeView, SearchView } from "./commandBroker.js";
import { type CommandProxyOperations, routeOverlayCommand } from "./commandProxy.js";

const listing: CommandListing = {
  commands: [],
  apps: [],
  recent: [],
  notice: null,
};

const search: SearchView = { ok: true, hits: [], message: null };

const items: ScopeView = {
  ok: true,
  scopes: [],
  items: [],
  ageMs: null,
  stale: false,
  placeholder: false,
  message: null,
};

const outcome: CommandOutcome = { ok: true, message: "Done." };

function operations(): CommandProxyOperations {
  return {
    listing: vi.fn(() => listing),
    search: vi.fn(async () => search),
    items: vi.fn(async () => items),
    invoke: vi.fn(async () => outcome),
    capture: vi.fn(async () => outcome),
    openItem: vi.fn(async () => outcome),
    openLink: vi.fn(async () => undefined),
    clearRecents: vi.fn(() => listing),
  };
}

function expectNoCalls(ops: CommandProxyOperations): void {
  for (const operation of Object.values(ops)) {
    expect(operation).not.toHaveBeenCalled();
  }
}

describe("the overlay command proxy", () => {
  it("routes a valid listing to the same helper the chrome channel uses", () => {
    const ops = operations();
    const request = {
      method: "list",
      query: "task",
      mode: "command",
      miniappId: null,
      scope: "global",
    } as const;

    expect(routeOverlayCommand(request, ops)).toBe(listing);
    expect(ops.listing).toHaveBeenCalledWith("task");
    expect(ops.search).not.toHaveBeenCalled();
  });

  it("answers undefined and calls nothing for a malformed request", () => {
    const ops = operations();

    expect(routeOverlayCommand({ method: "list", query: 1 }, ops)).toBeUndefined();
    expect(routeOverlayCommand(null, ops)).toBeUndefined();
    expect(
      routeOverlayCommand({ method: "open-hit", link: "https://example.com" }, ops),
    ).toBeUndefined();
    expectNoCalls(ops);
  });

  it("invokes with the quick-capture arguments and answers whether to clear", async () => {
    const ops = operations();
    const answer = await routeOverlayCommand(
      { method: "invoke", commandId: "planner.quick-task", scope: "today", text: "Buy milk" },
      ops,
    );

    expect(ops.invoke).toHaveBeenCalledWith("planner.quick-task", "today", {
      title: "Buy milk",
    });
    expect(answer).toEqual({ outcome, clearQuery: true });
  });

  it("sends no arguments and clears nothing for another command", async () => {
    const ops = operations();
    const answer = await routeOverlayCommand(
      { method: "invoke", commandId: "desk.home", scope: "global", text: "anything" },
      ops,
    );

    expect(ops.invoke).toHaveBeenCalledWith("desk.home", "global", {});
    expect(answer).toEqual({ outcome, clearQuery: false });
  });

  it("captures the typed line under the title key", async () => {
    const ops = operations();
    await routeOverlayCommand(
      { method: "capture", miniappId: "planner", scopeId: "today", text: "Buy milk" },
      ops,
    );

    expect(ops.capture).toHaveBeenCalledWith("planner", "today", { title: "Buy milk" });
  });

  it("opens only the suite link it was handed", async () => {
    const ops = operations();
    await routeOverlayCommand({ method: "open-hit", link: "suite://planner/today/1" }, ops);
    expect(ops.openLink).toHaveBeenCalledWith("suite://planner/today/1");

    const refused = operations();
    expect(
      routeOverlayCommand({ method: "open-hit", link: "file:///etc" }, refused),
    ).toBeUndefined();
    expect(refused.openLink).not.toHaveBeenCalled();
  });

  it("passes the item limit and routes the remaining operations", async () => {
    const ops = operations();
    await routeOverlayCommand(
      { method: "items", miniappId: "planner", scopeId: "today", limit: 60 },
      ops,
    );
    expect(ops.items).toHaveBeenCalledWith("planner", "today", 60);

    expect(routeOverlayCommand({ method: "clear-recents" }, ops)).toBe(listing);
    expect(ops.clearRecents).toHaveBeenCalled();
  });
});
