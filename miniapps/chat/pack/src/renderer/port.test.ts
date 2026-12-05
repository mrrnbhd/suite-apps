import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { memoryDocuments } from "@suite/miniapp-runtime/testing";
import { createConversation, openConversation } from "../runtime.js";
import { createRuntimeChatPort } from "./port.js";
import { testFilesService } from "./test/files.js";

const meta = {
  id: "c1",
  title: "Ada and Grace",
  members: ["ada", "grace"],
  createdAt: "2026-12-05T09:00:00.000Z",
};

describe("the runtime port's file controls", () => {
  it("exports plaintext JSON and imports it as a new conversation", async () => {
    const documents = memoryDocuments();
    const files = testFilesService();
    const session = await Effect.runPromise(createConversation(documents, meta));
    await Effect.runPromise(
      session.replica.document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: "hello",
      }),
    );
    const port = createRuntimeChatPort({
      documents,
      files,
    });
    await Effect.runPromise(port.load());

    const exported = await Effect.runPromise(port.exportConversation("c1"));
    expect(exported.files?.message).toContain("plaintext");
    expect(files.saved).toHaveLength(1);
    const text = new TextDecoder().decode(files.saved[0]?.bytes);
    expect(text).toContain('"format": "suite.chat.conversation"');

    files.openQueue.push(files.saved[0]?.bytes ?? new Uint8Array());
    const imported = await Effect.runPromise(port.importConversation());
    expect(imported.files?.message).toContain("Imported");
    expect(documents.files.size).toBe(2);
    const importedId = [...documents.files.keys()].find((id) => id !== "c1");
    expect(importedId).toBeDefined();
    if (importedId !== undefined) {
      const opened = await Effect.runPromise(openConversation(documents, importedId));
      expect(opened.replica.getSnapshot().meta.id).toBe(importedId);
    }
  });

  it("refuses a damaged import without creating a document or touching the open one", async () => {
    const documents = memoryDocuments();
    const files = testFilesService();
    const session = await Effect.runPromise(createConversation(documents, meta));
    await Effect.runPromise(
      session.replica.document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: "keep me",
      }),
    );
    const before = new Uint8Array(documents.files.get("c1") ?? new Uint8Array());
    const port = createRuntimeChatPort({
      documents,
      files,
    });
    await Effect.runPromise(port.load());

    files.openQueue.push(new TextEncoder().encode("this is not a conversation"));
    const exit = await Effect.runPromiseExit(port.importConversation());
    expect(exit._tag).toBe("Failure");
    expect(documents.files.size).toBe(1);
    expect(documents.files.get("c1")).toEqual(before);
  });
  it("removes the empty document when an import cannot be saved", async () => {
    const documents = memoryDocuments();
    const files = testFilesService();
    const session = await Effect.runPromise(createConversation(documents, meta));
    await Effect.runPromise(
      session.replica.document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: "keep me",
      }),
    );
    const exported = await Effect.runPromise(session.export());
    const failing = {
      ...documents,
      async save() {
        throw new Error("the disk is full");
      },
    };
    const port = createRuntimeChatPort({ documents: failing, files });
    await Effect.runPromise(port.load());

    files.openQueue.push(exported);
    const exit = await Effect.runPromiseExit(port.importConversation());
    expect(exit._tag).toBe("Failure");
    expect(documents.files.size).toBe(1);
  });

});
