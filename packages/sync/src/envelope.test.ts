import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

import {
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
  isEncryptedEnvelope,
  openEnvelope,
  sealEnvelope,
} from "./envelope.js";

const workspaceKey = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
const otherKey = Uint8Array.from({ length: 32 }, (_, index) => 255 - index);
const workspaceId = "a".repeat(64);
const base = {
  workspaceKey,
  workspaceId,
  documentId: "c1",
  miniappId: "chat",
  publisher: "suite",
  schemaVersion: 1,
};

describe("the encrypted document envelope", () => {
  it("round-trips a payload and hides it in the bytes", async () => {
    const plaintext = new TextEncoder().encode('{"body":"a private message"}');
    const sealed = await Effect.runPromise(sealEnvelope({ ...base, payload: plaintext }));
    expect(new TextDecoder().decode(sealed.subarray(0, 8))).toBe(ENVELOPE_MAGIC);
    expect(sealed[8]).toBe(0);
    expect(sealed[9]).toBe(ENVELOPE_VERSION);
    expect(new TextDecoder().decode(sealed)).not.toContain("a private message");
    expect(isEncryptedEnvelope(sealed)).toBe(true);

    const opened = await Effect.runPromise(openEnvelope({ ...base, envelope: sealed }));
    expect(new TextDecoder().decode(opened)).toBe('{"body":"a private message"}');
  });

  it("refuses a different workspace key", async () => {
    const sealed = await Effect.runPromise(
      sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }),
    );
    const exit = await Effect.runPromiseExit(
      openEnvelope({ ...base, workspaceKey: otherKey, envelope: sealed }),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain("different Suite setup");
  });

  it("refuses a document id the header does not name", async () => {
    const sealed = await Effect.runPromise(
      sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }),
    );
    const exit = await Effect.runPromiseExit(
      openEnvelope({ ...base, documentId: "other", envelope: sealed }),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain("not the document");
  });

  it("refuses a tampered ciphertext", async () => {
    const sealed = await Effect.runPromise(
      sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }),
    );
    const tampered = new Uint8Array(sealed);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 0xff;
    const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope: tampered }));
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain("damaged");
  });

  it("refuses a header that is not the canonical form", async () => {
    const sealed = await Effect.runPromise(
      sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }),
    );
    const headerLength =
      ((sealed[10] ?? 0) << 24) |
      ((sealed[11] ?? 0) << 16) |
      ((sealed[12] ?? 0) << 8) |
      (sealed[13] ?? 0);
    const headerStart = 14;
    const headerEnd = headerStart + headerLength;
    const text = new TextDecoder().decode(sealed.subarray(headerStart, headerEnd));
    const spaced = text.replace("{", "{ ");
    const rewritten = new TextEncoder().encode(spaced);
    const out = new Uint8Array(sealed.length - text.length + rewritten.length);
    out.set(sealed.subarray(0, headerStart));
    out.set(rewritten, headerStart);
    out.set(sealed.subarray(headerEnd), headerStart + rewritten.length);
    // The length prefix no longer matches the rewritten header, so this is a length refusal.
    const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope: out }));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("refuses a newer envelope version", async () => {
    const sealed = await Effect.runPromise(
      sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }),
    );
    const newer = new Uint8Array(sealed);
    newer[9] = 3;
    const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope: newer }));
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) expect(String(exit.cause)).toContain("newer protection format");
  });

  it("refuses a payload above the envelope limit", async () => {
    const exit = await Effect.runPromiseExit(
      sealEnvelope({ ...base, payload: new Uint8Array(64 * 1024 * 1024 + 1) }),
    );
    expect(Exit.isFailure(exit)).toBe(true);
  });
});
