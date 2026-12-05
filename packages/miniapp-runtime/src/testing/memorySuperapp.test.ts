import type { CommandProviderRequest } from "@suite/miniapp/contracts/commands";
import type { MenuSlots } from "@suite/miniapp/contracts/menu-bar";
import { describe, expect, it } from "vitest";
import {
  createMemorySuperappServices,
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
 * The workbench's superapp is a `SuperappServices`, and each service is a real one.
 *
 * The compiler enforces the interface; these tests enforce the behaviour a
 * story relies on: a document written through the superapp reads back, a command
 * registered through the superapp runs, a menu publish reaches the bridge, and the
 * lifecycle emits when the superapp says it will.
 */
describe("createMemorySuperappServices", () => {
  it("serves documents through the superapp's own service", async () => {
    const superapp = createMemorySuperappServices({ miniappId: "canvas" });
    const created = await superapp.documents.create("Board");
    await superapp.documents.save(created.id, new Uint8Array([1, 2, 3]));
    const opened = await superapp.documents.open(created.id);
    expect(opened?.bytes).toEqual(new Uint8Array([1, 2, 3]));
    expect(superapp.supports("documents")).toBe(true);
    expect(superapp.supports("relay")).toBe(false);
  });

  it("narrows the capabilities it was given, not the ones it serves", () => {
    const superapp = createMemorySuperappServices({ capabilities: ["documents"] });
    expect(superapp.info).toBeTypeOf("function");
    expect(superapp.supports("documents")).toBe(true);
    expect(superapp.supports("files")).toBe(false);
  });

  it("keeps storage, recents and theme behind their interfaces", async () => {
    const storage = memoryStorage({ density: "cozy" });
    const recents = memoryRecents([memoryRecent("canvas", "q3", "Q3 board")]);
    const theme = memoryTheme("dark", "compact", { "--ink": "#fff" });
    const superapp = createMemorySuperappServices({ storage, recents, theme });

    await superapp.storage.set("density", "comfy");
    expect(await superapp.storage.get("density")).toBe("comfy");
    expect(await superapp.storage.keys()).toEqual(["density"]);
    expect((await superapp.recents.list())[0]?.name).toBe("Q3 board");
    expect(superapp.theme).toEqual({
      scheme: "dark",
      density: "compact",
      cssVariables: { "--ink": "#fff" },
    });
  });

  it("runs a command and answers a provider request through the superapp", async () => {
    const superapp = createMemorySuperappServices();
    let ran = 0;
    superapp.commands.register({ id: "canvas.export", title: "Export", run: () => void ran++ });
    await superapp.commands.execute("canvas.export");
    expect(ran).toBe(1);

    superapp.commands.provide("canvas.search", (request) => ({
      ok: true,
      message: request.kind === "search" ? request.query : "not a search",
    }));
    const request: CommandProviderRequest = { kind: "search", query: "board", scope: "global" };
    await expect(superapp.commands.invoke("canvas.search", request)).resolves.toEqual({
      ok: true,
      message: "board",
    });
  });

  it("records notifications and only schedules them when permission allows", async () => {
    const notifications = memoryNotifications("denied");
    const superapp = createMemorySuperappServices({ notifications });
    await expect(
      superapp.notifications.schedule({ id: "n1", title: "Review", at: 1 }),
    ).resolves.toEqual({ ok: false, permission: "denied", reason: "denied" });
    expect(notifications.scheduled).toHaveLength(0);

    notifications.permissionValue = "granted";
    await expect(
      superapp.notifications.schedule({ id: "n1", title: "Review", at: 1 }),
    ).resolves.toEqual({ ok: true, permission: "granted" });
    await superapp.notifications.cancel("n1");
    expect(notifications.cancelled).toEqual(["n1"]);
  });

  it("binds projections and menu slots the way the superapp calls them", async () => {
    const superapp = createMemorySuperappServices();
    superapp.projections.register("canvas.reminders", async (document) => [
      {
        id: "r1",
        title: document.id,
        body: "Due",
        at: 1,
        deepLink: "suite://canvas/board/q3",
      },
    ]);
    const rows = await superapp.projections.project("canvas.reminders", {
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
    superapp.menuBar.onAction((action) => pressed.push(action.id));
    superapp.menuBar.setSlots(slots);
    superapp.menuBar.press({ id: "canvas.export" });
    expect(superapp.menuBar.slots).toEqual(slots);
    expect(pressed).toEqual(["canvas.export"]);
  });

  it("flushes and suspends every listener, and routes a deep link", async () => {
    const lifecycle = memoryLifecycle();
    const superapp = createMemorySuperappServices({ lifecycle });
    const seen: string[] = [];
    superapp.lifecycle.onSuspend(() => void seen.push("suspend"));
    superapp.lifecycle.onResume(() => void seen.push("resume"));
    superapp.lifecycle.onFlush(async () => void seen.push("flush"));
    superapp.onDeepLink((url) => seen.push(url));

    await superapp.lifecycle.suspend();
    superapp.lifecycle.resume();
    await superapp.lifecycle.flush();
    superapp.routeDeepLink("suite://canvas/board/q3");
    expect(seen).toEqual(["suspend", "resume", "flush", "suite://canvas/board/q3"]);
  });

  it("records the title and external links the miniapp asks for", async () => {
    const superapp = createMemorySuperappServices({ miniappId: "canvas" });
    superapp.setTitle("Q3 board");
    await superapp.openExternal("https://suite.run");
    expect(superapp.titles).toEqual(["Q3 board"]);
    expect(superapp.external).toEqual(["https://suite.run"]);
    expect((await superapp.identity.miniapp()).miniappId).toBe("canvas");
  });

  it("writes, backs up and locks a file inside the miniapp root", async () => {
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
