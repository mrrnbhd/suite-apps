import { ReactRouterProvider } from "fumadocs-core/framework/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";

import { App } from "@/App";
import "@/styles.css";

/**
 * The pack's entry.
 *
 * A pack is served from `suite-miniapp://<container>.help/index.html` and the host answers only files
 * that exist, so the pack keeps its routes in the hash: the entry file never changes, and a reload
 * lands back on the same view instead of asking the host for a page that was never written to disk.
 *
 * It mounts the same App, styles and theme as `src/renderer/main.tsx`; only the router differs.
 */
const root = document.getElementById("root");
if (root === null) throw new Error("Suite Help needs a #root element");

createRoot(root).render(
  <StrictMode>
    <HashRouter>
      <ReactRouterProvider>
        <App />
      </ReactRouterProvider>
    </HashRouter>
  </StrictMode>,
);
