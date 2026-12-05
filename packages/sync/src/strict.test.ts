import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  contactsFileSchema,
  frameSchema,
  genesisRecordSchema,
  relayClientMessageSchema,
  relayHostMessageSchema,
  roleRecordSchema,
  sealedFrameSchema,
  syncContactSchema,
} from "./index.js";

/**
 * The exported schemas are exact on their own.
 *
 * `parseWith` sets `onExcessProperty: "error"`, but a consumer that decodes an
 * exported schema directly gets Effect's default, which strips an undeclared
 * field instead of refusing it. The Zod objects these replaced were `.strict()`,
 * so a direct decode must refuse too. Each case names the field it adds, because
 * a generic extra key can coincide with a real optional.
 */
const extra = <T extends Record<string, unknown>>(value: T, key: string, field: unknown) => ({
  ...value,
  [key]: field,
});

describe("exported protocol schemas refuse an undeclared field when decoded directly", () => {
  const genesis = {
    workspaceId: "workspace",
    deviceId: "device",
    epoch: 0,
    sequence: 1,
  };

  it("refuses a field the genesis record does not declare", () => {
    const decoded = Schema.decodeUnknownResult(genesisRecordSchema)(
      extra(genesis, "documentId", "not a field"),
    );
    expect(decoded._tag).toBe("Failure");
  });

  it("refuses a field a contact does not declare", () => {
    const contact = {
      code: "ABCD-EFGH",
      name: "Ada",
      addedAt: "2026-01-01T00:00:00.000Z",
      trusted: true,
    };
    expect(Schema.decodeUnknownResult(syncContactSchema)(extra(contact, "email", "x"))._tag).toBe(
      "Failure",
    );
  });

  it("refuses a field the contacts file does not declare", () => {
    const file = { format: "suite.sync.contacts", version: 1, contacts: [] };
    expect(Schema.decodeUnknownResult(contactsFileSchema)(extra(file, "relay", "x"))._tag).toBe(
      "Failure",
    );
  });

  it("refuses a field a sealed frame does not declare", () => {
    const frame = {
      kind: "application",
      workspaceId: "workspace",
      sender: "device",
      epoch: 1,
      sequence: 1,
      ciphertext: "AAAA",
    };
    expect(Schema.decodeUnknownResult(sealedFrameSchema)(extra(frame, "plaintext", "x"))._tag).toBe(
      "Failure",
    );
  });

  it("refuses a field a frame does not declare", () => {
    const frame = {
      kind: "application",
      workspaceId: "workspace",
      sender: "device",
      epoch: 1,
      sequence: 1,
      ciphertext: "AAAA",
    };
    expect(Schema.decodeUnknownResult(frameSchema)(extra(frame, "plaintext", "x"))._tag).toBe(
      "Failure",
    );
  });

  it("refuses a field a role record does not declare", () => {
    const record = {
      workspaceId: "workspace",
      deviceId: "device",
      role: "viewer",
      version: 1,
    };
    expect(Schema.decodeUnknownResult(roleRecordSchema)(extra(record, "note", "x"))._tag).toBe(
      "Failure",
    );
  });

  it("refuses a field a relay client message does not declare", () => {
    const message = { type: "since", after: 0 };
    expect(
      Schema.decodeUnknownResult(relayClientMessageSchema)(extra(message, "plaintext", "x"))._tag,
    ).toBe("Failure");
  });

  it("refuses a field a relay host message does not declare", () => {
    const message = { type: "waiting" };
    expect(
      Schema.decodeUnknownResult(relayHostMessageSchema)(extra(message, "plaintext", "x"))._tag,
    ).toBe("Failure");
  });
});
