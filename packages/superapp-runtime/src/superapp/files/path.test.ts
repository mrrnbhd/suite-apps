import { describe, expect, it } from "vitest";
import { FileStoreError } from "./errors.js";
import { isInside, isSafeRelativePath, resolveInside } from "./path.js";

describe("miniapp file paths", () => {
  it("accepts relative paths and the root where allowed", () => {
    expect(isSafeRelativePath("note.txt")).toBe(true);
    expect(isSafeRelativePath("boards/today.canvas")).toBe(true);
    expect(isSafeRelativePath("")).toBe(false);
    expect(isSafeRelativePath("", true)).toBe(true);
  });

  it("refuses absolute, climbing, backslash and control paths", () => {
    expect(isSafeRelativePath("/etc/passwd")).toBe(false);
    expect(isSafeRelativePath("../outside")).toBe(false);
    expect(isSafeRelativePath("a/../../b")).toBe(false);
    expect(isSafeRelativePath("a\\b")).toBe(false);
    expect(isSafeRelativePath("a\u0000b")).toBe(false);
  });

  it("resolves inside the root and refuses a climb", () => {
    expect(resolveInside("/miniapp", "a/b.txt")).toBe("/miniapp/a/b.txt");
    expect(resolveInside("/miniapp", "")).toBe("/miniapp");
    expect(() => resolveInside("/miniapp", "../outside")).toThrow(FileStoreError);
  });

  it("checks the root boundary on a separator", () => {
    expect(isInside("/miniapp/a", "/miniapp")).toBe(true);
    expect(isInside("/miniapp", "/miniapp")).toBe(true);
    expect(isInside("/miniapp-two/a", "/miniapp")).toBe(false);
  });
});
