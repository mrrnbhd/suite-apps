import { describe, expect, it } from "@effect/vitest";
import { framePayload } from "./frame.js";
import {
  encodeRelayMessage,
  ephemeralPayload,
  isRelayCompatible,
  parseClientMessage,
  parseHostMessage,
  RELAY_PROTOCOL_VERSION,
  relayClientMessageSchema,
} from "./relay.js";
import { describeIssues, parseWith } from "./schema.js";

const workspaceId = "a".repeat(64);
const deviceId = "b".repeat(64);
const inviteId = "c".repeat(64);

const sealedFrame = {
  kind: "application" as const,
  workspaceId,
  deviceId,
  epoch: 3,
  payload: "cGF5bG9hZA==",
  signature: "c2lnbmF0dXJl",
};

const frame = { ...sealedFrame, receivedAt: "2026-11-06T12:00:00.000Z" };

const inviteRecord = {
  workspaceId,
  inviteId,
  role: "editor" as const,
  expiresAt: "2026-11-07T12:00:00.000Z",
  signerId: deviceId,
  signature: "c2lnbmF0dXJl",
};

const roleRecord = {
  workspaceId,
  deviceId,
  role: "owner" as const,
  seq: 0,
  signerId: deviceId,
  signature: "c2lnbmF0dXJl",
};

const removalRecord = {
  workspaceId,
  deviceId: "d".repeat(64),
  removedAt: "2026-11-06T12:00:00.000Z",
  signerId: deviceId,
  signature: "c2lnbmF0dXJl",
};

const member = { deviceId, name: "a laptop", role: "editor" as const };

/** Every client message the protocol names, so the union is proved whole rather than sampled. */
const clientMessages = [
  {
    type: "join",
    protocolVersion: RELAY_PROTOCOL_VERSION,
    workspaceId,
    deviceId,
    publicKey: "a2V5",
    name: "a laptop",
  },
  { type: "invite", record: inviteRecord },
  {
    type: "keypackage",
    inviteId,
    deviceId,
    publicKey: "a2V5",
    name: "a laptop",
    frame: sealedFrame,
  },
  { type: "role", record: roleRecord },
  {
    type: "ephemeral",
    workspaceId,
    deviceId,
    payload: "cGF5bG9hZA==",
    signature: "c2lnbmF0dXJl",
  },
  { type: "removal", record: removalRecord },
  { type: "frame", frame: sealedFrame },
  { type: "since", after: 0 },
] as const;

const hostMessages = [
  {
    type: "joined",
    protocolVersion: RELAY_PROTOCOL_VERSION,
    workspaceId,
    newestEpoch: null,
    frames: 0,
    members: [member],
  },
  { type: "applied", deviceId, role: "owner" as const, seq: 0 },
  { type: "invited", inviteId },
  { type: "waiting", deviceId, name: "a laptop", inviteId, role: "viewer" as const },
  { type: "roster", members: [member] },
  {
    type: "ephemeral",
    workspaceId,
    deviceId,
    payload: "cGF5bG9hZA==",
    signature: "c2lnbmF0dXJl",
  },
  { type: "removed" },
  { type: "frame", index: 0, frame },
  { type: "refused", reason: "stale-epoch" as const },
  { type: "error", code: "malformed" as const, message: "that was not a message" },
] as const;

describe("a relay message decodes to itself and back", () => {
  it("accepts every client message and encodes it unchanged", () => {
    for (const message of clientMessages) {
      const parsed = parseClientMessage(message);
      expect(parsed).toEqual(message);
      // The wire form is JSON, and re-reading it is the same value.
      expect(parseClientMessage(JSON.parse(encodeRelayMessage(message)))).toEqual(message);
    }
  });

  it("accepts every host message and encodes it unchanged", () => {
    for (const message of hostMessages) {
      const parsed = parseHostMessage(message);
      expect(parsed).toEqual(message);
      expect(parseHostMessage(JSON.parse(encodeRelayMessage(message)))).toEqual(message);
    }
  });

  it("keeps the greeting's optional oldest index when a host sends one", () => {
    const greeting = { ...hostMessages[0], oldestIndex: 12 };
    expect(parseHostMessage(greeting)).toEqual(greeting);
    expect(parseHostMessage({ ...hostMessages[0], oldestIndex: 0 })).toEqual({
      ...hostMessages[0],
      oldestIndex: 0,
    });
  });

  it("keeps a join's optional invite id, and omits it when absent", () => {
    const withInvite = { ...clientMessages[0], inviteId };
    expect(parseClientMessage(withInvite)).toEqual(withInvite);
    expect(parseClientMessage(clientMessages[0])).not.toHaveProperty("inviteId");
  });

  it("reads every rejection reason a refusal may carry", () => {
    for (const reason of [
      "wrong-workspace",
      "stale-epoch",
      "not-authorized",
      "invalid-signature",
      "removed",
      "wrong-seq",
      "not-owner",
      "last-owner",
      "role-unchanged",
      "expired",
      "unknown-invite",
      "invite-spent",
      "self",
    ]) {
      expect(parseHostMessage({ type: "refused", reason })).toEqual({ type: "refused", reason });
    }
  });
});

describe("a relay message refuses what the protocol does not declare", () => {
  it("refuses an unknown type in either direction", () => {
    expect(parseClientMessage({ type: "shout" })).toBeNull();
    expect(parseHostMessage({ type: "shout" })).toBeNull();
    expect(parseClientMessage(null)).toBeNull();
    expect(parseHostMessage("a string")).toBeNull();
  });

  it("refuses a field the message does not declare", () => {
    expect(parseClientMessage({ ...clientMessages[0], extra: true })).toBeNull();
    expect(parseClientMessage({ type: "since", after: 0, extra: true })).toBeNull();
  });

  it("refuses a client message sent as a host message, and the reverse", () => {
    expect(parseHostMessage(clientMessages[0])).toBeNull();
    expect(parseClientMessage(hostMessages[0])).toBeNull();
  });

  it("refuses a negative or fractional epoch, index and sequence", () => {
    expect(parseHostMessage({ type: "frame", index: -1, frame })).toBeNull();
    expect(parseHostMessage({ type: "frame", index: 1.5, frame })).toBeNull();
    expect(parseClientMessage({ type: "since", after: -1 })).toBeNull();
    expect(parseClientMessage({ type: "since", after: 2.5 })).toBeNull();
    expect(parseClientMessage({ type: "role", record: { ...roleRecord, seq: -1 } })).toBeNull();
    expect(parseClientMessage({ type: "role", record: { ...roleRecord, seq: 0.5 } })).toBeNull();
    expect(parseClientMessage({ type: "frame", frame: { ...sealedFrame, epoch: -1 } })).toBeNull();
  });

  it("refuses an empty name, payload and signature", () => {
    expect(parseClientMessage({ ...clientMessages[0], name: "" })).toBeNull();
    expect(parseClientMessage({ ...clientMessages[0], publicKey: "" })).toBeNull();
    expect(
      parseClientMessage({
        type: "ephemeral",
        workspaceId,
        deviceId,
        payload: "",
        signature: "c2lnbmF0dXJl",
      }),
    ).toBeNull();
  });

  it("refuses a name longer than the protocol allows", () => {
    expect(parseClientMessage({ ...clientMessages[0], name: "n".repeat(81) })).toBeNull();
    expect(parseClientMessage({ ...clientMessages[0], name: "n".repeat(80) })).not.toBeNull();
  });

  it("refuses a protocol version that is not a positive integer", () => {
    expect(parseClientMessage({ ...clientMessages[0], protocolVersion: 0 })).toBeNull();
    expect(parseClientMessage({ ...clientMessages[0], protocolVersion: -1 })).toBeNull();
    expect(parseClientMessage({ ...clientMessages[0], protocolVersion: 1.5 })).toBeNull();
  });

  it("refuses a message whose nested record is not one", () => {
    expect(parseClientMessage({ type: "invite", record: { ...inviteRecord, role: "admin" } })).toBe(
      null,
    );
    expect(
      parseClientMessage({ type: "frame", frame: { ...sealedFrame, kind: "nope" } }),
    ).toBeNull();
    expect(parseClientMessage({ type: "removal", record: {} })).toBeNull();
  });

  it("refuses a greeting whose members list is not a roster", () => {
    expect(parseHostMessage({ ...hostMessages[0], members: [{ deviceId }] })).toBeNull();
    expect(parseHostMessage({ ...hostMessages[0], frames: -1 })).toBeNull();
  });

  it("refuses an error code outside the vocabulary", () => {
    expect(parseHostMessage({ type: "error", code: "meltdown", message: "x" })).toBeNull();
  });

  it("reads every error code the host may name", () => {
    for (const code of ["protocol-version", "not-joined", "malformed", "unknown"]) {
      expect(parseHostMessage({ type: "error", code, message: "x" })).toEqual({
        type: "error",
        code,
        message: "x",
      });
    }
  });

  it("names the fields a refused message got wrong", () => {
    const parsed = parseWith(relayClientMessageSchema, {
      type: "join",
      protocolVersion: 4,
      workspaceId: "not-an-id",
      deviceId,
      publicKey: "a2V5",
      name: "",
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.issues.length).toBeGreaterThan(1);
    expect(describeIssues(parsed.issues)).toMatch(/workspaceId|name/u);
  });
});

describe("the relay protocol version", () => {
  it("accepts exactly its own version", () => {
    expect(isRelayCompatible(RELAY_PROTOCOL_VERSION)).toBe(true);
    expect(isRelayCompatible(RELAY_PROTOCOL_VERSION - 1)).toBe(false);
    expect(isRelayCompatible(RELAY_PROTOCOL_VERSION + 1)).toBe(false);
  });
});

describe("a sealed frame's payload separates every field", () => {
  it("does not let one field's text stand in for another's", () => {
    const first = new TextDecoder().decode(framePayload(sealedFrame));
    const moved = new TextDecoder().decode(
      framePayload({ ...sealedFrame, deviceId: "e".repeat(64) }),
    );
    expect(first).not.toBe(moved);
    expect(first).toBe(["application", workspaceId, deviceId, "3", "cGF5bG9hZA=="].join("\n"));
  });
});

describe("a presence message's signature covers every field", () => {
  const body = { workspaceId, deviceId, payload: "cGF5bG9hZA==" };

  it("signs the four fields separated by newlines", () => {
    expect(new TextDecoder().decode(ephemeralPayload(body))).toBe(
      ["ephemeral", workspaceId, deviceId, "cGF5bG9hZA=="].join("\n"),
    );
  });

  it("changes when any signed field changes", () => {
    const base = new TextDecoder().decode(ephemeralPayload(body));
    for (const changed of [
      { ...body, workspaceId: "e".repeat(64) },
      { ...body, deviceId: "e".repeat(64) },
      { ...body, payload: "b3RoZXI=" },
    ]) {
      expect(new TextDecoder().decode(ephemeralPayload(changed))).not.toBe(base);
    }
  });
});
