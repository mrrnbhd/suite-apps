import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { FilesService } from "@suite/miniapp-runtime";
import { memoryDocuments, memoryFiles } from "@suite/miniapp-runtime/testing";
import { createConversation } from "../runtime.js";
import { createRuntimeChatPort } from "./port.js";

const meta = {
  id: "c1",
  title: "Ada and Grace",
  members: ["ada", "grace"],
  createdAt: "2026-12-05T09:00:00.000Z",
};

describe("the runtime port's file controls", () => {
  it("exports plaintext JSON and imports it as a new conversation", async () => {
    const documents = memoryDocuments();
    const files = memoryFiles();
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
      files: files as FilesService,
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
  });

  it("refuses a damaged import without creating a document or touching the open one", async () => {
    const documents = memoryDocuments();
    const files = memoryFiles();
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
      files: files as FilesService,
    });
    await Effect.runPromise(port.load());

    files.openQueue.push(new TextEncoder().encode("this is not a conversation"));
    const exit = await Effect.runPromiseExit(port.importConversation());
    expect(exit._tag).toBe("Failure");
    expect(documents.files.size).toBe(1);
    expect(documents.files.get("c1")).toEqual(before);
  });
});
