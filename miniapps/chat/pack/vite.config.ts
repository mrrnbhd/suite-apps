import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vite";

/**
 * Chat's renderer build.
 *
 * The source lives in `pack/`, so the output and Vite's cache sit under the
 * app's generated `.dev/` directory. The source manifest is copied beside the
 * built entry; `scripts/miniapp.mjs` reads it there, strips it from the payload,
 * and writes the generated file hashes and signature.
 */
const packRoot = fileURLToPath(new URL(".", import.meta.url));
const outputRoot = new URL("../.dev/", import.meta.url);

export default defineConfig({
  root: packRoot,
  base: "./",
  cacheDir: fileURLToPath(new URL("vite", outputRoot)),
  publicDir: false,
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
