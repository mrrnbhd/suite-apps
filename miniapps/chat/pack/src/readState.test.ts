import { Effect, Option } from "effect";
import { describe, expect, it } from "vitest";

import { memoryDocuments, memoryStorage } from "@suite/miniapp-runtime/testing";
import { loadReadState, readStateKey, saveReadState } from "./readState.js";
import { createConversation } from "./runtime.js";

describe("per-device read state", () => {
  it("stays out of the shared document and export", async () => {
    const store = memoryStorage();
    const documents = memoryDocuments();
    const session = await Effect.runPromise(
      createConversation(documents, {
        id: "c1",
        title: "Ada and Grace",
        members: ["ada", "grace"],
        createdAt: "2026-12-05T09:00:00.000Z",
      }),
    );
    await Effect.runPromise(
      saveReadState(store, {
        conversationId: "c1",
        lastReadMessageId: "m2",
        readAt: "2026-12-05T10:05:00.000Z",
      }),
    );
    const loaded = await Effect.runPromise(loadReadState(store, "c1"));
    expect(Option.isSome(loaded)).toBe(true);
    if (Option.isSome(loaded)) {
      expect(loaded.value.lastReadMessageId).toBe("m2");
    }
    expect(store.values.get(readStateKey("c1"))).toContain("m2");

    const exported = new TextDecoder().decode(await Effect.runPromise(session.export()));
    expect(exported).not.toContain("lastReadMessageId");
    expect(exported).not.toContain("readAt");
  });

  it("answers none for a conversation this device has not read", async () => {
    const store = memoryStorage();
    const loaded = await Effect.runPromise(loadReadState(store, "c1"));
    expect(Option.isNone(loaded)).toBe(true);
  });

  it("refuses a read-state record that is not the declared shape", async () => {
    const store = memoryStorage({ [readStateKey("c1")]: JSON.stringify({ conversationId: "c1" }) });
    const exit = await Effect.runPromiseExit(loadReadState(store, "c1"));
    expect(exit._tag).toBe("Failure");
  });
});
