import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The relay's two suites. The aliases point the tests at source, so a test run
 * does not depend on a prior build.
 */
const protocolRoot = fileURLToPath(new URL("../../packages/sync/src/index.ts", import.meta.url));
const protocolNode = fileURLToPath(new URL("../../packages/sync/src/node.ts", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@suite\/sync$/u, replacement: protocolRoot },
      { find: /^@suite\/sync\/node$/u, replacement: protocolNode },
    ],
  },
  test: {
    testTimeout: 15_000,
    projects: [
      {
        test: {
          name: "relay-store",
          environment: "node",
          include: ["src/relay-store/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "relay-server",
          environment: "node",
          include: ["src/**/*.test.ts"],
        },
      },
    ],
  },
});
