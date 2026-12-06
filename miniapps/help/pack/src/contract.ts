import { defineMiniapp, MINIAPP_CONTRACT_VERSION } from "@suite/miniapp";

/**
 * Help's source declaration.
 *
 * `miniapp.json` is the file the build signs; this typed declaration is the same
 * facts in the authoring form, and `manifest.test.ts` keeps the two equal. Help
 * is the offline reader for `docs/handbook` and `docs/developer`, so it asks the
 * host for nothing beyond loading the bundle: no document, no file picker and no
 * network client. The generated corpus and the compiled pages ship inside the
 * archive and are read from the pack's own origin.
 */
export const helpMiniapp = defineMiniapp({
  id: "help",
  name: "Suite Help",
  description: "The repository handbook and developer documentation, offline in one pack.",
  version: "0.1.12",
  entry: "index.html",
  contractVersion: MINIAPP_CONTRACT_VERSION,
  ring: "stable",
  minSuperapp: 1,
  capabilities: [],
  platforms: ["desktop", "mobile"],
} as const);
