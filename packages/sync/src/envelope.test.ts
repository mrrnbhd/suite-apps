import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Option } from "effect";

import {
  ENVELOPE_MAGIC,
  ENVELOPE_VERSION,
  type EnvelopeError,
  envelopeKeyId,
  isEncryptedEnvelope,
  openEnvelope,
  payloadChecksum,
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
    // Corrupt the header on purpose: one extra byte after the opening brace, so
    // the length prefix no longer matches. Only the first brace matters.
    const spaced = `{ ${text.slice(1)}`;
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

function headerLengthOf(sealed: Uint8Array): number {
  return (
    (((sealed[10] ?? 0) << 24) |
      ((sealed[11] ?? 0) << 16) |
      ((sealed[12] ?? 0) << 8) |
      (sealed[13] ?? 0)) >>>
    0
  );
}

function rewriteHeader(
  sealed: Uint8Array,
  rewrite: (header: Record<string, unknown>) => Record<string, unknown>,
): Uint8Array {
  const length = headerLengthOf(sealed);
  const text = new TextDecoder().decode(sealed.subarray(14, 14 + length));
  const header = JSON.parse(text) as Record<string, unknown>;
  const encoded = new TextEncoder().encode(JSON.stringify(rewrite(header)));
  const out = new Uint8Array(sealed.length - length + encoded.length);
  out.set(sealed.subarray(0, 10));
  out.set(
    Uint8Array.of(
      (encoded.length >>> 24) & 0xff,
      (encoded.length >>> 16) & 0xff,
      (encoded.length >>> 8) & 0xff,
      encoded.length & 0xff,
    ),
    10,
  );
  out.set(encoded, 14);
  out.set(sealed.subarray(14 + length), 14 + encoded.length);
  return out;
}

describe("the encrypted document envelope refusals", () => {
  async function sealed(): Promise<Uint8Array> {
    return Effect.runPromise(sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }));
  }

  it("recognises only the v2 magic", () => {
    expect(isEncryptedEnvelope(new Uint8Array([1, 2, 3]))).toBe(false);
    expect(isEncryptedEnvelope(new TextEncoder().encode("NOTSUITE123456"))).toBe(false);
    expect(isEncryptedEnvelope(new TextEncoder().encode("SUITEDOC"))).toBe(false);
  });

  it("names the key id and checksum for a payload", () => {
    const id = envelopeKeyId(workspaceKey);
    expect(id).toBe(envelopeKeyId(workspaceKey));
    expect(id).not.toBe(envelopeKeyId(otherKey));
    expect(payloadChecksum(new Uint8Array())).toMatch(/^sha256:[0-9a-f]{64}$/u);
  });

  it("refuses bytes that are too short or have the wrong magic", async () => {
    for (const bytes of [
      new Uint8Array(),
      new TextEncoder().encode("SUITEDOC\x00\x02"),
      new TextEncoder().encode("NOTSUITE\x00\x02\x00\x00\x00\x01{}"),
    ]) {
      const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope: bytes }));
      expect(Exit.isFailure(exit)).toBe(true);
    }
  });

  it("refuses version 1, a zero length, an oversized header and a cut-off header", async () => {
    const source = await sealed();
    const v1 = new Uint8Array(source);
    v1[9] = 1;
    const zero = new Uint8Array(source);
    zero.set([0, 0, 0, 0], 10);
    const oversized = new Uint8Array(source);
    oversized.set([0, 0, 32, 1], 10);
    const cut = new Uint8Array(source.subarray(0, 20));

    for (const envelope of [v1, zero, oversized, cut]) {
      const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope }));
      expect(Exit.isFailure(exit)).toBe(true);
    }
  });

  it("refuses a header that is not JSON or carries an unknown field", async () => {
    const source = await sealed();
    const length = headerLengthOf(source);
    const notJson = new Uint8Array(source.length - length + 2);
    notJson.set(source.subarray(0, 10));
    notJson.set([0, 0, 0, 2], 10);
    notJson.set(new TextEncoder().encode("{}"), 14);
    notJson.set(source.subarray(14 + length), 16);

    const unknown = rewriteHeader(source, (header) => ({ ...header, extra: true }));
    for (const envelope of [notJson, unknown]) {
      const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope }));
      expect(Exit.isFailure(exit)).toBe(true);
    }
  });

  it("refuses a header whose ciphertext length disagrees with its bytes", async () => {
    const source = await sealed();
    const envelope = rewriteHeader(source, (header) => ({
      ...header,
      ciphertextLength: Number(header["ciphertextLength"]) + 1,
    }));
    const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope }));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it("refuses a wrong IV, miniapp, publisher, schema, key and key id", async () => {
    const source = await sealed();
    const variants = [
      rewriteHeader(source, (header) => ({ ...header, iv: "AAAA" })),
      rewriteHeader(source, (header) => ({ ...header, miniappId: "other" })),
      rewriteHeader(source, (header) => ({ ...header, publisher: "other" })),
      rewriteHeader(source, (header) => ({ ...header, schemaVersion: 2 })),
      rewriteHeader(source, (header) => ({ ...header, keyId: envelopeKeyId(otherKey) })),
    ];
    for (const envelope of variants) {
      const exit = await Effect.runPromiseExit(openEnvelope({ ...base, envelope }));
      expect(Exit.isFailure(exit)).toBe(true);
    }
  });

  it("refuses to seal a short key, a wrong IV or an oversized header", async () => {
    const cases = [
      sealEnvelope({ ...base, workspaceKey: new Uint8Array(16), payload: new Uint8Array() }),
      sealEnvelope({ ...base, iv: new Uint8Array(4), payload: new Uint8Array() }),
      sealEnvelope({ ...base, documentId: "d".repeat(9_000), payload: new Uint8Array() }),
    ];
    for (const effect of cases) {
      const exit = await Effect.runPromiseExit(effect);
      expect(Exit.isFailure(exit)).toBe(true);
    }
  });

  it("takes the test IV so a caller can make a deterministic envelope", async () => {
    const iv = new Uint8Array(12).fill(7);
    const one = await Effect.runPromise(
      sealEnvelope({ ...base, iv, payload: new TextEncoder().encode("same") }),
    );
    const two = await Effect.runPromise(
      sealEnvelope({ ...base, iv, payload: new TextEncoder().encode("same") }),
    );
    expect(one).toEqual(two);
  });
});

function failureCode(exit: Exit.Exit<Uint8Array, EnvelopeError>): string | null {
  if (Exit.isSuccess(exit)) return null;
  const failure = Cause.findErrorOption(exit.cause);
  return Option.isNone(failure) ? null : failure.value.code;
}

describe("the envelope refusal codes and bounds", () => {
  it("names each refusal", async () => {
    const source = await Effect.runPromise(
      sealEnvelope({ ...base, payload: new TextEncoder().encode("hello") }),
    );
    const cases: Array<[Effect.Effect<Uint8Array, EnvelopeError>, string]> = [
      [openEnvelope({ ...base, workspaceKey: otherKey, envelope: source }), "wrong-workspace"],
      [openEnvelope({ ...base, documentId: "other", envelope: source }), "mismatch"],
      [openEnvelope({ ...base, miniappId: "other", envelope: source }), "mismatch"],
      [openEnvelope({ ...base, publisher: "other", envelope: source }), "mismatch"],
      [openEnvelope({ ...base, schemaVersion: 0, envelope: source }), "newer-schema"],
      [
        openEnvelope({ ...base, envelope: rewriteHeader(source, (h) => ({ ...h, iv: "AAAA" })) }),
        "corrupt",
      ],
      [
        openEnvelope({
          ...base,
          envelope: rewriteHeader(source, (h) => ({ ...h, keyId: envelopeKeyId(otherKey) })),
        }),
        "wrong-workspace",
      ],
      [
        openEnvelope({
          ...base,
          envelope: rewriteHeader(source, (h) => ({
            ...h,
            ciphertextLength: Number(h["ciphertextLength"]) + 1,
          })),
        }),
        "corrupt",
      ],
      [
        openEnvelope({
          ...base,
          envelope: rewriteHeader(source, (h) => ({ ...h, extra: true })),
        }),
        "not-canonical",
      ],
      [openEnvelope({ ...base, envelope: new Uint8Array() }), "corrupt"],
      [
        openEnvelope({
          ...base,
          envelope: new TextEncoder().encode("NOTSUITE\u0000\u0002\u0000\u0000\u0000\u0001{}"),
        }),
        "corrupt",
      ],
    ];
    for (const [effect, code] of cases) {
      expect(failureCode(await Effect.runPromiseExit(effect))).toBe(code);
    }
  });

  it("seals payloads at and above the old small-arithmetic limits", async () => {
    for (const size of [65, 65_537]) {
      const sealed = await Effect.runPromise(
        sealEnvelope({ ...base, payload: new Uint8Array(size) }),
      );
      expect(sealed.length).toBeGreaterThan(size);
    }
  });

  it("treats a magic-length prefix as an envelope", () => {
    const prefix = new Uint8Array(14);
    prefix.set(new TextEncoder().encode("SUITEDOC"));
    expect(isEncryptedEnvelope(prefix)).toBe(true);
  });
});
