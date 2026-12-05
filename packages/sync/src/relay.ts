import { Schema } from "effect";
import { frameRejectionSchema, frameSchema, sealedFrameSchema } from "./frame.js";
import { deviceIdSchema, workspaceIdSchema } from "./ids.js";
import { inviteRecordSchema, inviteRejectionSchema } from "./invite.js";
import { removalRecordSchema, removalRejectionSchema } from "./removal.js";
import { roleRecordSchema, roleRejectionSchema } from "./roleRecord.js";
import { memberRoleSchema } from "./roles.js";
import { parseWith, strictSchema } from "./schema.js";

/**
 * What a host and a client say to each other.
 *
 * The host is a mailbox: it accepts frames, numbers them, and hands out the ones a
 * client has not seen. Nothing in this protocol asks it to understand a document, and
 * nothing lets it answer a question about one.
 */
/**
 * 4: `joined` reports the oldest position the log can still serve, so a cursor older than
 * retention reads as a gap rather than an empty catch-up.
 */
export const RELAY_PROTOCOL_VERSION = 4;

/**
 * A client announces itself.
 *
 * The device id is who it claims to be, and `publicKey` is what it will prove it with: the
 * host pins the key the first time it sees a device and checks every frame and role record
 * against that key afterwards. Pinning is not a claim that the device is trustworthy —
 * membership in the MLS group is — it is what lets the host tell one device from another.
 */
const joinSchema = Schema.Struct({
  type: Schema.Literal("join"),
  protocolVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  workspaceId: workspaceIdSchema,
  deviceId: deviceIdSchema,
  /** Base64 of the device's Ed25519 public key. */
  publicKey: Schema.NonEmptyString,
  /**
   * What to call this device in an interface.
   *
   * Carried because a person cannot tell two fingerprints apart, and every decision they are
   * asked to make about a device — let it in, remove it — is a decision about which one.
   */
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  /**
   * The invitation this device is holding, when it is holding one.
   *
   * Normally the host learns this from the key package. It is here so a device that an owner
   * has taken out can say "I have been asked back" at the door, rather than being told it is
   * removed and having no way to explain itself.
   */
  inviteId: Schema.optional(Schema.NonEmptyString),
});

/** An invite an owner wrote. The host keeps it and asks nothing else about it. */
const inviteSchema = Schema.Struct({ type: Schema.Literal("invite"), record: inviteRecordSchema });

/**
 * A key package from a device that has no role yet.
 *
 * It carries the device id and key the frame is signed with, because the host has to pin
 * them before it can check the signature — and this is the only message a device sends
 * before it is a member.
 */
const keyPackageSchema = Schema.Struct({
  type: Schema.Literal("keypackage"),
  inviteId: Schema.NonEmptyString,
  deviceId: deviceIdSchema,
  publicKey: Schema.NonEmptyString,
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  frame: sealedFrameSchema,
});

/** A role record, so the host can refuse a viewer without reading anything. */
const roleSchema = Schema.Struct({ type: Schema.Literal("role"), record: roleRecordSchema });

/**
 * A message that is forwarded and forgotten.
 *
 * Presence is the only thing a person sends that nobody should keep: a cursor in the log would
 * be a document that grows every time somebody moves. So this is verified and relayed, and it
 * is never numbered, appended or written down. The host still checks who sent it — a stranger
 * may not use the host as a megaphone — but the check is membership, not permission to write.
 *
 * It is deliberately not a frame. A frame carries the group's application ciphertext, which
 * ratchets per message: one dropped cursor would leave a gap in the secret tree that the next
 * *document* update had to work around. Presence is encrypted with a key derived from the
 * group instead (see `ephemeralKey`), so it can be late, out of order, or absent without ever
 * costing the thing it is merely describing.
 */
const ephemeralSchema = Schema.Struct({
  type: Schema.Literal("ephemeral"),
  workspaceId: workspaceIdSchema,
  deviceId: deviceIdSchema,
  /** Base64 of this device's sealed presence bytes. */
  payload: Schema.NonEmptyString,
  signature: Schema.NonEmptyString,
});

/** An owner taking a device out. Public metadata, signed, kept beside the role records. */
const removalSchema = Schema.Struct({
  type: Schema.Literal("removal"),
  record: removalRecordSchema,
});

/** One sealed frame, on its way to the store and everybody else. */
const sealedSchema = Schema.Struct({ type: Schema.Literal("frame"), frame: sealedFrameSchema });

/** The first index to send. `0` means everything, which is what a device that has never synced sends. */
const sinceSchema = Schema.Struct({
  type: Schema.Literal("since"),
  after: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

export const relayClientMessageSchema = strictSchema(
  Schema.Union([
    joinSchema,
    inviteSchema,
    keyPackageSchema,
    roleSchema,
    ephemeralSchema,
    removalSchema,
    sealedSchema,
    sinceSchema,
  ]),
);

export type RelayClientMessage = typeof relayClientMessageSchema.Type;

/**
 * One device the host will accept a frame from, as the host already knows it: the name it
 * gave on the way in and the role it was granted.
 *
 * The host is not reading anything to produce this. It admits frames by role and pins a key
 * per device, so it holds exactly these three fields and is telling members what it must
 * already know to do its job.
 */
const memberSchema = Schema.Struct({
  deviceId: deviceIdSchema,
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  role: memberRoleSchema,
});

const joinedSchema = Schema.Struct({
  type: Schema.Literal("joined"),
  protocolVersion: Schema.Int.check(Schema.isGreaterThan(0)),
  workspaceId: workspaceIdSchema,
  /** The newest epoch the host has stored, or null for a workspace it has never seen. */
  newestEpoch: Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  /** How many frames it holds, so a client knows whether to ask for a catch-up. */
  frames: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /**
   * The oldest position the log can still serve.
   *
   * A client whose cursor is below this has missed what retention dropped: it needs a
   * snapshot from a peer rather than an empty catch-up. It is the position the next frame
   * will take while the log is empty, so a fresh workspace reports `0`.
   *
   * Optional because a host that predates the field says nothing, and a client must still
   * read the rest of the greeting.
   */
  oldestIndex: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  /**
   * Who is in the workspace and what each of them may do.
   *
   * A device is told who its neighbours are, because every decision a person is asked to
   * make here — hand this on, remove that one — is a decision about a named device. The
   * exchange is metadata only: not one byte of anyone's document is involved.
   */
  members: Schema.Array(memberSchema),
});

/** A forwarded presence message. Not numbered, because nothing keeps it. */
const ephemeralOutSchema = Schema.Struct({
  type: Schema.Literal("ephemeral"),
  workspaceId: workspaceIdSchema,
  deviceId: deviceIdSchema,
  payload: Schema.NonEmptyString,
  signature: Schema.NonEmptyString,
});

/**
 * The one sentence a removed device is owed.
 *
 * Its socket is about to close, and "the host is not answering" is the wrong answer: the app
 * would offer to retry something that can never work, and the person would keep trying.
 */
const removedSchema = Schema.Struct({ type: Schema.Literal("removed") });

/** A frame with its position, so a client can ask for what comes after it. */
const frameOutSchema = Schema.Struct({
  type: Schema.Literal("frame"),
  index: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  frame: frameSchema,
});

/**
 * A role record the host applied, echoed to the device that sent it.
 *
 * Without this a client cannot tell whether its role landed, and an app has to know it is
 * an owner before it offers to invite anything.
 */
const appliedSchema = Schema.Struct({
  type: Schema.Literal("applied"),
  deviceId: deviceIdSchema,
  role: memberRoleSchema,
  seq: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});

/** An invite the host accepted, echoed to the owner so it knows the code is live. */
const invitedSchema = Schema.Struct({
  type: Schema.Literal("invited"),
  inviteId: Schema.NonEmptyString,
});

/**
 * A device is waiting to be let in, and this is the invitation it spent.
 *
 * An owner has to write the joiner's role record, and the role was decided by whoever wrote
 * the invitation — which need not be the device doing the admitting, so it cannot be looked
 * up locally. The host read the invitation to decide whether to honour it, so it is the one
 * party that can answer. The invitation is already spent by the time this is sent.
 */
const waitingSchema = Schema.Struct({
  type: Schema.Literal("waiting"),
  deviceId: deviceIdSchema,
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  inviteId: Schema.NonEmptyString,
  role: memberRoleSchema,
});

const refusedSchema = Schema.Struct({
  type: Schema.Literal("refused"),
  /** A frame the host would not store, or a record it would not apply. */
  reason: Schema.Union([
    frameRejectionSchema,
    roleRejectionSchema,
    inviteRejectionSchema,
    removalRejectionSchema,
  ]),
});

export const relayErrorCodeSchema = Schema.Literals([
  "protocol-version",
  "not-joined",
  "malformed",
  "unknown",
]);

export type RelayErrorCode = typeof relayErrorCodeSchema.Type;

const errorSchema = Schema.Struct({
  type: Schema.Literal("error"),
  code: relayErrorCodeSchema,
  message: Schema.String,
});

/**
 * Who is in the workspace now.
 *
 * Sent to every socket in the room whenever a role record is applied, so a device's view of
 * its neighbours does not depend on when it happened to join. `joined` carries the same list
 * for the moment of joining; this is what keeps it true afterwards.
 */
const rosterSchema = Schema.Struct({
  type: Schema.Literal("roster"),
  members: Schema.Array(memberSchema),
});

export const relayHostMessageSchema = strictSchema(
  Schema.Union([
    joinedSchema,
    appliedSchema,
    invitedSchema,
    waitingSchema,
    rosterSchema,
    ephemeralOutSchema,
    removedSchema,
    frameOutSchema,
    refusedSchema,
    errorSchema,
  ]),
);

export type RelayHostMessage = typeof relayHostMessageSchema.Type;
export type RelayJoined = typeof joinedSchema.Type;
export type RelayApplied = typeof appliedSchema.Type;
export type RelayWaiting = typeof waitingSchema.Type;
export type RelayEphemeral = typeof ephemeralOutSchema.Type;

/** The part of a presence message that is signed, and the part that is not. */
export type EphemeralBody = Omit<RelayEphemeral, "type" | "signature">;

/** One presence message, as its sender writes it and its readers see it. */
export type EphemeralMessage = EphemeralBody & { readonly signature: string };

/**
 * The bytes a device signs for a presence message.
 *
 * The host checks this before forwarding, because otherwise any socket could speak as any
 * device and a workspace's "who is here" would be whatever a passer-by said it was.
 */
export function ephemeralPayload(message: EphemeralBody): Uint8Array {
  return new TextEncoder().encode(
    ["ephemeral", message.workspaceId, message.deviceId, message.payload].join("\n"),
  );
}
export type RelayRoster = typeof rosterSchema.Type;
export type RelayMember = typeof memberSchema.Type;
export type RelayFrame = typeof frameOutSchema.Type;

export function encodeRelayMessage(message: RelayClientMessage | RelayHostMessage): string {
  return JSON.stringify(message);
}

export function parseClientMessage(value: unknown): RelayClientMessage | null {
  const parsed = parseWith(relayClientMessageSchema, value);
  return parsed.ok ? parsed.value : null;
}

export function parseHostMessage(value: unknown): RelayHostMessage | null {
  const parsed = parseWith(relayHostMessageSchema, value);
  return parsed.ok ? parsed.value : null;
}

/** Whether a client may speak to this host at all. */
export function isRelayCompatible(version: number): boolean {
  return version === RELAY_PROTOCOL_VERSION;
}
