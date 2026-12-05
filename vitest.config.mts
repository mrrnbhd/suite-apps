import { defineConfig } from "vitest/config";

/**
 * One Vitest entry for the workspace.
 *
 * A project that needs a real platform or bundler override keeps its own
 * `vitest.config.*` (jsdom, a React plugin, a wasm alias, a browser story
 * project); everything else is a plain folder, which Vitest reads with the
 * default Node include. The root command is what CI and a person run, so a new
 * project joins the workspace by existing in `pnpm-workspace.yaml`, not by an
 * edit here.
 */
export default defineConfig({
  test: {
    projects: [
      "packages/miniapp",
      "packages/miniapp-runtime",
      "packages/superapp-runtime",
      "packages/sync",
      "packages/theme",
      "superapps/desk",
      "superapps/go",
      "services/relay",
      "miniapps/budget/pack",
      "miniapps/canvas/pack",
      "miniapps/chat/pack",
      "miniapps/help/pack",
      "miniapps/planner/pack",
    ],
  },
});
