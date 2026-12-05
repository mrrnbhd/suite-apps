import { describe, expect, it } from "@effect/vitest";
import {
  deviceIdSchema,
  inviteIdSchema,
  isDeviceId,
  isInviteId,
  isMemberId,
  isWorkspaceId,
  memberIdSchema,
  workspaceIdSchema,
} from "./ids.js";
import { parses } from "./schema.js";

describe("ids", () => {
  const valid = "a".repeat(64);

  it("accepts a 64-character lower-case hex fingerprint", () => {
    expect(isWorkspaceId(valid)).toBe(true);
    expect(isDeviceId(valid)).toBe(true);
    expect(isMemberId(valid)).toBe(true);
    expect(isInviteId(valid)).toBe(true);
    for (const schema of [workspaceIdSchema, deviceIdSchema, memberIdSchema, inviteIdSchema]) {
      expect(parses(schema, valid)).toBe(true);
    }
  });

  it("refuses the wrong length, upper case and non-hex characters", () => {
    for (const schema of [workspaceIdSchema, deviceIdSchema, memberIdSchema, inviteIdSchema]) {
      expect(parses(schema, "a".repeat(63))).toBe(false);
      expect(parses(schema, "A".repeat(64))).toBe(false);
      expect(parses(schema, "g".repeat(64))).toBe(false);
      expect(parses(schema, 42)).toBe(false);
    }
  });
});
