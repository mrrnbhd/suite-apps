import { defineMiniapp, MINIAPP_CONTRACT_VERSION } from "@suite/miniapp";

import { SCHEMA_VERSION } from "./core/schema.js";

/**
 * Budget's source declaration.
 *
 * `miniapp.json` is the file the build signs; this is the typed authoring form
 * and `manifest.test.ts` keeps the two equal. Budget uses the document store and
 * the file picker, and nothing else: no network, no relay, no notifications and
 * no command contributions, because the surface has no provider to install one.
 *
 * The document keeps the format the previous build wrote. Version 2 is a schema
 * version, not a new format; `BudgetDocument.fromSnapshot` migrates a version 1
 * snapshot in place (see `migrateDocument`).
 */
export const budgetMiniapp = defineMiniapp({
  id: "budget",
  name: "Suite Budget",
  description: "A local-first envelope budget.",
  version: "0.4.8",
  entry: "index.html",
  contractVersion: MINIAPP_CONTRACT_VERSION,
  ring: "stable",
  minSuperapp: 1,
  capabilities: ["documents", "files"],
  platforms: ["desktop", "mobile"],
  documents: [
    {
      id: "budget",
      format: "suite.budget.snapshot",
      version: SCHEMA_VERSION,
      name: { singular: "Budget", plural: "Budgets" },
      mode: "multi",
    },
  ],
} as const);
