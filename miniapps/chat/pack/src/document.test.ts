import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { ChatDocument } from "./document.js";
import type { ConversationMeta, NewChatMessage } from "./schema.js";

const meta: ConversationMeta = {
  id: "c1",
  title: "Ada and Grace",
  members: ["ada", "grace"],
  createdAt: "2026-12-05T09:00:00.000Z",
};

function input(overrides: Partial<NewChatMessage> = {}): NewChatMessage {
  return {
    id: "m1",
    author: "ada",
    sentAt: "2026-12-05T10:00:00.000Z",
    body: "hello",
    ...overrides,
  };
}

describe("ChatDocument", () => {
  it("appends messages with an explicit sequence", async () => {
    const document = await Effect.runPromise(ChatDocument.create(meta));
    await Effect.runPromise(document.appendMessage(input()));
    await Effect.runPromise(document.appendMessage(input({ id: "m2", body: "second" })));
    expect(document.getSnapshot().messages).toMatchObject([
      { id: "m1", sequence: 0 },
      { id: "m2", sequence: 1 },
    ]);
  });

  it("reloads a snapshot in the same order even when sentAt disagrees", async () => {
    const document = await Effect.runPromise(ChatDocument.create(meta));
    await Effect.runPromise(
      document.appendMessage(input({ id: "first", sentAt: "2026-12-05T12:00:00.000Z" })),
    );
    await Effect.runPromise(
      document.appendMessage(input({ id: "second", sentAt: "2026-12-05T08:00:00.000Z" })),
    );

    const reloaded = await Effect.runPromise(ChatDocument.fromSnapshot(document.snapshot()));
    expect(reloaded.getSnapshot()).toEqual(document.getSnapshot());
    expect(reloaded.getSnapshot().messages.map((message) => message.id)).toEqual([
      "first",
      "second",
    ]);
  });

  it("rejects a duplicate message id", async () => {
    const document = await Effect.runPromise(ChatDocument.create(meta));
    await Effect.runPromise(document.appendMessage(input()));
    const exit = await Effect.runPromiseExit(document.appendMessage(input({ body: "again" })));
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      expect(String(exit.cause)).toContain("DuplicateMessageError");
    }
    expect(document.getSnapshot().messages).toHaveLength(1);
  });

  it("refuses to open bytes that are not a Loro snapshot", async () => {
    const exit = await Effect.runPromiseExit(ChatDocument.fromSnapshot(new Uint8Array([1, 2, 3])));
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      expect(String(exit.cause)).toContain("ChatDocumentError");
    }
  });

  it("rebuilds a document from a decoded snapshot", async () => {
    const document = await Effect.runPromise(ChatDocument.create(meta));
    await Effect.runPromise(document.appendMessage(input()));
    const rebuilt = await Effect.runPromise(
      ChatDocument.fromConversation(document.getSnapshot()),
    );
    expect(rebuilt.getSnapshot()).toEqual(document.getSnapshot());
  });
});
