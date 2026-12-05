import { defineConfig } from "vitest/config";

/**
 * The superapp's own gate. The workspace store, the miniapp resolver and the document
 * scoping are pure enough to test in Node; no window and no Electron runtime.
 * The shared packages' suites run in the gate prelude.
 */
export default defineConfig({
  resolve: {
    conditions: ["development", "import", "default"],
  },
  test: {
    environment: "node",
    testTimeout: 15_000,
    projects: [
      {
        test: {
          name: "desk",
          environment: "node",
          include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
        },
      },
    ],
  },
});
