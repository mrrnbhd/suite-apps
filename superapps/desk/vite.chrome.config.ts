import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * The chrome page's React bundle.
 *
 * Every surface is React now, so this build produces the page's one ES module and the
 * island's stylesheet. `emptyOutDir` is false because `scripts/stage.mjs` writes the
 * page's HTML and own stylesheet into the same directory, and `base` is relative because
 * the superapp serves the page from `suite-chrome://`.
 */
export default defineConfig({
  base: "./",
  // React keeps `process.env.NODE_ENV` checks in its production build. A library build
  // does not touch `process`, and the chrome page has no Node global, so replace it here.
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist/renderer",
    emptyOutDir: false,
    target: "es2022",
    lib: {
      entry: fileURLToPath(new URL("src/renderer/react/chrome.tsx", import.meta.url)),
      formats: ["es"],
      fileName: () => "chrome.js",
    },
    rollupOptions: {
      output: {
        assetFileNames: "chrome.[ext]",
      },
    },
  },
});
