import { describe, expect, it } from "vitest";
import { canInvite, canWrite, hasRole, memberRoleSchema, roleRank } from "./roles.js";

describe("member roles", () => {
  it("accepts the three roles and refuses anything else", () => {
    for (const role of ["owner", "editor", "viewer"]) {
      expect(memberRoleSchema.parse(role)).toBe(role);
    }
    for (const value of ["admin", "", "Owner", null, 1]) {
      expect(memberRoleSchema.safeParse(value).success).toBe(false);
    }
  });

  it("lets an owner and an editor write, and a viewer only read", () => {
    expect(canWrite("owner")).toBe(true);
    expect(canWrite("editor")).toBe(true);
    expect(canWrite("viewer")).toBe(false);
  });

  it("counts every role as present, including a viewer, but not a missing role", () => {
    expect(hasRole("owner")).toBe(true);
    expect(hasRole("editor")).toBe(true);
    expect(hasRole("viewer")).toBe(true);
    expect(hasRole(null)).toBe(false);
    expect(hasRole(undefined)).toBe(false);
  });

  it("only lets the owner invite", () => {
    expect(canInvite("owner")).toBe(true);
    expect(canInvite("editor")).toBe(false);
    expect(canInvite("viewer")).toBe(false);
  });

  it("ranks viewer below editor below owner", () => {
    expect(roleRank("viewer")).toBe(0);
    expect(roleRank("editor")).toBe(1);
    expect(roleRank("owner")).toBe(2);
    expect(roleRank("viewer")).toBeLessThan(roleRank("editor"));
    expect(roleRank("editor")).toBeLessThan(roleRank("owner"));
  });
});
