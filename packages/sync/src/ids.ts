import { Schema } from "effect";

/**
 * An id is a 32-byte fingerprint encoded as 64 lower-case hex characters.
 *
 * The protocol treats ids as opaque. Deriving one from an Ed25519 public key is
 * the crypto layer's job; keeping that out of the protocol is what lets the
 * membership state machine be tested without a key store.
 */
const ID_PATTERN = /^[a-f0-9]{64}$/u;

const idSchema = Schema.String.check(
  Schema.isPattern(ID_PATTERN, { message: "an id is 64 lower-case hex characters" }),
);

export const workspaceIdSchema = idSchema;
export const deviceIdSchema = idSchema;
export const memberIdSchema = idSchema;
export const inviteIdSchema = idSchema;

export type WorkspaceId = typeof workspaceIdSchema.Type;
export type DeviceId = typeof deviceIdSchema.Type;
export type MemberId = typeof memberIdSchema.Type;
export type InviteId = typeof inviteIdSchema.Type;

export function isWorkspaceId(value: unknown): value is WorkspaceId {
  return Schema.is(workspaceIdSchema)(value);
}

export function isDeviceId(value: unknown): value is DeviceId {
  return Schema.is(deviceIdSchema)(value);
}

export function isMemberId(value: unknown): value is MemberId {
  return Schema.is(memberIdSchema)(value);
}

export function isInviteId(value: unknown): value is InviteId {
  return Schema.is(inviteIdSchema)(value);
}
