import { defineMiniapp, MINIAPP_CONTRACT_VERSION } from "@suite/miniapp";

import { SCHEMA_VERSION, WORKSPACE_FILE_KIND } from "../../src/graph/index.js";

/**
 * Canvas's source declaration.
 *
 * `miniapp.json` is the file the build signs; this is the typed authoring form
 * and `manifest.test.ts` keeps the two equal. Canvas uses the document store,
 * the file picker and the host's recent list, and nothing else: no
 * notifications, no network, no command provider, because the surface installs
 * none of them. `relay` is optional so the same archive runs on a host that has
 * no relay (S7.1) and shows its local-only state.
 *
 * The document keeps the format the previous build wrote. Version 6 is a schema
 * version, not a new format; `WorkspaceDocument` reads a stored record the
 * version removed (`own-card`) as its successor rather than refusing the file,
 * and the envelope's own kind is accepted in both its old and new spelling.
 */
export const canvasMiniapp = defineMiniapp({
  id: "canvas",
  name: "Suite Canvas",
  description: "A local-first canvas of boards, cards and links.",
  version: "0.2.2",
  entry: "index.html",
  contractVersion: MINIAPP_CONTRACT_VERSION,
  capabilities: ["documents", "files"],
  optionalCapabilities: ["recents", "relay"],
  platforms: ["desktop", "mobile"],
  documents: [
    {
      id: "canvas",
      format: WORKSPACE_FILE_KIND,
      version: SCHEMA_VERSION,
      name: { singular: "Canvas", plural: "Canvases" },
      mode: "multi",
    },
  ],
  sync: {
    documents: ["canvas"],
  },
} as const);
