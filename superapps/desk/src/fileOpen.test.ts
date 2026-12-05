import { describe, expect, it } from "vitest";
import { associatedFileFromArgv } from "./fileOpen.js";

describe("associatedFileFromArgv", () => {
  it("reads a Windows pack path", () => {
    expect(
      associatedFileFromArgv([
        "C:\\Users\\Aurora\\AppData\\Local\\Programs\\Suite Desk Slop\\suite.exe",
        "C:\\Users\\Aurora\\Downloads\\Budget 0.8.0.suitepack",
      ]),
    ).toEqual({ kind: "pack", path: "C:\\Users\\Aurora\\Downloads\\Budget 0.8.0.suitepack" });
  });

  it("reads a screen file regardless of case", () => {
    expect(associatedFileFromArgv(["/home/aurora/Home.SCREEN"])).toEqual({
      kind: "screen",
      path: "/home/aurora/Home.SCREEN",
    });
  });

  it("ignores flags, links, other extensions and NUL", () => {
    expect(
      associatedFileFromArgv([
        "--updated",
        "suite://planner/today",
        "/tmp/notes.txt",
        "C:\\a\\b.suitepack\u0000.exe",
      ]),
    ).toBeNull();
  });

  it("takes the last associated file", () => {
    expect(associatedFileFromArgv(["/tmp/one.suitepack", "/tmp/two.screen"])?.path).toBe(
      "/tmp/two.screen",
    );
  });
});
