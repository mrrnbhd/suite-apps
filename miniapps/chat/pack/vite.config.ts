import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Chat's renderer build. The source lives in `pack/`; the output and Vite's cache sit
 * under the app's generated `.dev/` directory so no build output lands in source.
 */
const packRoot = fileURLToPath(new URL(".", import.meta.url));
const outputRoot = new URL("../.dev/", import.meta.url);

export default defineConfig({
  root: packRoot,
  base: "./",
  cacheDir: fileURLToPath(new URL("vite", outputRoot)),
  publicDir: false,
  optimizeDeps: { exclude: ["loro-crdt"] },
  build: {
    outDir: fileURLToPath(new URL("pack", outputRoot)),
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: {
      input: fileURLToPath(new URL("./index.html", import.meta.url)),
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "suite-chat-manifest",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "miniapp.json",
          source: readFileSync(fileURLToPath(new URL("./miniapp.json", import.meta.url)), "utf8"),
        });
      },
    },
  ],
});
