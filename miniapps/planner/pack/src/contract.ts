import { defineMiniapp, MINIAPP_CONTRACT_VERSION } from "@suite/miniapp";

import { WORKSPACE_FILE_FORMAT } from "./core/file/index.js";
import { SCHEMA_VERSION } from "./core/schema.js";

/**
 * Planner's source declaration.
 *
 * `miniapp.json` is the file the build signs and `planner-miniapp.mjs` reads; this
 * typed declaration is a second source for the same facts, and `manifest.test.ts`
 * keeps them equal. The build is not generated from this file: the two are one
 * fact kept in step by a test, which is why a change to either belongs with a
 * change to the other. Planner uses the document store,
 * its own file picker and recents, and asks the host for notification delivery
 * through the `reminders` projection. `commands` is optional because a host that
 * does not serve the Command Surface (Go until #227) runs the same archive as a
 * local-only planner; `relay` stays optional for the same reason, and the sync
 * scope is the one document Planner syncs. Desk serves the opaque-frame service,
 * Go does not and so runs the same archive local-only.
 */
export const plannerMiniapp = defineMiniapp({
  id: "planner",
  name: "Suite Planner",
  description: "A local-first day plan in one file.",
  version: "0.5.8",
  entry: "index.html",
  contractVersion: MINIAPP_CONTRACT_VERSION,
  ring: "stable",
  minSuperapp: 1,
  capabilities: ["documents", "files", "notifications", "recents"],
  optionalCapabilities: ["relay", "commands"],
  platforms: ["desktop", "mobile"],
  documents: [
    {
      id: "workspace",
      format: WORKSPACE_FILE_FORMAT,
      version: SCHEMA_VERSION,
      name: { singular: "Planner", plural: "Planners" },
      mode: "multi",
      projection: "reminders",
    },
  ],
  sync: {
    documents: ["workspace"],
  },
  contributions: {
    commands: [
      {
        id: "planner.quick-task",
        title: "Quick task",
        subtitle: "Capture into Planner",
        keywords: ["task", "todo", "capture", "add"],
        scope: "global",
        provider: "commands",
      },
      {
        id: "planner.complete-task",
        title: "Complete task",
        subtitle: "Planner",
        keywords: ["done", "finish", "complete"],
        scope: "global",
        provider: "commands",
      },
      {
        id: "planner.move-task",
        title: "Move task",
        subtitle: "Planner",
        keywords: ["move", "reschedule", "inbox"],
        scope: "global",
        provider: "commands",
      },
      {
        id: "planner.schedule-task",
        title: "Schedule task",
        subtitle: "Planner",
        keywords: ["schedule", "plan", "day"],
        scope: "global",
        provider: "commands",
      },
      {
        id: "planner.today",
        title: "Open Today",
        subtitle: "Planner",
        keywords: ["today", "day", "plan"],
        scope: "global",
        provider: "commands",
      },
      {
        id: "planner.inbox",
        title: "Open Inbox",
        subtitle: "Planner",
        keywords: ["inbox", "unscheduled", "tasks"],
        scope: "global",
        provider: "commands",
      },
    ],
    providers: [
      { kind: "commands", entry: "commands", scopes: ["global"] },
      { kind: "scopes", entry: "scopes", scopes: ["today", "inbox"] },
    ],
  },
} as const);
