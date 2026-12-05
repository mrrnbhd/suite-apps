import { defineConfig } from "vitest/config";

/**
 * The mutation runner's Vitest entry.
 *
 * Stryker needs a suite that is green under its instrumented environment. The
 * workspace entry also starts the app projects, whose browser-shaped tests are
 * not mutation targets and can fail for reasons unrelated to the mutant. This
 * config keeps the campaign on the shared packages `check:mutation` mutates.
 */
export default defineConfig({
  test: {
    projects: [
      "packages/miniapp",
      "packages/miniapp-runtime",
      "packages/superapp-runtime",
      "packages/sync",
      "packages/theme",
    ],
  },
});
