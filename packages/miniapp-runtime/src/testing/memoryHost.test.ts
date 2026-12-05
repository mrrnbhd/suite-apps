import type { CommandProviderRequest } from "@suite/miniapp/contracts/commands";
import type { MenuSlots } from "@suite/miniapp/contracts/menu-bar";
import { describe, expect, it } from "vitest";
import {
  createMemoryPackHost,
  memoryCommands,
  memoryFileTree,
  memoryLifecycle,
  memoryMenuBar,
  memoryNotifications,
  memoryProjections,
  memoryRecent,
  memoryRecents,
  memoryStorage,
  memoryTheme,
} from "./index.js";

/**
 * The workbench's host is a `PackHost`, and each service is a real one.
 *
 * The compiler enforces the interface; these tests enforce the behaviour a
 * story relies on: a document written through the host reads back, a command
 * registered through the host runs, a menu publish reaches the bridge, and the
 * lifecycle emits when the host says it will.
 */
describe("createMemoryPackHost", () => {
  it("serves documents through the host's own service", async () => {
    const host = createMemoryPackHost({ packId: "canvas" });
    const created = await host.documents.create("Board");
    await host.documents.save(created.id, new Uint8Array([1, 2, 3]));
    const opened = await host.documents.open(created.id);
    expect(opened?.bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(host.supports("documents")).toBe(true);
    expect(host.supports("relay")).toBe(false);
  });

  it("narrows the capabilities it was given, not the ones it serves", () => {
    const host = createMemoryPackHost({ capabilities: ["documents"] });
    expect(host.info).toBeTypeOf("function");
    expect(host.supports("documents")).toBe(true);
    expect(host.supports("files")).toBe(false);
  });

  it("keeps storage, recents and theme behind their interfaces", async () => {
    const storage = memoryStorage({ density: "cozy" });
    const recents = memoryRecents([memoryRecent("canvas", "q3", "Q3 board")]);
    const theme = memoryTheme("dark", "compact", { "--ink": "#fff" });
    const host = createMemoryPackHost({ storage, recents, theme });

    await host.storage.set("density", "comfy");
    expect(await host.storage.get("density")).toBe("comfy");
    expect(await host.storage.keys()).toEqual(["density"]);
    expect((await host.recents.list())[0]?.name).toBe("Q3 board");
    expect(host.theme).toEqual({
      scheme: "dark",
      density: "compact",
      cssVariables: { "--ink": "#fff" },
    });
  });

  it("runs a command and answers a provider request through the host", async () => {
    const host = createMemoryPackHost();
    let ran = 0;
    host.commands.register({ id: "canvas.export", title: "Export", run: () => void ran++ });
    await host.commands.execute("canvas.export");
    expect(ran).toBe(1);

    host.commands.provide("canvas.search", (request) => ({
      ok: true,
      message: request.kind === "search" ? request.query : "not a search",
    }));
    const request: CommandProviderRequest = { kind: "search", query: "board", scope: "global" };
    await expect(host.commands.invoke("canvas.search", request)).resolves.toEqual({
      ok: true,
      message: "board",
    });
  });

  it("records notifications and only schedules them when permission allows", async () => {
    const notifications = memoryNotifications("denied");
    const host = createMemoryPackHost({ notifications });
    await expect(
      host.notifications.schedule({ id: "n1", title: "Review", at: 1 }),
    ).resolves.toEqual({ ok: false, permission: "denied", reason: "denied" });
    expect(notifications.scheduled).toHaveLength(0);

    notifications.permissionValue = "granted";
    await expect(
      host.notifications.schedule({ id: "n1", title: "Review", at: 1 }),
    ).resolves.toEqual({ ok: true, permission: "granted" });
    await host.notifications.cancel("n1");
    expect(notifications.cancelled).toEqual(["n1"]);
  });

  it("binds projections and menu slots the way the host calls them", async () => {
    const host = createMemoryPackHost();
    host.projections.register("canvas.reminders", async (document) => [
      {
        id: "r1",
        title: document.id,
        body: "Due",
        at: 1,
        deepLink: "suite://canvas/board/q3",
      },
    ]);
    const rows = await host.projections.project("canvas.reminders", {
      id: "q3",
      version: 1,
      read: async () => new Uint8Array(),
    });
    expect(rows[0]?.deepLink).toBe("suite://canvas/board/q3");

    const slots: MenuSlots = {
      format: "suite.menu-slots",
      title: "Q3 board",
      navigation: [],
      actions: [],
    };
    const pressed: string[] = [];
    host.menuBar.onAction((action) => pressed.push(action.id));
    host.menuBar.setSlots(slots);
    host.menuBar.press({ id: "canvas.export" });
    expect(host.menuBar.slots).toEqual(slots);
    expect(pressed).toEqual(["canvas.export"]);
  });

  it("flushes and suspends every listener, and routes a deep link", async () => {
    const lifecycle = memoryLifecycle();
    const host = createMemoryPackHost({ lifecycle });
    const seen: string[] = [];
    host.lifecycle.onSuspend(() => void seen.push("suspend"));
    host.lifecycle.onResume(() => void seen.push("resume"));
    host.lifecycle.onFlush(async () => void seen.push("flush"));
    host.onDeepLink((url) => seen.push(url));

    await host.lifecycle.suspend();
    host.lifecycle.resume();
    await host.lifecycle.flush();
    host.routeDeepLink("suite://canvas/board/q3");
    expect(seen).toEqual(["suspend", "resume", "flush", "suite://canvas/board/q3"]);
  });

  it("records the title and external links the pack asks for", async () => {
    const host = createMemoryPackHost({ packId: "canvas" });
    host.setTitle("Q3 board");
    await host.openExternal("https://suite.run");
    expect(host.titles).toEqual(["Q3 board"]);
    expect(host.external).toEqual(["https://suite.run"]);
    expect((await host.identity.pack()).packId).toBe("canvas");
  });

  it("writes, backs up and locks a file inside the pack root", async () => {
    const tree = memoryFileTree();
    await tree.mkdir("notes");
    await tree.write("notes/day.md", new TextEncoder().encode("hello"));
    expect(new TextDecoder().decode(await tree.read("notes/day.md"))).toBe("hello");
    expect((await tree.list())[0]?.kind).toBe("directory");

    const backup = await tree.backup("notes/day.md");
    expect(tree.files.has(backup)).toBe(true);
    const lock = await tree.lock("notes/day.md");
    expect(tree.locks.has("notes/day.md")).toBe(true);
    await lock.release();
    expect(tree.locks.size).toBe(0);
  });
});

describe("the memory doubles stay inspectable", () => {
  it("exposes the command and projection registrations by entry", () => {
    const commands = memoryCommands();
    commands.provide("canvas.scopes", async () => ({ ok: true }));
    expect(commands.providers.has("canvas.scopes")).toBe(true);
    const projections = memoryProjections();
    expect(projections.handlers.size).toBe(0);
    expect(memoryMenuBar().published).toEqual([]);
  });
});
