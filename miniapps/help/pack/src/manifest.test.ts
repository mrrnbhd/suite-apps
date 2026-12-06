import { describe, expect, it } from "vitest";
import manifestText from "../miniapp.json?raw";
import { helpMiniapp } from "./contract";

/**
 * Help's source manifest and the app that owns it agree.
 *
 * `miniapp.json` is the file the build signs; the typed declaration beside it is
 * the same facts, and a drift between the two would sign a manifest that names a
 * capability, floor or platform the app does not use. Help has no document of
 * its own and no host service to call, so its capability list is empty on
 * purpose: it reads only the generated corpus and the compiled pages inside its
 * own archive. `scripts/pack-shape.mjs` compares the manifest version with the
 * app's `package.json`, so the two numbers cannot drift either.
 */
const manifest = JSON.parse(manifestText) as unknown;

describe("Help's source manifest", () => {
  it("matches the contract the miniapp declares", () => {
    expect(manifest).toEqual(helpMiniapp);
  });

  it("names its generated entry and a version the build can sign", () => {
    expect(helpMiniapp.id).toBe("help");
    expect(helpMiniapp.version).toMatch(/^\d+\.\d+\.\d+(?:[-+].+)?$/u);
    expect(helpMiniapp.entry).toBe("index.html");
  });

  it("names its ring, host floor and platforms for the catalogue", () => {
    expect(helpMiniapp.ring).toBe("stable");
    expect(helpMiniapp.minSuperapp).toBe(1);
    expect(helpMiniapp.platforms).toEqual(["desktop", "mobile"]);
  });

  it("asks the host for nothing beyond the bundle", () => {
    // The generated index and the compiled handbook pages are the pack's payload. Help reads them
    // from its own origin, writes no document and opens no file, so every capability would be a
    // claim it does not use.
    expect(helpMiniapp.capabilities).toEqual([]);
    expect(helpMiniapp).not.toHaveProperty("documents");
    expect(helpMiniapp).not.toHaveProperty("sync");
  });
});
