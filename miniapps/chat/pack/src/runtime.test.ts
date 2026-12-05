import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { memoryDocuments } from "@suite/miniapp-runtime/testing";
import type { ConversationMeta } from "./schema.js";
import {
  createConversation,
  importConversation,
  openConversation,
  readExport,
} from "./runtime.js";

const meta: ConversationMeta = {
  id: "c1",
  title: "Ada and Grace",
  members: ["ada", "grace"],
  createdAt: "2026-12-05T09:00:00.000Z",
};

function message(id: string, sentAt: string, body: string) {
  return { id, author: "ada", sentAt, body };
}

describe("the conversation runtime", () => {
  it("opens, edits, saves, reloads and sees identical order", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta));

    await Effect.runPromise(
      session.replica.document.appendMessage(
        message("m1", "2026-12-05T12:00:00.000Z", "first"),
      ),
    );
    await Effect.runPromise(
      session.replica.document.appendMessage(
        message("m2", "2026-12-05T08:00:00.000Z", "second"),
      ),
    );
    await Effect.runPromise(session.save());

    expect(documents.files.has("c1")).toBe(true);

    const reopened = await Effect.runPromise(openConversation(documents, "c1"));
    expect(reopened.replica.getSnapshot()).toEqual(session.replica.getSnapshot());
    expect(reopened.replica.getSnapshot().messages.map((entry) => entry.id)).toEqual(["m1", "m2"]);
  });

  it("exports and re-imports a conversation with the same messages", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta));
    await Effect.runPromise(
      session.replica.document.appendMessage(
        message("m1", "2026-12-05T10:00:00.000Z", "hello"),
      ),
    );
    await Effect.runPromise(
      session.replica.document.appendMessage(
        message("m2", "2026-12-05T10:01:00.000Z", "there"),
      ),
    );

    const exported = await Effect.runPromise(session.export());
    const decoded = await Effect.runPromise(readExport(exported));
    expect(decoded.messages).toEqual(session.replica.getSnapshot().messages);

    const imported = await Effect.runPromise(importConversation(documents, "c2", exported));
    expect(imported.replica.getSnapshot().messages).toEqual(
      session.replica.getSnapshot().messages,
    );
    expect(documents.files.has("c2")).toBe(true);
  });

  it("writes an exported conversation as readable JSON", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta));
    const exported = await Effect.runPromise(session.export());
    const text = new TextDecoder().decode(exported);
    expect(text).toContain('"format": "suite.chat.conversation"');
    expect(text).toContain('"version": 1');
  });

  it("refuses to open a conversation the superapp does not have", async () => {
    const documents = memoryDocuments();
    const exit = await Effect.runPromiseExit(openConversation(documents, "missing"));
    expect(exit._tag).toBe("Failure");
    if (exit._tag === "Failure") {
      expect(String(exit.cause)).toContain("ChatDocumentNotFound");
    }
  });
});
