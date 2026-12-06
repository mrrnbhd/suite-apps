import { describe, expect, it } from "vitest";

import manifestText from "../miniapp.json?raw";
import { SCHEMA_VERSION, WORKSPACE_FILE_KIND } from "../../src/graph/index.js";
import { canvasMiniapp } from "./contract";

/**
 * The source manifest, the signed file and Canvas's document layer agree.
 *
 * The host stamps the envelope with the version the manifest declares, and the
 * pack reads a payload with the schema its graph writes. A drift between the two
 * numbers would make the host refuse a document the pack can read, or accept one
 * it cannot, so this test reads the manifest the build signs and compares it to
 * the typed declaration beside it. The build reads `miniapp.json`; this test is
 * the thing that stops the two from drifting.
 */
const manifest = JSON.parse(manifestText) as unknown;

describe("Canvas's declared document", () => {
  it("matches the contract the miniapp declares", () => {
    expect(manifest).toEqual(canvasMiniapp);
  });

  it("declares the .canvas workspace at the current schema", () => {
    expect(canvasMiniapp.documents).toEqual([
      {
        id: "canvas",
        format: WORKSPACE_FILE_KIND,
        version: SCHEMA_VERSION,
        name: { singular: "Canvas", plural: "Canvases" },
        mode: "multi",
      },
    ]);
  });

  it("declares the one document sync covers", () => {
    expect(canvasMiniapp.sync).toEqual({ documents: ["canvas"] });
  });

  it("asks the host only for what it uses", () => {
    // `documents` holds the workspace and its open/save boundary; `files` is the picker
    // export, import, folder import and the pack's sync keys. Neither can be absent:
    // without the document store there is nothing to open, and without files a canvas
    // cannot be moved on or off a host.
    expect(canvasMiniapp.capabilities).toEqual(["documents", "files"]);
  });

  it("declares the host-backed extras as optional, so a smaller host still installs", () => {
    // `recents` is the host's recent list; without it the pack lists its own document
    // store. `relay` is the one pinned socket the host opens for opaque sync frames.
    // Sync is optional (S7.1): a host that does not serve the relay shows the
    // local-only state, and the pack is still installable on the phone.
    expect(canvasMiniapp.optionalCapabilities).toEqual(["recents", "relay"]);
  });

  it("declares the hosts it is built for", () => {
    // The pack is one manifest for both hosts. Mobile layout is this pack's own job; a
    // host that does not serve `relay` shows the local-only state rather than a refused door.
    expect(canvasMiniapp.platforms).toEqual(["desktop", "mobile"]);
  });
});
