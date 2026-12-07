import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * The board tests read the design system from source, the same file Vite aliases, so the
 * suite runs without a prior `@suite/theme` build.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@suite/theme": fileURLToPath(new URL("../packages/theme/src/index.ts", import.meta.url)),
      "@suite/ui": fileURLToPath(new URL("../packages/ui/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
