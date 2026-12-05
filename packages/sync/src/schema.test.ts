import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import fc from "fast-check";
import { canonicalJson } from "./canonical.js";
import { type FrameKind, frameSchema, sealedFrameSchema } from "./frame.js";
import { deriveFriendCode } from "./friendCode.js";
import { friendInviteSchema } from "./friendInvite.js";
import { genesisRecordSchema } from "./genesis.js";
import { inviteRecordSchema } from "./invite.js";
import { relayClientMessageSchema } from "./relay.js";
import { removalRecordSchema } from "./removal.js";
import { roleRecordSchema } from "./roleRecord.js";
import { describeIssues, parseWith } from "./schema.js";

/**
 * The wire bytes must not move when the library that describes them does.
 *
 * Each fixture is written in a readable order, decoded, and then encoded again.
 * Canonical JSON of the decoded value and of the encoded value must both equal the
 * canonical form of the input: absent optionals stay absent, and no field is
 * introduced or dropped by the schema.
 */
const id = (nibble: string) => nibble.repeat(64);

const sealedFrame = {
  kind: "application" as const,
  workspaceId: id("a"),
  deviceId: id("b"),
  epoch: 7,
  payload: "cGF5bG9hZA==",
  signature: "c2lnbmF0dXJl",
};

const genesis = {
  workspaceId: id("a"),
  rootPublicKey: "cm9vdA==",
  createdAt: "2026-11-06T12:00:00.000Z",
  deviceId: id("b"),
  devicePublicKey: "ZGV2aWNl",
  relay: "wss://relay.example:8787/sync",
  signature: "c2lnbmF0dXJl",
};

const invite = {
  workspaceId: id("a"),
  inviteId: id("c"),
  role: "editor" as const,
  expiresAt: "2026-11-07T12:00:00.000Z",
  signerId: id("b"),
  signature: "c2lnbmF0dXJl",
};

const role = {
  workspaceId: id("a"),
  deviceId: id("b"),
  role: "owner" as const,
  seq: 0,
  signerId: id("b"),
  signature: "c2lnbmF0dXJl",
};

const removal = {
  workspaceId: id("a"),
  deviceId: id("c"),
  removedAt: "2026-11-06T12:00:00.000Z",
  signerId: id("b"),
  signature: "c2lnbmF0dXJl",
};

const friendInvite = {
  from: { deviceId: id("b"), publicKey: "cHVibGljLWtleQ==" },
  relay: { url: "wss://192.168.1.20:8787/sync", fingerprint: "AB:AB:AB:AB" },
  workspace: id("a"),
  invite: id("c"),
  expiresAt: "2099-01-01T00:00:00.000Z",
  nonce: "bm9uY2U=",
  signature: "c2lnbmF0dXJl",
};

const join = {
  type: "join" as const,
  protocolVersion: 4,
  workspaceId: id("a"),
  deviceId: id("b"),
  publicKey: "cHVibGljLWtleQ==",
  name: "a laptop",
};

const fixtures = [
  ["sealed frame", sealedFrameSchema, sealedFrame],
  ["genesis", genesisRecordSchema, genesis],
  ["invite", inviteRecordSchema, invite],
  ["role record", roleRecordSchema, role],
  ["removal", removalRecordSchema, removal],
  ["friend invite", friendInviteSchema, friendInvite],
  ["relay message", relayClientMessageSchema, join],
] as const;

describe("a decoded record encodes back to the same canonical bytes", () => {
  it("names every reason a record was refused", () => {
    const parsed = parseWith(frameSchema, {
      ...sealedFrame,
      workspaceId: "not-an-id",
      epoch: -1,
      extra: true,
      receivedAt: "arrived",
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.length).toBeGreaterThan(1);
    expect(describeIssues(parsed.issues)).toMatch(/workspaceId|epoch|extra/u);
    expect(describeIssues([])).toBe("the record did not match the protocol");
    expect(describeIssues([{ path: "", message: "the record is not an object" }])).toBe(
      "the record is not an object",
    );
  });

  it("joins a nested path with a dot, so a refusal names the leaf", () => {
    const parsed = parseWith(friendInviteSchema, {
      ...friendInvite,
      from: { deviceId: id("b"), publicKey: "" },
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(describeIssues(parsed.issues)).toMatch(/^from\.publicKey: /u);
  });

  it("reports the record itself when the value at the root is wrong", () => {
    const parsed = parseWith(friendInviteSchema, "not an envelope");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues[0]?.path).toBe("");
    expect(describeIssues(parsed.issues)).not.toContain(":");
  });

  for (const [name, schema, value] of fixtures) {
    it(`round-trips a ${name} through its encoded form`, () => {
      const parsed = parseWith(schema, value);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;

      const canonical = canonicalJson(value);
      expect(canonicalJson(parsed.value)).toBe(canonical);
      expect(canonicalJson(Schema.encodeSync(schema)(parsed.value))).toBe(canonical);
    });
  }

  it("keeps an absent optional field absent instead of writing null", () => {
    const parsed = parseWith(friendInviteSchema, friendInvite);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const encoded = Schema.encodeSync(friendInviteSchema)(parsed.value) as Record<string, unknown>;
    expect("to" in parsed.value).toBe(false);
    expect("to" in encoded).toBe(false);
    expect(canonicalJson(encoded)).toBe(canonicalJson(friendInvite));
  });

  it("keeps a signed `to` field byte-for-byte through encode and decode", () => {
    const value = {
      ...friendInvite,
      to: deriveFriendCode(Buffer.alloc(32, 3).toString("base64")),
    };
    const parsed = parseWith(friendInviteSchema, value);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(canonicalJson(parsed.value)).toBe(canonicalJson(value));
    expect(canonicalJson(Schema.encodeSync(friendInviteSchema)(parsed.value))).toBe(
      canonicalJson(value),
    );
  });
});

/** A fingerprint is opaque to the protocol, so a generated one is still a real id. */
const hexId = fc
  .array(fc.constantFrom(..."0123456789abcdef"), { minLength: 64, maxLength: 64 })
  .map((digits) => digits.join(""));

const frameArbitrary = fc.record({
  kind: fc.constantFrom<FrameKind>("keypackage", "commit", "welcome", "application"),
  workspaceId: hexId,
  deviceId: hexId,
  epoch: fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
  payload: fc.base64String({ minLength: 1, maxLength: 64 }),
  signature: fc.base64String({ minLength: 1, maxLength: 64 }),
  // An integer instant, not `fc.date`: that arbitrary can hand back an invalid Date.
  receivedAt: fc
    .integer({ min: 1_577_836_800_000, max: 1_893_456_000_000 })
    .map((millis) => new Date(millis).toISOString()),
});

describe("the frame codec preserves bytes for values it did not hand-write", () => {
  it("reproduces the canonical form of a generated frame", () => {
    fc.assert(
      fc.property(frameArbitrary, (value) => {
        const parsed = parseWith(frameSchema, value);
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        const encoded = Schema.encodeSync(frameSchema)(parsed.value);
        // Decoded and encoded, the value is the same bytes the sender signed.
        expect(canonicalJson(parsed.value)).toBe(canonicalJson(value));
        expect(canonicalJson(encoded)).toBe(canonicalJson(value));
        // And it decodes again, unchanged.
        expect(parseWith(frameSchema, encoded)).toEqual({ ok: true, value: parsed.value });
      }),
      { numRuns: 50 },
    );
  });

  it("keeps an absent optional out of a generated friend invite", () => {
    // A friend code is a commitment to a 32-byte key, so both sides come from the same bytes.
    const keyArbitrary = fc
      .uint8Array({ minLength: 32, maxLength: 32 })
      .map((bytes) => Buffer.from(bytes).toString("base64"));

    const envelopeArbitrary = fc
      .record({
        deviceId: hexId,
        workspace: hexId,
        invite: hexId,
        publicKey: keyArbitrary,
        target: fc.option(keyArbitrary, { nil: undefined }),
        nonce: fc.base64String({ minLength: 1, maxLength: 32 }),
        signature: fc.base64String({ minLength: 1, maxLength: 64 }),
      })
      .map((fields) => ({
        from: { deviceId: fields.deviceId, publicKey: fields.publicKey },
        relay: { url: "wss://192.168.1.20:8787/sync", fingerprint: "AB:AB:AB:AB" },
        workspace: fields.workspace,
        invite: fields.invite,
        ...(fields.target === undefined ? {} : { to: deriveFriendCode(fields.target) }),
        expiresAt: "2099-01-01T00:00:00.000Z",
        nonce: fields.nonce,
        signature: fields.signature,
      }));

    fc.assert(
      fc.property(envelopeArbitrary, (value) => {
        const decoded = parseWith(friendInviteSchema, value);
        expect(decoded.ok).toBe(true);
        if (!decoded.ok) return;
        const encoded = Schema.encodeSync(friendInviteSchema)(decoded.value) as Record<
          string,
          unknown
        >;
        expect("to" in encoded).toBe("to" in value);
        expect(canonicalJson(encoded)).toBe(canonicalJson(value));
      }),
      { numRuns: 50 },
    );
  });
});
