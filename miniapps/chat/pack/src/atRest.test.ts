import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import { memoryDocuments } from "@suite/miniapp-runtime/testing";
import { isEncryptedEnvelope } from "@suite/sync";
import type { ChatAtRest } from "./atRest.js";
import type { ConversationMeta } from "./schema.js";
import {
  createConversation,
  importConversation,
  openConversation,
  readExport,
} from "./runtime.js";

const meta: ConversationMeta = {
  id: "c1",
  title: "A private title",
  members: ["ada", "grace"],
  createdAt: "2026-12-05T09:00:00.000Z",
};

const atRest: ChatAtRest = {
  workspaceKey: Uint8Array.from({ length: 32 }, (_, index) => index + 1),
  workspaceId: "a".repeat(64),
};

describe("a conversation at rest", () => {
  it("writes ciphertext with no title or message body", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta, atRest));
    await Effect.runPromise(
      session.replica.document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: "a secret message",
      }),
    );
    await Effect.runPromise(session.save());

    const stored = documents.files.get("c1");
    expect(stored).toBeDefined();
    if (stored === undefined) return;
    expect(isEncryptedEnvelope(stored)).toBe(true);
    const text = new TextDecoder().decode(stored);
    expect(text).not.toContain("a secret message");
    expect(text).not.toContain("A private title");
  });

  it("reopens the document with the same workspace key", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta, atRest));
    await Effect.runPromise(
      session.replica.document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: "hello",
      }),
    );
    await Effect.runPromise(session.save());
    const reopened = await Effect.runPromise(openConversation(documents, "c1", atRest));
    expect(reopened.replica.getSnapshot()).toEqual(session.replica.getSnapshot());
  });

  it("refuses a plaintext document in an encrypted workspace", async () => {
    const documents = memoryDocuments();
    await Effect.runPromise(createConversation(documents, meta));
    const exit = await Effect.runPromiseExit(openConversation(documents, "c1", atRest));
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain("ChatAtRestError");
  });

  it("refuses the wrong workspace key", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta, atRest));
    await Effect.runPromise(session.save());
    const wrong = { ...atRest, workspaceKey: new Uint8Array(32).fill(9) };
    const exit = await Effect.runPromiseExit(openConversation(documents, "c1", wrong));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("exports plaintext and imports it into a sealed document", async () => {
    const documents = memoryDocuments();
    const session = await Effect.runPromise(createConversation(documents, meta, atRest));
    await Effect.runPromise(
      session.replica.document.appendMessage({
        id: "m1",
        author: "ada",
        sentAt: "2026-12-05T10:00:00.000Z",
        body: "carry me",
      }),
    );
    const exported = await Effect.runPromise(session.export());
    const decoded = await Effect.runPromise(readExport(exported));
    expect(decoded.messages[0]?.body).toBe("carry me");

    const imported = await Effect.runPromise(
      importConversation(documents, "c2", exported, atRest),
    );
    const stored = documents.files.get("c2");
    expect(stored !== undefined && isEncryptedEnvelope(stored)).toBe(true);
    expect(imported.replica.getSnapshot().messages[0]?.body).toBe("carry me");
  });
});
