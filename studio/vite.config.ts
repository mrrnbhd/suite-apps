import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Studio imports the design system from source, not from `dist`.
 *
 * The surface exists so a picked element can be accepted as a source diff. Live hard-excludes
 * `node_modules`, so resolving `@suite/ui` through its built package would leave every shelf
 * node unreachable and accept would refuse. The alias points at the same tracked files the
 * Storybook workbench scans; it is not a second copy of the design system.
 */
const studioRoot = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // One React instance across Studio and the linked design-system source.
    dedupe: ["react", "react-dom"],
    alias: [
      {
        find: /^@suite\/theme$/,
        replacement: fileURLToPath(new URL("../packages/theme/src/index.ts", import.meta.url)),
      },
      {
        find: /^@suite\/ui$/,
        replacement: fileURLToPath(new URL("../packages/ui/src/index.ts", import.meta.url)),
      },
    ],
  },
  server: {
    host: "127.0.0.1",
    port: 5180,
    strictPort: true,
    fs: { allow: [studioRoot, repoRoot] },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
  },
});
