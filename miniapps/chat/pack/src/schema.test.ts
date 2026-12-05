import { Effect, Exit } from "effect";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  CHAT_FORMAT,
  CHAT_SCHEMA_VERSION,
  type ChatMessage,
  type ConversationSnapshot,
  decodeConversation,
  encodeConversation,
  migrateChatSnapshot,
  parseConversationText,
  serializeConversation,
  sortMessages,
} from "./schema.js";

function message(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    author: "ada",
    sentAt: "2026-12-05T10:00:00.000Z",
    body: "hello",
    sequence: 0,
    ...overrides,
  };
}

function snapshot(messages: ChatMessage[] = [message()]): ConversationSnapshot {
  return {
    format: CHAT_FORMAT,
    version: CHAT_SCHEMA_VERSION,
    meta: {
      id: "c1",
      title: "Ada and Grace",
      members: ["ada", "grace"],
      createdAt: "2026-12-05T09:00:00.000Z",
    },
    messages,
  };
}

describe("the conversation schema", () => {
  it("round-trips a snapshot through encode and decode", async () => {
    const original = snapshot([message(), message({ id: "m2", sequence: 1, body: "hi" })]);
    const encoded = await Effect.runPromise(encodeConversation(original));
    const decoded = await Effect.runPromise(decodeConversation(encoded));
    expect(decoded).toEqual(original);
  });

  it("round-trips through the exported text", async () => {
    const original = snapshot();
    const text = await Effect.runPromise(serializeConversation(original));
    const decoded = await Effect.runPromise(parseConversationText(text));
    expect(decoded).toEqual(original);
  });

  it("migrates a v0 draft by assigning the explicit sequence", async () => {
    const legacy = {
      version: 0,
      meta: snapshot().meta,
      messages: [
        { id: "m1", author: "ada", sentAt: "2026-12-05T10:00:00.000Z", body: "one" },
        { id: "m2", author: "grace", sentAt: "2026-12-05T10:01:00.000Z", body: "two" },
      ],
    };
    const migrated = await Effect.runPromise(migrateChatSnapshot(legacy));
    expect(migrated.format).toBe(CHAT_FORMAT);
    expect(migrated.version).toBe(CHAT_SCHEMA_VERSION);
    expect(migrated.messages.map((entry) => entry.sequence)).toEqual([0, 1]);
    expect(migrated.messages.map((entry) => entry.id)).toEqual(["m1", "m2"]);
  });

  it("refuses a version this build does not read", async () => {
    const exit = await Effect.runPromiseExit(decodeConversation({ ...snapshot(), version: 99 }));
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      expect(String(exit.cause)).toContain("newer than this build reads");
    }
  });

  it("refuses duplicate message ids", async () => {
    const duplicate = snapshot([message(), message({ id: "m1", sequence: 1 })]);
    const exit = await Effect.runPromiseExit(decodeConversation(duplicate));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("refuses a message with no sequence", async () => {
    const exit = await Effect.runPromiseExit(
      decodeConversation({
        ...snapshot(),
        messages: [{ id: "m1", author: "ada", sentAt: "2026-12-05T10:00:00.000Z", body: "hi" }],
      }),
    );
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("orders by sequence first, then sentAt, then id", () => {
    const messages = [
      message({ id: "b", sequence: 1, sentAt: "2026-12-05T10:00:00.000Z" }),
      message({ id: "a", sequence: 0, sentAt: "2026-12-05T10:05:00.000Z" }),
      message({ id: "c", sequence: 1, sentAt: "2026-12-05T09:59:00.000Z" }),
      message({ id: "d", sequence: 1, sentAt: "2026-12-05T10:00:00.000Z" }),
    ];
    expect(sortMessages(messages).map((entry) => entry.id)).toEqual(["a", "c", "b", "d"]);
  });

  it("keeps a stable, total order for any generated set", () => {
    const messageArbitrary = fc.record({
      id: fc.string({ minLength: 1, maxLength: 12 }),
      author: fc.string({ minLength: 1, maxLength: 12 }),
      sentAt: fc.constantFrom(
        "2026-12-05T09:00:00.000Z",
        "2026-12-05T10:00:00.000Z",
        "2026-12-05T11:00:00.000Z",
      ),
      body: fc.string(),
      sequence: fc.integer({ min: 0, max: 5 }),
    });

    fc.assert(
      fc.property(fc.array(messageArbitrary, { maxLength: 40 }), (messages) => {
        const sorted = sortMessages(messages);
        expect(sortMessages(sorted)).toEqual(sorted);
        for (let index = 1; index < sorted.length; index += 1) {
          const previous = sorted[index - 1];
          const next = sorted[index];
          if (previous === undefined || next === undefined) return false;
          if (previous.sequence !== next.sequence) {
            if (previous.sequence > next.sequence) return false;
          } else if (previous.sentAt !== next.sentAt) {
            if (previous.sentAt > next.sentAt) return false;
          } else if (previous.id > next.id) {
            return false;
          }
        }
        return true;
      }),
    );
  });

  it("round-trips every generated valid snapshot", async () => {
    const messageArbitrary = fc.record({
      id: fc.string({ minLength: 1, maxLength: 12 }),
      author: fc.string({ minLength: 1, maxLength: 12 }),
      sentAt: fc.string({ minLength: 1, maxLength: 30 }),
      body: fc.string(),
      sequence: fc.integer({ min: 0, max: 10 }),
      replyTo: fc.option(fc.string({ minLength: 1, maxLength: 12 }), { nil: undefined }),
    });
    const snapshotArbitrary = fc
      .array(messageArbitrary, { maxLength: 30 })
      .map((messages) => {
        const seen = new Set<string>();
        const unique = messages.filter((entry) => {
          if (seen.has(entry.id)) return false;
          seen.add(entry.id);
          return true;
        });
        return snapshot(unique);
      });

    await fc.assert(
      fc.asyncProperty(snapshotArbitrary, async (original) => {
        const encoded = await Effect.runPromise(encodeConversation(original));
        const decoded = await Effect.runPromise(decodeConversation(encoded));
        expect(decoded).toEqual(original);
      }),
      { numRuns: 50 },
    );
  });
});
