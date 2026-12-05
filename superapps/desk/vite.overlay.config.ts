import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * The overlay page's React bundle.
 *
 * A sibling of `vite.chrome.config.ts` rather than a second entry in the same build: the
 * two pages share `chrome.css`, and one library build would force both entries onto one
 * asset name. `emptyOutDir` is false because this writes beside the chrome bundle and
 * `scripts/stage.mjs` copies the page's HTML there; `base` stays relative because the
 * superapp serves it from `suite-desk://`.
 */
export default defineConfig({
  base: "./",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist/renderer",
    emptyOutDir: false,
    target: "es2022",
    lib: {
      entry: fileURLToPath(new URL("src/renderer/react/overlay.tsx", import.meta.url)),
      formats: ["es"],
      fileName: () => "overlay.js",
    },
    rollupOptions: {
      output: {
        assetFileNames: "overlay.[ext]",
      },
    },
  },
});
