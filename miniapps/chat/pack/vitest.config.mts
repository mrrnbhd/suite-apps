import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const miniapp = fileURLToPath(new URL("../../../packages/miniapp/src/index.ts", import.meta.url));
const runtime = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/index.ts", import.meta.url),
);
const relay = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/relay.ts", import.meta.url),
);
const sync = fileURLToPath(new URL("../../../packages/sync/src/index.ts", import.meta.url));
const testing = fileURLToPath(
  new URL("../../../packages/miniapp-runtime/src/testing/index.ts", import.meta.url),
);
const ui = fileURLToPath(new URL("../../../packages/ui/src/index.ts", import.meta.url));
const theme = fileURLToPath(new URL("../../../packages/theme/src/index.ts", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  server: { fs: { allow: [repoRoot] } },
  cacheDir: fileURLToPath(new URL("../.dev/vitest", import.meta.url)),
  resolve: {
    alias: [
      { find: /^@suite\/miniapp-runtime\/testing$/, replacement: testing },
      { find: /^@suite\/miniapp-runtime\/relay$/, replacement: relay },
      { find: /^@suite\/miniapp-runtime$/, replacement: runtime },
      { find: /^@suite\/miniapp$/, replacement: miniapp },
      { find: /^@suite\/sync$/, replacement: sync },
      { find: /^@suite\/ui$/, replacement: ui },
      { find: /^@suite\/theme$/, replacement: theme },
    ],
  },
  test: {
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: "chat-node",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: ["src/renderer/**"],
        },
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: "chat-renderer",
          environment: "jsdom",
          include: ["src/renderer/**/*.test.{ts,tsx}"],
          setupFiles: ["./src/renderer/test/setup.ts"],
        },
      },
    ],
  },
});
