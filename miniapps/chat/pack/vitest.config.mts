import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const miniapp = fileURLToPath(new URL("../../../packages/miniapp/src/index.ts", import.meta.url));
const runtime = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/index.ts", import.meta.url),
);
const testing = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/testing/index.ts", import.meta.url),
);
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  server: { fs: { allow: [repoRoot] } },
  cacheDir: fileURLToPath(new URL("../.dev/vitest", import.meta.url)),
  resolve: {
    alias: [
      { find: /^@suite\/miniapp-runtime\/testing$/, replacement: testing },
      { find: /^@suite\/miniapp-runtime$/, replacement: runtime },
      { find: /^@suite\/miniapp$/, replacement: miniapp },
    ],
  },
  test: {
    testTimeout: 20_000,
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
