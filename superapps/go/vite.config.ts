import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import wasm from "vite-plugin-wasm";

export default defineConfig({
  // Loro is Rust compiled to WebAssembly. The plugin resolves its `.wasm` import as
  // a module; without it the bundle keeps an import the WebView cannot resolve from
  // `file://`, and the failure appears only on a device.
  plugins: [react(), tailwindcss(), wasm()],
  // The bundle is loaded from `file://` inside the WebView, so every asset URL must
  // be relative. An absolute `/assets/...` resolves against the filesystem root.
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        // The miniapp bootstrap is a second entry: the shell writes its URL into
        // each miniapp wrapper, so its name is stable while the app's own chunks
        // keep their content hash.
        "miniapp-bootstrap": fileURLToPath(new URL("src/shell/miniappBootstrap.ts", import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "miniapp-bootstrap" ? "miniapp-bootstrap.js" : "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
    // A phone WebView is the only target, so the modern baseline is safe and the
    // bundle stays small enough to cold-start quickly from local storage.
    target: "es2022",
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
